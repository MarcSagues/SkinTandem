#!/usr/bin/env bash
# Disposable CI runner only. Starts the version that is on skintandem.com, with somebody's data in it, and publishes $SHA over it
# with scripts/deploy.sh, exactly as on the server. HOW: the working copy is a Git clone, or an unpacked archive.
# Move LIVE to the published version when a new migration arrives: the failure case needs one to break.
set -euo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then echo 'Only in the disposable GitHub-hosted workflow.' >&2; exit 1; fi
LIVE=2f235a55835909100627976c897ecee58d18bc03 LIVE_SCHEMA=033_steam_sender
: "${SHA:?}" "${HOW:?}"
repo=https://github.com/MarcSagues/SkinTandem src=$PWD site=/tmp/srv/skintandem
export CURL_OPTS=-k
mkdir -p /tmp/srv
if [[ $HOW == git ]]; then git clone -q "$repo" "$site"; git -C "$site" checkout -q "$LIVE"
else mkdir "$site"; curl -fsSL "https://codeload.github.com/MarcSagues/SkinTandem/tar.gz/$LIVE" | tar -xz --strip-components=1 -C "$site"; fi
cd "$site"; env=infra/deploy/.env.production
sh scripts/setup-production.sh skintandem.lvh.me >/dev/null
sed -i 's/^NEXT_PUBLIC_OPERATOR_NAME=.*/NEXT_PUBLIC_OPERATOR_NAME=CI Operator/; s/^NEXT_PUBLIC_CONTACT_EMAIL=.*/NEXT_PUBLIC_CONTACT_EMAIL=ci@example.test/' "$env"
prod() { docker compose -f infra/deploy/compose.prod.yaml --env-file "$env" "$@"; }
sql() { prod exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U skintandem -d skintandem -At -c "$1"; }
is() { [[ "$2" == "$3" ]] || { echo "FAIL $1: «$2», expected «$3»" >&2; exit 1; }; echo "PASS $1"; }
schema() { sql 'SELECT max(version) FROM schema_migrations'; }
front() { curl -ksS -o /dev/null -w "%{http_code} %header{x-site}" "https://skintandem.lvh.me$1"; }
prod up -d --build --wait --wait-timeout 240 || { ss -ltnp | grep -E ':(80|443) ' || true; sleep 10; prod up -d --wait --wait-timeout 240; }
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
is 'data kept, Traders emptied' "$(sql 'SELECT (SELECT count(*) FROM users), (SELECT bool_or(show_in_traders) FROM user_settings)')" '2|f'
is 'closed for everybody' "$(front /)" '200 closed'
is 'legal pages answer' "$(front /terms) $(curl -ks https://skintandem.lvh.me/terms | grep -c 'CI Operator')" '200  1'
is 'the private link lets you in' "$(curl -ksS -o /dev/null -w '%{http_code}' "https://skintandem.lvh.me/entrar/$(sed -n 's/^SITE_PASS=//p' "$env")")" 302
is 'a backup was made' "$(prod exec -T backup sh -c 'ls /backups/*.dump | wc -l' | tr -d ' ' | awk '{print ($1>=2)}')" 1
is 'previous images kept' "$(docker images -q 'skintandem-api:prev-*' | sort -u | wc -l | awk '{print ($1>=1)}')" 1
[[ $HOW != git ]] || is 'the change made on the server was kept aside' "$(grep -c 'a change made on the server' /tmp/srv/skintandem-local-*.patch)" 1

sh scripts/staff.sh reserve friend
is 'the reserve' "$(sh scripts/staff.sh list | tr '\n' ',')" 'moderator · Owner,reserve · Friend,'
if sh scripts/staff.sh reserve Owner 2>/dev/null; then echo 'FAIL nobody is left to moderate' >&2; exit 1; fi
if sh scripts/staff.sh reserve "x' OR 1=1 --" 2>/dev/null; then echo 'FAIL' >&2; exit 1; fi
is 'there is always a moderator' "$(sh scripts/staff.sh list | grep -c '^moderator')" 1
sh scripts/site.sh open
is 'open again' "$(front /)" '200 '
echo "PASS upgrade from $LIVE ($HOW)"
