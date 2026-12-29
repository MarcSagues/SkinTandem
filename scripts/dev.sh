#!/usr/bin/env sh
# S26-BE · Online test site with real Steam sign-in: https://dev.<your domain>. Run it on the server, from anywhere:
#   sh scripts/dev.sh up [branch]       publishes a branch there (main if you say none) and prints the private link
#   sh scripts/dev.sh link              the private link again
#   sh scripts/dev.sh status            what runs and whether it answers
#   sh scripts/dev.sh moderator <id>    makes that SteamID64 a moderator there (sign in once first)
#   sh scripts/dev.sh stop              stops it and keeps its data
#   sh scripts/dev.sh reset             deletes the data of the test site, and only that
# Database, secrets and containers of its own: nothing done there reaches the real site. The first "up" restarts the real
# gateway, about a second. It runs the code of the branch on your server: only branches of this repository.
set -eu
REPO=MarcSagues/SkinTandem

main() {
  cd "$(dirname "$0")/.."; ROOT=$PWD; DEPLOY=$ROOT/infra/deploy; PROD_ENV=$DEPLOY/.env.production
  [ -f "$PROD_ENV" ] || { echo 'infra/deploy/.env.production is missing: run this on the server.' >&2; exit 1; }
  HOME_DEV=$(cd .. && pwd)/skintandem-dev; DEV_ENV=$HOME_DEV/env
  DOMAIN=$(value "$PROD_ENV" DOMAIN); DEV_DOMAIN=dev.$DOMAIN
  case "${1:-}" in
    up) up "${2:-main}" ;;
    link) need; link ;;
    status) need; echo "Branch: $(cat "$HOME_DEV/running" 2>/dev/null || echo none)"; dev ps; echo "https://$DEV_DOMAIN answers: $(seen)" ;;
    moderator) need; moderator "${2:-}" ;;
    stop) need; dev stop; echo 'Stopped. Its data is kept; "up" starts it again.' ;;
    reset) need; reset ;;
    *) sed -n '2,10p' "$0" >&2; exit 1 ;;
  esac
}
stop() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
value() { sed -n "s/^$2=//p" "$1" | tail -n 1; }
need() { [ -f "$DEV_ENV" ] || stop 'there is no test site yet: sh scripts/dev.sh up'; }
dev() { docker compose -f "$DEPLOY/compose.dev.yaml" --env-file "$DEV_ENV" "$@"; }
prod() { docker compose -f "$DEPLOY/compose.prod.yaml" --env-file "$PROD_ENV" "$@"; }
link() { echo "Private link (keep it to yourselves): https://$DEV_DOMAIN/entrar/$(value "$DEV_ENV" DEV_PASS)"; }
# The HTTP code that somebody with the pass gets.
# shellcheck disable=SC2086
seen() { curl -sS --retry "${1:-0}" --retry-delay 3 --retry-all-errors --fail --max-time 15 -o /dev/null -w '%{http_code}' ${CURL_OPTS:-} -H "Cookie: st_dev=$(value "$DEV_ENV" DEV_PASS)" "https://$DEV_DOMAIN/api/v1/health/ready" 2>/dev/null || true; }
# Swaps the file in whole: it also holds TRADE_LINK_KEY.
put() (
  umask 077; next="$PROD_ENV.next"
  cp -p "$PROD_ENV" "$next"; { grep -v "^$1=" "$PROD_ENV" || true; printf '%s=%s\n' "$1" "$2"; } > "$next"
  mv "$next" "$PROD_ENV"
)

