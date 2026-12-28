#!/usr/bin/env sh
# S26-AO · The launch in four commands. Run it on the server, from anywhere:
#   sh scripts/launch.sh check     what is ready and what is missing; changes nothing
#   sh scripts/launch.sh alerts    save a Discord or Slack webhook (it asks for it) and send a test
#   sh scripts/launch.sh eve       the day before: check, a backup that restores, and nothing publishes by itself
#   sh scripts/launch.sh open      the day: a backup, open the site and look at it from outside
# It never prints a secret. The messages are in Spanish: Marc reads them.
set -eu
cd "$(dirname "$0")/.."
ENV_FILE=infra/deploy/.env.production
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE: ejecuta esto en el servidor." >&2; exit 1; }
prod() { docker compose -f infra/deploy/compose.prod.yaml --env-file "$ENV_FILE" "$@"; }
value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
sql() { prod exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U skintandem -d skintandem -At -c "$1" 2>/dev/null; }
DOMAIN=$(value DOMAIN); BAD=0
ok() { printf '  bien   %s\n' "$*"; }
todo() { printf '  FALTA  %s\n' "$*"; BAD=$((BAD+1)); }
note() { printf '  mira   %s\n' "$*"; }
outside() { curl -fsS --retry 5 --retry-delay 2 --retry-all-errors --max-time 15 ${CURL_OPTS:-} "https://$DOMAIN$1" 2>/dev/null; }

