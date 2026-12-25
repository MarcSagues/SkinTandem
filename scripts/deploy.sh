#!/usr/bin/env sh
# S26-K · Publishes one version of SkinTandem on the server. Run it from /opt/skintandem:
#   sh scripts/deploy.sh <full commit SHA> [--close]
# In order: checks, a verified database backup, the code, the countdown (--close), build, start, and a check from outside.
# Building does not touch what is running. If the new version does not answer, the previous images come back by themselves.
# It never deletes data, volumes or infra/deploy/.env.production, and it keeps the previous code.
set -eu
# shellcheck disable=SC2086 # PROFILE and SERVICES are lists on purpose
REPO=MarcSagues/SkinTandem
ENV_FILE=infra/deploy/.env.production
STAMP=$(date -u +%Y%m%d%H%M%S)
PROFILE=

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
prod() { docker compose -f infra/deploy/compose.prod.yaml --env-file "$ENV_FILE" $PROFILE "$@"; }
value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
running() { docker ps -q --filter label=com.docker.compose.project=skintandem --filter "label=com.docker.compose.service=$1" | head -n 1; }
# Ports 80 and 443 can take a moment to be free after the old gateway stops: Docker does not try again by itself, and a
# container that could not take them starts later without them. So every new try makes a new one.
gateway() { prod up -d --no-deps "$@" caddy && return 0; for _ in 1 2 3 4 5; do sleep 5; prod up -d --no-deps --force-recreate caddy && return 0; done; return 1; }
ready() { prod exec -T api node -e "fetch('http://127.0.0.1:4000/api/v1/health/ready').then(r=>r.json()).then(j=>console.log(j.status,j.schema)).catch(()=>process.exit(1))"; }
outside() { curl -fsS --retry 20 --retry-delay 2 --retry-all-errors --max-time 15 -o /dev/null ${CURL_OPTS:-} "https://$DOMAIN$1" 2>/dev/null; }

take_code() { # the working copy may be a Git clone or an unpacked archive
  if [ -d .git ]; then
    g() { git -c safe.directory="$PWD" "$@"; }
    g fetch -q "https://github.com/$REPO.git" "$SHA"
    g diff HEAD --binary > "../skintandem-local-$STAMP.patch"
    if [ -s "../skintandem-local-$STAMP.patch" ]; then echo "Local changes kept in $(cd .. && pwd)/skintandem-local-$STAMP.patch"; else rm "../skintandem-local-$STAMP.patch"; fi
    g checkout -q --force --detach "$SHA"
    return
  fi
  new=".new-$STAMP"; old="../skintandem-previous-$STAMP"
  mkdir "$new" "$old"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$SHA" -o "$new.tgz"
  tar -xzf "$new.tgz" --strip-components=1 -C "$new"; rm "$new.tgz"
  for f in infra/deploy/compose.prod.yaml scripts/site.sh apps/api/src/main.ts apps/web/package.json; do [ -f "$new/$f" ] || stop "the download is not complete ($f)"; done
  # The secrets are copied and compared before anything moves; the previous folder keeps its own copy.
  cp -p "$ENV_FILE" "$new/$ENV_FILE"; cmp -s "$ENV_FILE" "$new/$ENV_FILE" || stop 'the settings file could not be copied'
  for p in "$new"/* "$new"/.[!.]*; do
    [ -e "$p" ] || continue
    f=${p##*/}; if [ -e "$f" ]; then mv "$f" "$old/"; fi; mv "$p" .
  done
  rmdir "$new"
  echo "Previous code kept in $(cd "$old" && pwd)"
}

back() {
  echo "The new version does not work. Going back to the previous one…" >&2
  prod logs --since 5m --tail 30 api web >&2 || true
  for s in $SERVICES; do docker tag "skintandem-$s:prev-$STAMP" "skintandem-$s:latest"; done
  # The gateway too: Compose may have stopped it to replace it.
  prod up -d --no-deps $SERVICES backup >&2 || true
  gateway >&2 || true
  if outside /api/v1/health/ready; then stop "the previous version is running again. Nothing was lost; the backup is $BACKUP"; fi
  stop "the previous version does not answer either. See docs/launch/INCIDENT_RESPONSE.md"
}

