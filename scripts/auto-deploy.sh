#!/usr/bin/env sh
# S26-P · Publishes main by itself. The server asks GitHub every five minutes; GitHub never gets in, and no key leaves the server.
#   sh scripts/auto-deploy.sh install [sha]  turn it on; sha is the version running now, if you have just published it by hand
#   sh scripts/auto-deploy.sh pause          stop publishing (it survives a restart)
#   sh scripts/auto-deploy.sh resume         publish again
#   sh scripts/auto-deploy.sh status         what runs, what waits and why
#   sh scripts/auto-deploy.sh run            what the timer does
#   sh scripts/auto-deploy.sh uninstall      remove the timer
# A version is published only if it comes after the running one, its checks on main are green and it changes something on the
# server. scripts/deploy.sh does the work: backup, build, check, and back to the previous version if the new one fails.
# A version that failed is not tried again. The countdown stays as it is: closed stays closed, open stays open.
set -eu
REPO=MarcSagues/SkinTandem
GITHUB_API=${GITHUB_API:-https://api.github.com}
UNIT=skintandem-auto-deploy

main() {
  cd "$(dirname "$0")/.."; ROOT=$PWD; ENV_FILE=infra/deploy/.env.production; STATE=$(cd .. && pwd)/skintandem-auto
  [ -f "$ENV_FILE" ] || { echo "$ENV_FILE is missing: run this on the server." >&2; exit 1; }
  mkdir -p "$STATE"
  case "${1:-}" in
    install) install "${2:-}" ;;
    pause) touch "$STATE/paused"; echo 'Paused: nothing is published until you run resume.' ;;
    resume) rm -f "$STATE/paused"; echo 'On: main is published within minutes of its checks.' ;;
    status) status ;;
    run) run ;;
    uninstall) systemctl disable --now "$UNIT.timer"; rm -f "/etc/systemd/system/$UNIT.timer" "/etc/systemd/system/$UNIT.service"; systemctl daemon-reload; echo 'Removed.' ;;
    *) sed -n '2,9p' "$0" >&2; exit 1 ;;
  esac
}
get() { curl -fsS --retry 2 --max-time 20 -H 'Accept: application/vnd.github+json' "$GITHUB_API/repos/$REPO/$1"; }
# The API's own container reads the JSON: the server needs nothing else installed.
js() { docker compose -f infra/deploy/compose.prod.yaml --env-file "$ENV_FILE" exec -T api node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log($1)})"; }
is_sha() { echo "$1" | grep -Eq '^[0-9a-f]{40}$'; }
deployed() {
  if [ -s ../skintandem-deployed ]; then cat ../skintandem-deployed; elif [ -d .git ]; then git -c safe.directory="$ROOT" rev-parse HEAD; fi
}
note() { printf '%s %s\n' "$(date -u '+%Y-%m-%d %H:%M UTC')" "$*" > "$STATE/last"; echo "$*"; }
# Says it once per version and problem, in the operator's Discord or Slack, if there is one (ALERT_WEBHOOK_URL).
tell() {
  [ "$(cat "$STATE/told" 2>/dev/null || true)" != "$*" ] || return 0
  echo "$*" > "$STATE/told"; hook=$(sed -n 's/^ALERT_WEBHOOK_URL=//p' "$ENV_FILE" | tail -n 1)
  [ -z "$hook" ] || curl -fsS --max-time 15 -o /dev/null -H 'Content-Type: application/json' -d "{\"content\":\"$*\",\"text\":\"$*\"}" "$hook" 2>/dev/null || true
}

# "yes", or the reason to wait. The rehearsal of the deploy runs only when the server's part changes, so it counts when it is there.
CHECKS='(()=>{const must=["validate","postgres"],also=["compose","upgrade (git)","upgrade (tar)"],r=j.check_runs.filter(c=>c.app.slug==="github-actions"&&[...must,...also].includes(c.name));
  const missing=must.filter(n=>!r.some(c=>c.name===n)),bad=r.filter(c=>c.status==="completed"&&c.conclusion!=="success"),left=r.filter(c=>c.status!=="completed");
  return bad.length?"red: "+bad.map(c=>c.name).join(", "):missing.length?"waiting for "+missing.join(", "):left.length?"waiting for "+left.map(c=>c.name).join(", "):"yes"})()'