up() {
  branch=$1
  echo "$branch" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9._/-]*$' || stop 'that is not the name of a branch'
  case "$branch" in *..*) stop 'that is not the name of a branch' ;; esac
  getent hosts "$DEV_DOMAIN" >/dev/null || stop "$DEV_DOMAIN has no address yet. In Cloudflare add an A record, name dev, with the IP of this server and the grey cloud (DNS only)"
  mkdir -p "$HOME_DEV"; chmod 700 "$HOME_DEV"
  exec 8>"$HOME_DEV/lock"; flock -n 8 || stop 'another "up" is running'
  # Looks, and lets go: a real deploy that found this taken would give up on its version.
  if ! flock -n "$ROOT/../skintandem-deploy.lock" true; then stop 'the real site is being published now: try again in a few minutes'; fi
  [ "$(df -Pk "$HOME_DEV" | awk 'NR==2{print $4}')" -gt 5000000 ] || stop 'less than 5 GB free: the real site needs that room'
  [ "$(awk '/^MemAvailable/{print $2}' /proc/meminfo)" -gt 1500000 ] || stop 'less than 1.5 GB of memory free: the real site could suffer'

  sha=$(curl -fsS --retry 2 --max-time 20 -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/heads/$branch") || stop "GitHub does not know the branch $branch"
  echo "$sha" | grep -Eq '^[0-9a-f]{40}$' || stop 'GitHub gave no version'
  code=$HOME_DEV/code-$sha
  if [ ! -d "$code" ]; then
    rm -rf "$HOME_DEV/next"; mkdir "$HOME_DEV/next"
    curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$sha" -o "$HOME_DEV/next.tgz"
    tar -xzf "$HOME_DEV/next.tgz" --strip-components=1 -C "$HOME_DEV/next"; rm "$HOME_DEV/next.tgz"; mv "$HOME_DEV/next" "$code"
  fi

  if [ ! -f "$DEV_ENV" ]; then
    ( umask 077; printf 'DEV_DB_PASSWORD=%s\nDEV_TRADE_LINK_KEY=%s\nDEV_PASS=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -base64 32)" "$(openssl rand -hex 12)" > "$DEV_ENV" )
  fi
  ( umask 077; { grep -Ev '^(DEV_CODE|DEV_DOMAIN)=' "$DEV_ENV"; printf 'DEV_CODE=%s\nDEV_DOMAIN=%s\n' "$code" "$DEV_DOMAIN"; } > "$DEV_ENV.next" ); mv "$DEV_ENV.next" "$DEV_ENV"

  echo "Building $branch ($sha). A few minutes."
  dev build dev-api dev-web || stop 'the build failed. What was running there still is'
  dev up -d --wait --wait-timeout 240 || { dev logs --since 5m --tail 30 dev-api dev-web >&2; stop 'it does not start. If its database comes from a newer branch: sh scripts/dev.sh reset, and up again'; }
  dev up -d --no-deps --force-recreate dev-gate
  echo "$branch $sha" > "$HOME_DEV/running"
  for old in "$HOME_DEV"/code-*; do [ "$old" = "$code" ] || rm -rf "$old"; done
  front
  now=$(seen 20); [ "$now" = 200 ] || stop "it runs, but https://$DEV_DOMAIN does not answer (${now:-nothing}). Look at the DNS and at: docker logs --since 5m skintandem-caddy-1"
  echo "Ready: https://$DEV_DOMAIN runs $branch"; link
}
# Tells the real gateway about the test site, once. If its settings are not valid, they go back and nothing restarts.
front() {
  [ "$(value "$PROD_ENV" DEV_SITE) $(value "$PROD_ENV" DEV_DOMAIN)" = "on $DEV_DOMAIN" ] && return 0
  put DEV_DOMAIN "$DEV_DOMAIN"; put DEV_SITE on
  if ! out=$(prod run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
    put DEV_SITE off; echo "$out" | tail -n 5 >&2; stop 'the real gateway does not accept it. Nothing changed there'
  fi
  # As in scripts/site.sh: ports 80 and 443 can take a moment to be free.
  again=
  for try in 1 2 3 4 5 6; do
    # shellcheck disable=SC2086
    if out=$(prod up -d --no-deps $again caddy 2>&1); then return 0; fi
    again=--force-recreate; [ "$try" = 6 ] || sleep 5
  done
  echo "$out" >&2; stop 'THE REAL GATEWAY DID NOT START. Run: sh scripts/site.sh status'
}
moderator() {
  echo "$1" | grep -Eq '^[0-9]{17}$' || stop 'usage: sh scripts/dev.sh moderator 7656119XXXXXXXXXX'
  done=$(echo "INSERT INTO staff_roles(user_id,role) SELECT id,'moderator' FROM users WHERE steam_id=:'id' ON CONFLICT DO NOTHING RETURNING 1;" |
    dev exec -T dev-postgres psql -X -q -v ON_ERROR_STOP=1 -v id="$1" -U skintandem -d skintandem -At)
  if [ "$done" = 1 ]; then echo 'Done.'; else stop 'nothing changed: that account has not signed in there, or already has a role'; fi
}
reset() {
  printf 'This deletes every account, listing and trade of https://%s. The real site is not touched. Write "delete": ' "$DEV_DOMAIN"
  read -r answer || answer=; [ "$answer" = delete ] || stop 'nothing deleted'
  dev down -v; echo 'Deleted. Start again with: sh scripts/dev.sh up'
}
# The whole file is read before it runs: publishing the real site may replace it.
main "$@"; exit
