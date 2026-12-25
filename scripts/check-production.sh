#!/usr/bin/env bash
# Disposable CI runner only. Does not read the site's environment file.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_ENVIRONMENT:-} != github-hosted ]]; then
  echo 'Only run this check in the disposable GitHub-hosted workflow.' >&2
  exit 1
fi
project="stcheck-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
tmp=$(mktemp -d)
# The isolated network uses the real production gateway with a local CA.
cat >"$tmp/check.yml" <<'YAML'
services:
  caddy:
    ports: !reset []
networks:
  default:
    internal: true
YAML
export DOMAIN=skintandem-staging.lvh.me CADDY_LOCAL_CERTS=local_certs
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
export TRADE_LINK_KEY="$(openssl rand -base64 32)"
export METRICS_TOKEN="$(openssl rand -hex 32)"
export PRICE_SOURCE=disabled INSPECTION_SOURCE=disabled
export NEXT_PUBLIC_OPERATOR_NAME="CI Operator" NEXT_PUBLIC_CONTACT_EMAIL=ci@example.test
unset CSFLOAT_API_KEY NEXT_PUBLIC_INSPEKT_KEY CS2_SPACE_API_KEY COMPOSE_PROFILES
compose() {
  docker compose -p "$project" --env-file /dev/null -f infra/deploy/compose.prod.yaml -f "$tmp/check.yml" "$@"
}
compose config --format json | node -e '
 const spec=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
 const services=Object.values(spec.services);
 if(!spec.networks.default.internal || services.some(s=>s.ports?.length) ||
    spec.services.api.environment.AUTH_MODE!=="steam" || spec.services.pricing) process.exit(1)'
trap 'compose down >/dev/null' EXIT
docker pull node:22-alpine >/dev/null
compose up --build --wait --wait-timeout 180
for i in {1..20}; do
  if compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$tmp/root.crt" 2>/dev/null; then break; fi
  sleep 1
done
test -s "$tmp/root.crt"
# Only the public root certificate and smoke module are visible to the probe.
docker run --rm --network "${project}_default" \
  -v "$tmp/root.crt:/checks/root.crt:ro" \
  -v "$PWD/scripts/staging-smoke.mjs:/checks/smoke.mjs:ro" \
  node:22-alpine node /checks/smoke.mjs
test "$(compose exec -T postgres psql -X -U skintandem -d skintandem -Atc 'SELECT count(*) FROM users')" = 0
echo 'PASS isolated production stack with no seeded accounts'
# S23-E: containers run without privileges, the web cannot reach the database, and a backup can be restored.
for service in api web; do
  test "$(compose exec -T "$service" id -u)" != 0
  if compose exec -T "$service" sh -c 'touch /app/probe' 2>/dev/null; then echo "$service root filesystem is writable" >&2; exit 1; fi
done
if compose exec -T web node -e 'require("node:net").connect(5432,"postgres").on("connect",()=>process.exit(0)).on("error",()=>process.exit(1))' 2>/dev/null; then
  echo 'web can reach PostgreSQL' >&2; exit 1
fi
compose exec -T backup sh /backup.sh verify
echo 'PASS unprivileged containers, isolated database and restorable backup'
# S06-E: the real web image sends a nonce CSP that matches its own scripts, and the legal pages name the operator.
compose exec -T web node - <<'JS'
const fail=m=>{console.error(m);process.exit(1)};
(async()=>{
 const seen=new Set();
 for(const path of ['/','/privacy','/terms']){
  const res=await fetch('http://127.0.0.1:3000'+path),html=await res.text(),csp=res.headers.get('content-security-policy')??'';
  const nonce=/script-src 'self' 'nonce-([^']+)' 'strict-dynamic';/.exec(csp)?.[1];
  if(res.status!==200||!nonce)fail(path+' has no strict CSP');
  if(seen.has(nonce))fail('CSP nonce is reused');seen.add(nonce);
  const scripts=html.match(/<script\b[^>]*>/g)??[];
  if(!scripts.length||scripts.some(tag=>!tag.includes(`nonce="${nonce}"`)))fail(path+' has a script without the nonce');
  if(path!=='/'&&(!html.includes('CI Operator')||!html.includes('mailto:ci@example.test')))fail(path+' does not name the operator');
 }
})();
JS
echo 'PASS web CSP and legal pages'
# S26-L: closed before the launch. A countdown for everybody, and the private link lets you in.
export SITE_MODE=closed SITE_PASS="$(openssl rand -hex 12)"
compose up -d --no-deps caddy
gateway=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$(compose ps -q caddy)")
sleep 3
docker run --rm --network "${project}_default" --add-host "$DOMAIN:$gateway" -e SITE_PASS -e NODE_EXTRA_CA_CERTS=/checks/root.crt \
  -v "$tmp/root.crt:/checks/root.crt:ro" -v "$PWD/scripts/site-closed-check.mjs:/checks/closed.mjs:ro" \
  node:22-alpine node /checks/closed.mjs "https://$DOMAIN"
