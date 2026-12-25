#!/usr/bin/env sh
# S26-L · Closes the public site with a countdown, or opens it. Run it on the server, from anywhere:
#   sh scripts/site.sh close    countdown for everybody; prints the private link that lets you in
#   sh scripts/site.sh open     the site for everybody
#   sh scripts/site.sh status   what people see now
#   sh scripts/site.sh link     the private link again
#   sh scripts/site.sh newlink  a new private link; the old one stops working
# Only the gateway (Caddy) restarts, about a second. The database, the API and the web are not touched.
# The date is in infra/deploy/closed/index.html. Nothing opens by itself: on the day, run "open".
set -eu
cd "$(dirname "$0")/../infra/deploy"
ENV_FILE=.env.production
[ -f "$ENV_FILE" ] || { echo "infra/deploy/$ENV_FILE is missing: run this on the server." >&2; exit 1; }
prod() { docker compose -f compose.prod.yaml --env-file "$ENV_FILE" "$@"; }
value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
# Rewrites one setting in a private copy and swaps it in whole: this file also holds TRADE_LINK_KEY.
put() (
  umask 077; next="$ENV_FILE.next"
  cp -p "$ENV_FILE" "$next"; { grep -v "^$1=" "$ENV_FILE" || true; printf '%s=%s\n' "$1" "$2"; } > "$next"
  mv "$next" "$ENV_FILE"
)
DOMAIN=$(value DOMAIN); MODE=$(value SITE_MODE); PASS=$(value SITE_PASS); MODE=${MODE:-open}
link() { echo "Private link (keep it to yourselves): https://$DOMAIN/entrar/$(value SITE_PASS)"; }
seen() {
  # shellcheck disable=SC2086
  if ! head=$(curl -fsS --retry 15 --retry-delay 1 --retry-all-errors --max-time 10 -o /dev/null -D - ${CURL_OPTS:-} "https://$DOMAIN/" 2>/dev/null); then echo 'nothing (it does not answer)'; return; fi
  if echo "$head" | tr -d '\r' | grep -qi '^x-site: closed$'; then echo closed; else echo open; fi
}
apply() { # mode pass
  put SITE_MODE "$1"; put SITE_PASS "$2"
  if ! out=$(prod run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
    put SITE_MODE "$MODE"; put SITE_PASS "$PASS"
    echo "$out" | tail -n 5 >&2; echo "Nothing changed: the site stays $MODE." >&2; exit 1
  fi
  # Ports 80 and 443 can take a moment to be free after the old one stops. A container that could not take them starts
  # later without them, so every new try makes a new one.
  again=
  for try in 1 2 3 4 5 6; do
    # shellcheck disable=SC2086
    if out=$(prod up -d --no-deps $again caddy 2>&1); then break; fi
    [ "$try" -lt 6 ] || { echo "$out" >&2; exit 1; }
    again=--force-recreate; sleep 5
  done
  now=$(seen); [ "$now" = "$1" ] || { echo "Set to $1, but people see: $now. Check: docker compose -f compose.prod.yaml --env-file $ENV_FILE logs --since 5m caddy" >&2; exit 1; }
}
case "${1:-}" in
  close) apply closed "${PASS:-$(openssl rand -hex 12)}"; echo "Closed: https://$DOMAIN shows the countdown."; link ;;
  open) apply open "$PASS"; echo "Open: https://$DOMAIN is for everybody." ;;
  newlink) [ "$MODE" = closed ] || { echo "The site is open." >&2; exit 1; }; apply closed "$(openssl rand -hex 12)"; link ;;
  link) [ -n "$PASS" ] && link || echo "There is no private link yet: run close." ;;
  status) echo "Setting: $MODE. People see: $(seen)." ;;
  *) sed -n '2,10p' "$0" >&2; exit 1 ;;
esac