check() {
  echo "Web"
  case "$(outside /api/v1/health/ready || true)" in *'"status":"ready"'*) ok "https://$DOMAIN responde" ;; *) todo "https://$DOMAIN no responde: docs/launch/INCIDENT_RESPONSE.md" ;; esac
  note "$(sh scripts/site.sh status 2>&1 | tail -n 1)"
  for s in postgres api web caddy backup; do
    [ -n "$(prod ps -q --status running "$s" 2>/dev/null)" ] || todo "el servicio $s está parado"
  done
  if [ -n "$(docker ps -q --filter label=com.docker.compose.project=skintandem --filter label=com.docker.compose.service=pricing)" ]; then ok 'los precios están en marcha'; else todo 'el servicio de precios está parado: no habrá estimaciones nuevas'; fi
  free=$(df -Pk . | awk 'NR==2{print int($4/1048576)}'); if [ "$free" -ge 5 ]; then ok "$free GB libres en el disco"; else todo "solo $free GB libres: docker image prune -a --filter until=168h"; fi
  [ -n "$(value NEXT_PUBLIC_OPERATOR_NAME)" ] && [ -n "$(value NEXT_PUBLIC_CONTACT_EMAIL)" ] && ok 'titular y correo de contacto puestos' || todo 'el titular o el correo de contacto están vacíos'
  [ -n "$(value NEXT_PUBLIC_EXTENSION_URL)" ] && ok 'la web enlaza la extensión' || todo 'la web no enlaza la extensión: NEXT_PUBLIC_EXTENSION_URL'

  echo "Copias"
  if out=$(prod exec -T backup sh /backup.sh verify 2>&1); then ok "la última copia se puede restaurar ($(echo "$out" | tail -n 1))"; else todo 'la última copia no se puede restaurar'; fi
  note 'Hetzner › servidor › Backups activado. Desde aquí no se ve'
  note "una copia de $ENV_FILE en tu gestor de contraseñas. Desde aquí no se ve"

  echo "Personas"
  n=$(sql "SELECT count(*) FROM staff_roles WHERE role='moderator'" || echo '?')
  case "$n" in 1) ok 'un solo moderador con todo' ;; 0) todo 'no hay ningún moderador' ;; *) todo "$n personas ven toda la moderación: sh scripts/staff.sh reserve \"Forsa\"" ;; esac
  sh scripts/staff.sh list 2>/dev/null | sed 's/^/         /' || true
  [ -n "$(value ALERT_WEBHOOK_URL)" ] && ok 'los fallos avisan en Discord o Slack' || todo 'los fallos no avisan a nadie fuera de la web: sh scripts/launch.sh alerts'
  if [ -n "$(value APNS_KEY_BASE64)" ]; then ok 'avisos del iPhone activados'; else note 'avisos del iPhone apagados (opcional, docs/ios.md)'; fi

  echo "Intercambios"
  n=$(sql "SELECT count(DISTINCT trade_id) FROM trade_events WHERE kind IN ('EXCHANGE_COMPLETED','STEAM_ACCEPTED_BY_BOTH')" || echo 0)
  if [ "${n:-0}" -gt 0 ]; then ok "$n completados en esta web"; else todo 'ninguno completado: docs/launch/REAL_TRADE_TEST.md'; fi

  echo "Servidor"
  if command -v sshd >/dev/null; then
    if sshd -T 2>/dev/null | grep -qi '^passwordauthentication no'; then ok 'SSH solo con clave'; else note 'SSH acepta contraseña, o hace falta ser root para verlo. Antes de quitarla, comprueba que entras con clave'; fi
  fi
  if [ -f ../skintandem-auto/paused ]; then ok 'publicación automática en pausa'; else note 'publicación automática encendida: la víspera, sh scripts/launch.sh eve'; fi
  echo; if [ "$BAD" = 0 ]; then echo 'Todo lo que se puede ver desde aquí está bien.'; else echo "Quedan $BAD cosas por hacer."; fi
}
backup() { prod exec -T backup sh /backup.sh once | tail -n 1; prod exec -T backup sh /backup.sh verify | tail -n 1; }
alerts() {
  if [ -t 0 ]; then printf 'Pega la dirección del webhook (no se verá) y pulsa Intro: '; stty -echo; trap 'stty echo' EXIT; read -r url || true; stty echo; trap - EXIT; echo; else read -r url || true; fi
  url=$(printf %s "$url" | tr -d '\r ')
  echo "$url" | grep -Eq '^https://((canary\.|ptb\.)?discord(app)?\.com/api/webhooks/|hooks\.slack\.com/services/)[A-Za-z0-9/_-]+$' || { echo 'Eso no es un webhook de Discord ni de Slack. No ha cambiado nada.' >&2; exit 1; }
  # The address goes through a private file: in the arguments, any program of the server could read it.
  umask 077; conf=$(mktemp); trap 'rm -f "$conf"' EXIT; printf 'url = "%s"\n' "$url" > "$conf"
  curl -fsS --max-time 15 -o /dev/null -H 'Content-Type: application/json' -d '{"content":"SkinTandem: los avisos de fallos llegarán aquí.","text":"SkinTandem: los avisos de fallos llegarán aquí."}' -K "$conf" 2>/dev/null || { echo 'El webhook no acepta mensajes. No ha cambiado nada.' >&2; exit 1; }
  cp -p "$ENV_FILE" "$ENV_FILE.next"; { grep -v '^ALERT_WEBHOOK_URL=' "$ENV_FILE" || true; printf 'ALERT_WEBHOOK_URL=%s\n' "$url"; } > "$ENV_FILE.next"; mv "$ENV_FILE.next" "$ENV_FILE"
  prod up -d --no-deps --wait --wait-timeout 120 api >/dev/null 2>&1 || { echo 'Guardado, pero la API no ha vuelto: docs/launch/INCIDENT_RESPONSE.md' >&2; exit 1; }
  echo 'Hecho. Mira el canal: tiene que haber un mensaje.'
}
case "${1:-}" in
  check) check ;;
  alerts) alerts ;;
  eve) backup; sh scripts/auto-deploy.sh pause; echo; check ;;
  open)
    backup; sh scripts/site.sh open
    for page in / /market /api/v1/public/market /api/v1/health/ready /privacy /terms; do if outside "$page" >/dev/null; then ok "$page"; else todo "$page no responde"; fi; done
    [ "$BAD" = 0 ] || { echo 'Algo no responde. Para volver a la cuenta atrás: sh scripts/site.sh close' >&2; exit 1; }
    echo 'Abierta. Míralo también en Moderación › Launch.' ;;
  *) sed -n '2,7p' "$0" >&2; exit 1 ;;
esac
