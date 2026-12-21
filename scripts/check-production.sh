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