main() {
  SHA=${1:-}; CLOSE=${2:-}
  echo "$SHA" | grep -Eq '^[0-9a-f]{40}$' || stop 'usage: sh scripts/deploy.sh <full commit SHA> [--close]'
  case "$CLOSE" in ''|--close) ;; *) stop "unknown option $CLOSE" ;; esac
  [ -f "$ENV_FILE" ] || stop "$ENV_FILE is not here: run this from /opt/skintandem on the server"
  # One at a time: the timer of scripts/auto-deploy.sh may be publishing.
  if command -v flock >/dev/null; then exec 9>../skintandem-deploy.lock; flock -n 9 || stop 'another deploy is running'; fi

  say '1/6 Checks'
  DOMAIN=$(value DOMAIN)
  [ -n "$(value NEXT_PUBLIC_OPERATOR_NAME)" ] && [ -n "$(value NEXT_PUBLIC_CONTACT_EMAIL)" ] || stop "NEXT_PUBLIC_OPERATOR_NAME and NEXT_PUBLIC_CONTACT_EMAIL are empty in $ENV_FILE: the legal pages need them"
  echo "Site: https://$DOMAIN · run by: $(value NEXT_PUBLIC_OPERATOR_NAME) · contact: $(value NEXT_PUBLIC_CONTACT_EMAIL)"
  zone=$(curl -fsS --max-time 3 http://169.254.169.254/hetzner/v1/metadata/availability-zone 2>/dev/null || true)
  case "$zone" in fsn1*|nbg1*) echo "Server in Germany ($zone), as the privacy page says" ;; *) echo "CHECK: the privacy page says the server is in Germany, and Hetzner answers '${zone:-nothing}'" ;; esac
  [ "$(df -Pk . | awk 'NR==2{print $4}')" -gt 3000000 ] || stop 'less than 3 GB free. Free space first: docker image prune -a --filter until=168h'
  SERVICES='api web'
  if [ -n "$(running pricing)" ]; then PROFILE='--profile pricing'; SERVICES='api web pricing'; fi
  for s in $SERVICES backup; do [ -n "$(running "$s")" ] || stop "the service $s is not running: this script updates a working site"; done
  echo "Running now: $(ready)"

  say '2/6 Database backup'
  BACKUP=$(prod exec -T backup sh /backup.sh once | tail -n 1); echo "$BACKUP"
  prod exec -T backup sh /backup.sh verify | tail -n 1
  for s in $SERVICES; do docker tag "$(docker inspect -f '{{.Image}}' "$(running "$s")")" "skintandem-$s:prev-$STAMP"; done

  say "3/6 Code $SHA"
  take_code
  prod config --quiet

  if [ "$CLOSE" = --close ]; then say '4/6 Countdown for everybody'; sh scripts/site.sh close; else say '4/6 The site stays as it is'; fi

  say '5/6 Build (a few minutes; the site keeps running)'
  prod build $SERVICES || stop 'the build failed. The previous version is still running'

  say '6/6 Start and check'
  for last in infra/db/migrations/*.sql; do :; done
  want="ready $(basename "$last" .sql)"
  # The API first and alone: it applies the migrations, and the gateway is not touched until it answers.
  prod up -d --wait --wait-timeout 240 api || back
  prod up -d --wait --wait-timeout 240 $SERVICES backup || back
  # Caddy reads its file when it starts, and the file is a new one.
  gateway --force-recreate || back
  now=$(ready || true); echo "Running now: $now"
  [ "$now" = "$want" ] || back
  for page in /api/v1/health/ready /terms /privacy /; do outside "$page" || { echo "https://$DOMAIN$page does not answer" >&2; back; }; done

  echo "$SHA" > ../skintandem-deployed
  say "Done: https://$DOMAIN runs $SHA"
  sh scripts/site.sh status
  [ -z "$(value SITE_PASS)" ] || sh scripts/site.sh link
  echo "To go back: docker tag skintandem-api:prev-$STAMP skintandem-api:latest, the same with web, and up -d --no-deps api web"
}
# The whole file is read before it runs: it replaces itself on the way.
main "$@"; exit