# "yes" if something the server runs changed; "older" if main is not ahead of what runs. A long list of files counts as a change.
CHANGES='j.status!=="ahead"?"older":j.files.length>=300||j.files.some(f=>[f.filename,f.previous_filename].some(n=>n&&/^(apps\/(api|web)|packages|infra|scripts)\/|^[^\/]+\.(json|yaml)$|^\.dockerignore$/.test(n)&&!/\.md$/.test(n)))?"yes":"no"'

run() {
  if [ -f "$STATE/paused" ]; then echo 'Paused.'; return; fi
  sha=$(get commits/main | js j.sha) || { echo 'GitHub does not answer: next time.'; return; }
  is_sha "$sha" || { echo 'GitHub gave no version: next time.'; return; }
  now=$(deployed)
  if [ "$sha" = "$now" ] || [ "$sha" = "$(cat "$STATE/handled" 2>/dev/null || true)" ]; then echo 'Nothing new.'; return; fi
  if is_sha "$now"; then
    change=$(get "compare/$now...$sha" | js "$CHANGES") || { echo 'GitHub does not answer: next time.'; return; }
    case "$change" in
      no) echo "$sha" > "$STATE/handled"; note "$sha changes nothing on the server: not published"; return ;;
      older) note "main ($sha) does not come after what runs ($now): publish by hand"; return ;;
      yes) ;;
      *) echo 'GitHub gave no answer: next time.'; return ;;
    esac
  fi
  checks=$(get "commits/$sha/check-runs?per_page=100" | js "$CHECKS") || { echo 'GitHub does not answer: next time.'; return; }
  case "$checks" in
    yes) ;;
    red:*) note "$sha is not published: $checks"; tell "SkinTandem: la versión $sha no se publica, fallan sus pruebas (${checks#red: })."; return ;;
    *) note "$sha is not published: $checks"; return ;;
  esac
  # Somebody may have paused it in the meantime.
  if [ -f "$STATE/paused" ]; then echo 'Paused.'; return; fi
  echo "$sha" > "$STATE/handled"
  if sh scripts/deploy.sh "$sha"; then note "$sha published"; tidy; return; fi
  tell "SkinTandem: no se ha podido publicar $sha. Sigue la versión anterior si la web responde; no se reintenta sola."
  note "$sha FAILED and is not tried again. See: journalctl -u $UNIT"; exit 1
}
# Keeps the images of the last three versions, so a disk of 40 GB does not fill with them.
tidy() {
  for s in api web pricing; do
    docker images --format '{{.Repository}}:{{.Tag}}' "skintandem-$s" | grep ':prev-' | sort -r | tail -n +4 | xargs -r docker rmi >/dev/null 2>&1 || true
  done
  docker image prune -f >/dev/null 2>&1 || true
  docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
}
status() {
  if [ -f "$STATE/paused" ]; then echo 'Automatic publishing: PAUSED'
  elif systemctl is-active --quiet "$UNIT.timer" 2>/dev/null; then echo 'Automatic publishing: on'; else echo 'Automatic publishing: not installed'; fi
  echo "Running: $(deployed || true)"
  echo "Last: $(cat "$STATE/last" 2>/dev/null || echo 'nothing yet')"
  sh scripts/site.sh status
}
install() {
  if [ -n "$1" ]; then is_sha "$1" || { echo 'The version is the full commit SHA.' >&2; exit 1; }; echo "$1" > ../skintandem-deployed; fi
  command -v flock >/dev/null || { echo 'flock is missing: apt install util-linux' >&2; exit 1; }
  cat > "/etc/systemd/system/$UNIT.service" <<U
[Unit]
Description=Publish SkinTandem's main
Wants=network-online.target
After=network-online.target docker.service
[Service]
Type=oneshot
Environment=HOME=/root
WorkingDirectory=$ROOT
ExecStart=/bin/sh $ROOT/scripts/auto-deploy.sh run
TimeoutStartSec=3600
U
  cat > "/etc/systemd/system/$UNIT.timer" <<U
[Unit]
Description=Look for a new version of SkinTandem every five minutes
[Timer]
OnActiveSec=5min
OnBootSec=5min
OnUnitInactiveSec=5min
[Install]
WantedBy=timers.target
U
  systemctl daemon-reload; systemctl enable --now "$UNIT.timer"
  status
}
# The whole file is read before it runs: publishing replaces it.
main "$@"; exit
