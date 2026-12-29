#!/usr/bin/env bash
# Disposable CI runner only. Starts the version that is on skintandem.com, with somebody's data in it, and publishes $SHA over it
# with scripts/deploy.sh, exactly as on the server. HOW: the working copy is a Git clone, or an unpacked archive.
# Move LIVE to the published version when a new migration arrives: the failure case needs one to break.
set -euo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then echo 'Only in the disposable GitHub-hosted workflow.' >&2; exit 1; fi
LIVE=2f235a55835909100627976c897ecee58d18bc03 LIVE_SCHEMA=033_steam_sender
: "${SHA:?}" "${HOW:?}"
repo=https://github.com/MarcSagues/SkinTandem src=$PWD site=/tmp/srv/skintandem
export CURL_OPTS=-k PUBLISH_ON=127.0.0.1:
mkdir -p /tmp/srv
if [[ $HOW == git ]]; then git clone -q "$repo" "$site"; git -C "$site" checkout -q "$LIVE"
else mkdir "$site"; curl -fsSL "https://codeload.github.com/MarcSagues/SkinTandem/tar.gz/$LIVE" | tar -xz --strip-components=1 -C "$site"; fi
cd "$site"; env=infra/deploy/.env.production
# GitHub's machines have a program of their own on 127.0.0.2:443: the live version publishes on 127.0.0.1 too.
grep -q PUBLISH_ON infra/deploy/compose.prod.yaml || sed -i "s#'80:80', '443:443', '443:443/udp'#'127.0.0.1:80:80', '127.0.0.1:443:443', '127.0.0.1:443:443/udp'#" infra/deploy/compose.prod.yaml
grep -Eq "PUBLISH_ON|127.0.0.1:443:443" infra/deploy/compose.prod.yaml
sh scripts/setup-production.sh skintandem.lvh.me >/dev/null
sed -i 's/^NEXT_PUBLIC_OPERATOR_NAME=.*/NEXT_PUBLIC_OPERATOR_NAME=CI Operator/; s/^NEXT_PUBLIC_CONTACT_EMAIL=.*/NEXT_PUBLIC_CONTACT_EMAIL=ci@example.test/' "$env"
prod() { docker compose -f infra/deploy/compose.prod.yaml --env-file "$env" "$@"; }
sql() { prod exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U skintandem -d skintandem -At -c "$1"; }
is() { [[ "$2" == "$3" ]] || { echo "FAIL $1: «$2», expected «$3»" >&2; exit 1; }; echo "PASS $1"; }
schema() { sql 'SELECT max(version) FROM schema_migrations'; }
front() { curl -ksS -o /dev/null -w "%{http_code} %header{x-site}" "https://skintandem.lvh.me$1"; }
prod up -d --build --wait --wait-timeout 240 || { sudo ss -ltnp | grep -E ':(80|443) ' || true; sleep 10; prod up -d --wait --wait-timeout 240 --force-recreate caddy; }
is 'the live version answers' "$(front /api/v1/health/ready)" '200 '
is 'the live version runs' "$(schema)" "$LIVE_SCHEMA"
sql "INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES('u1','76561190000000001','Owner',true),('u2','76561190000000002','Friend',true);
     INSERT INTO staff_roles(user_id,role) VALUES('u1','moderator'),('u2','moderator'); INSERT INTO user_settings(user_id) VALUES('u1')"
is 'everybody was in Traders' "$(sql 'SELECT show_in_traders FROM user_settings')" t
cp "$env" /tmp/env.before; cp "$src/scripts/deploy.sh" /tmp/deploy.sh

if [[ $HOW == tar ]]; then
  # A version that cannot start: its migration fails. The previous one has to come back, with its data.
  sql 'CREATE TABLE agreement_cases(x int)'
  if sh /tmp/deploy.sh "$SHA"; then echo 'FAIL a broken version was published' >&2; exit 1; fi
  is 'after a failure, the live version runs again' "$(schema) $(front /api/v1/health/ready)" "$LIVE_SCHEMA 200 "
  is 'and nobody was lost' "$(sql 'SELECT count(*) FROM users')" 2
  sql 'DROP TABLE agreement_cases'
else
  echo '# a change made on the server' >> docs/runbook.md
fi

