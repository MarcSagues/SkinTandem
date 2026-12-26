#!/usr/bin/env sh
# S26-AJ · Turns on the notices of the iPhone app. The Apple key arrives through the pipe and stays only in .env.production.
#   <key in base64> | sh scripts/iphone-push.sh KEY_ID TEAM_ID   save the key and restart the API (a few seconds)
#   sh scripts/iphone-push.sh status                             whether there is a key
#   sh scripts/iphone-push.sh off                                forget it
# The key is an "Apple Push Notifications service (APNs)" one: AuthKey_KEYID.p8 (docs/ios.md).
set -eu
cd "$(dirname "$0")/../infra/deploy"
ENV_FILE=.env.production
[ -f "$ENV_FILE" ] || { echo "infra/deploy/$ENV_FILE is missing: run this on the server." >&2; exit 1; }
prod() { docker compose -f compose.prod.yaml --env-file "$ENV_FILE" "$@"; }
# Rewrites the three settings in a private copy and swaps it in whole: this file also holds TRADE_LINK_KEY.
save() (
  umask 077; next="$ENV_FILE.next"
  cp -p "$ENV_FILE" "$next"
  { grep -v '^APNS_' "$ENV_FILE" || true; [ -z "$1" ] || printf 'APNS_KEY_BASE64=%s\nAPNS_KEY_ID=%s\nAPNS_TEAM_ID=%s\n' "$1" "$2" "$3"; } > "$next"
  mv "$next" "$ENV_FILE"
)
restart() { prod up -d --no-deps --wait --wait-timeout 120 api >/dev/null 2>&1; }
case "${1:-}" in
  status) if grep -q '^APNS_KEY_BASE64=.' "$ENV_FILE"; then echo "On, with the key $(sed -n 's/^APNS_KEY_ID=//p' "$ENV_FILE")."; else echo 'Off: there is no key.'; fi ;;
  off) save '' '' ''; restart; echo 'Off.' ;;
  ''|-*) sed -n '2,7p' "$0" >&2; exit 1 ;;
  *)
    echo "$1" | grep -Eq '^[A-Z0-9]{10}$' && echo "${2:-}" | grep -Eq '^[A-Z0-9]{10}$' || { echo 'The key id and the team id have ten letters and digits each.' >&2; exit 1; }
    key=$(tr -d '\r\n\t \357\273\277')
    printf %s "$key" | base64 -d 2>/dev/null | grep -q 'BEGIN PRIVATE KEY' || { echo 'That is not the .p8 file in base64. Nothing changed.' >&2; exit 1; }
    before=$(mktemp); trap 'rm -f "$before"' EXIT; cp -p "$ENV_FILE" "$before"
    save "$key" "$1" "$2"
    if restart; then echo 'On: the iPhone app can now receive notices.'; else cp -p "$before" "$ENV_FILE"; restart || true; echo 'The API did not start with that key. Everything is as it was.' >&2; exit 1; fi ;;
esac