sh /tmp/deploy.sh "$SHA" --close
last=$(basename "$(ls infra/db/migrations/*.sql | tail -n 1)" .sql)
is 'new schema' "$(schema)" "$last"
is 'the code is the new one' "$(cmp scripts/deploy.sh "$src/scripts/deploy.sh" && echo same)" same
is 'secrets untouched' "$(grep -v '^SITE_' "$env" | cmp - /tmp/env.before && echo same) $(stat -c %a "$env")" 'same 600'
is 'data kept, Traders not decided yet' "$(sql 'SELECT (SELECT count(*) FROM users), (SELECT bool_or(show_in_traders) FROM user_settings)')" '2|'
is 'closed for everybody' "$(front /)" '200 closed'
is 'legal pages answer' "$(front /terms) $(curl -ks https://skintandem.lvh.me/terms | grep -c 'CI Operator')" '200  1'
is 'the private link lets you in' "$(curl -ksS -o /dev/null -w '%{http_code}' "https://skintandem.lvh.me/entrar/$(sed -n 's/^SITE_PASS=//p' "$env")")" 302
is 'a backup was made' "$(prod exec -T backup sh -c 'ls /backups/*.dump | wc -l' | tr -d ' ' | awk '{print ($1>=2)}')" 1
is 'previous images kept' "$(docker images -q 'skintandem-api:prev-*' | sort -u | wc -l | awk '{print ($1>=1)}')" 1
[[ $HOW != git ]] || is 'the change made on the server was kept aside' "$(grep -c 'a change made on the server' /tmp/srv/skintandem-local-*.patch)" 1

# S26-P: main publishes itself. A fake GitHub says what main is; everything else is real.
api=/tmp/github repo_api=/tmp/github/repos/MarcSagues/SkinTandem docs=$(printf 'd%.0s' {1..40})
mkdir -p "$repo_api/compare" "$repo_api/commits/$SHA" "$repo_api/commits/$docs"
(cd "$api" && exec python3 -m http.server 8099 --bind 127.0.0.1 >/dev/null 2>&1) & fake=$!; sleep 1
export GITHUB_API=http://127.0.0.1:8099
tip() { echo "{\"sha\":\"$1\"}" > "$repo_api/commits/main"; }
runs() { echo "{\"check_runs\":[{\"name\":\"validate\",\"status\":\"completed\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}},{\"name\":\"postgres\",\"status\":\"$1\",\"conclusion\":$2,\"app\":{\"slug\":\"github-actions\"}}]}" > "$repo_api/commits/$SHA/check-runs"; }
compare() { echo "{\"status\":\"$3\",\"files\":[{\"filename\":\"$4\"}]}" > "$repo_api/compare/$1...$2"; }
auto() { sh scripts/auto-deploy.sh "$@"; }
runs_now() { cat ../skintandem-deployed; }
is 'deploy.sh notes what runs' "$(runs_now)" "$SHA"
echo "$LIVE" > ../skintandem-deployed; tip "$SHA"; compare "$LIVE" "$SHA" ahead apps/web/app/page.tsx
runs in_progress null; auto run; is 'waits for the checks' "$(runs_now) $(grep -c 'waiting for postgres' ../skintandem-auto/last)" "$LIVE 1"
runs completed '"failure"'; auto run; is 'red is not published' "$(runs_now) $(grep -c 'red: postgres' ../skintandem-auto/last)" "$LIVE 1"
runs completed '"success"'; auto pause; auto run; is 'paused' "$(runs_now)" "$LIVE"
auto resume; compare "$LIVE" "$SHA" behind apps/web/app/page.tsx; auto run; is 'never backwards' "$(runs_now)" "$LIVE"
compare "$LIVE" "$SHA" ahead apps/web/app/page.tsx; auto run
is 'green is published' "$(runs_now) $(front /api/v1/health/ready)" "$SHA 200 "
is 'the countdown stays' "$(front /)" '200 closed'
auto run | grep -q 'Nothing new' && echo 'PASS nothing to repeat'
tip "$docs"; compare "$SHA" "$docs" ahead docs/runbook.md; auto run
is 'documents are not published' "$(runs_now) $(grep -c 'changes nothing' ../skintandem-auto/last)" "$SHA 1"
sudo env GITHUB_API="$GITHUB_API" sh scripts/auto-deploy.sh install "$SHA"
systemd-analyze verify /etc/systemd/system/skintandem-auto-deploy.timer /etc/systemd/system/skintandem-auto-deploy.service
is 'the timer is on' "$(systemctl is-active skintandem-auto-deploy.timer) $(systemctl is-enabled skintandem-auto-deploy.timer)" 'active enabled'
sudo sh scripts/auto-deploy.sh uninstall; kill "$fake"

sh scripts/staff.sh reserve friend
is 'the reserve' "$(sh scripts/staff.sh list | tr '\n' ',')" 'moderator · Owner,reserve · Friend,'
if sh scripts/staff.sh reserve Owner 2>/dev/null; then echo 'FAIL nobody is left to moderate' >&2; exit 1; fi
if sh scripts/staff.sh reserve "x' OR 1=1 --" 2>/dev/null; then echo 'FAIL' >&2; exit 1; fi
is 'there is always a moderator' "$(sh scripts/staff.sh list | grep -c '^moderator')" 1
# S26-AO: the launch script. A list that changes nothing, then the eve and the day.
cp "$env" /tmp/env.launch
list=$(sh scripts/launch.sh check)
is 'the list finds what is missing' "$(echo "$list" | grep -c 'FALTA.*REAL_TRADE_TEST') $(echo "$list" | grep -c 'FALTA.*launch.sh alerts') $(echo "$list" | grep -c 'bien.*un solo moderador') $(echo "$list" | grep -c 'bien.*se puede restaurar')" '1 1 1 1'
is 'the list changes nothing' "$(cmp "$env" /tmp/env.launch && echo same) $(front /)" 'same 200 closed'
is 'the list shows no secrets' "$(echo "$list" | grep -cF -e "$(sed -n 's/^SITE_PASS=//p' "$env")" -e "$(sed -n 's/^TRADE_LINK_KEY=//p' "$env")")" 0
if echo 'https://example.com/hook' | sh scripts/launch.sh alerts 2>/dev/null; then echo 'FAIL not a webhook' >&2; exit 1; fi
is 'a wrong webhook changes nothing' "$(cmp "$env" /tmp/env.launch && echo same)" same
sh scripts/launch.sh eve >/dev/null; is 'the eve pauses publishing' "$(sh scripts/auto-deploy.sh status | head -n 1)" 'Automatic publishing: PAUSED'
sh scripts/launch.sh open
is 'open again' "$(front /)" '200 '
# S26-BE: the online test site, next to the real one. Twice, to see that a second time changes nothing in the gateway.
if [[ $HOW == git ]]; then
  branch=${BRANCH:-main}; gate=$(docker inspect -f '{{.Id}}' skintandem-caddy-1)
  sh scripts/dev.sh up "$branch"; pass=$(sed -n 's/^DEV_PASS=//p' ../skintandem-dev/env)
  dev() { curl -ksS -o /dev/null -w "$2" -H "Cookie: st_dev=${3-$pass}" "https://dev.skintandem.lvh.me$1"; }
  is 'dev is private' "$(dev / '%{http_code}' '') $(dev /api/v1/me '%{http_code}' wrong)" '403 403'
  is 'dev: the link lets you in' "$(dev "/entrar/$pass" '%{http_code}' '')" 302
  is 'dev answers' "$(dev / '%{http_code}') $(dev /api/v1/health/ready '%{http_code}') $(dev /metrics '%{http_code}')" '200 200 404'
  is 'dev signs in with Steam and comes back to dev' "$(dev /api/v1/auth/steam/start '%{redirect_url}' | grep -c '^https://steamcommunity.com/openid/login?.*return_to=https%3A%2F%2Fdev.skintandem.lvh.me%2F')" 1
  is 'dev has its own database' "$(docker exec skintandem-dev-dev-postgres-1 psql -U skintandem -d skintandem -Atc 'SELECT count(*) FROM users') $(sql 'SELECT count(*) FROM users')" '0 2'
  is 'the real site is the same' "$(front /) $(front /api/v1/health/ready)" '200  200 '
  now=$(docker inspect -f '{{.Id}}' skintandem-caddy-1); [[ $gate != "$now" ]]
  sh scripts/dev.sh up "$branch"; is 'the real gateway restarts once' "$(docker inspect -f '{{.Id}}' skintandem-caddy-1)" "$now"
  if sh scripts/dev.sh up 'x/../../y' 2>/dev/null; then echo 'FAIL not a branch' >&2; exit 1; fi
  sh scripts/dev.sh stop; is 'without dev, the real site answers' "$(front /)" '200 '
  echo delete | sh scripts/dev.sh reset; is 'reset only deletes dev' "$(sql 'SELECT count(*) FROM users')" 2
fi
echo "PASS upgrade from $LIVE ($HOW)"
