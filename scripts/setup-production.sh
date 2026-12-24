#!/usr/bin/env sh
# Generates infra/deploy/.env.production for the Steam-mode deployment.
# Usage: sh scripts/setup-production.sh skintandem.example.com
# Run it ONCE. Regenerating TRADE_LINK_KEY makes every saved Trade URL unreadable.
set -eu
DOMAIN="${1:-}"
case "$DOMAIN" in
  ""|http*|*/*|*:*|*" "*) echo "Usage: sh scripts/setup-production.sh your.domain.com   (host only: no https://, no path, no port)" >&2; exit 1 ;;
esac
OUT="$(dirname "$0")/../infra/deploy/.env.production"
if [ -e "$OUT" ]; then echo "$OUT already exists. Not overwriting it (it holds TRADE_LINK_KEY). Edit it by hand." >&2; exit 1; fi
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
case "$DOMAIN" in localhost|lvh.me|*.lvh.me) LOCAL_CERTS=local_certs ;; *) LOCAL_CERTS= ;; esac
umask 077
cat > "$OUT" <<ENV
# SkinTandem production (AUTH_MODE=steam). Generated $(date -u +%Y-%m-%dT%H:%M:%SZ). Keep this file secret and backed up.
DOMAIN=$DOMAIN
# Database password for the internal PostgreSQL container (never exposed to the internet).
POSTGRES_PASSWORD=$(openssl rand -hex 24)
# Encrypts Trade URL tokens. Back it up: losing or changing it invalidates every saved Trade URL.
TRADE_LINK_KEY=$(openssl rand -base64 32)
# Bearer token for GET http://api:4000/metrics from inside the server (not reachable through the public domain).
METRICS_TOKEN=$(openssl rand -hex 32)
LOG_FORMAT=json
# local_certs: Caddy signs the certificate with its own local CA (local test). Empty: Let's Encrypt.
CADDY_LOCAL_CERTS=$LOCAL_CERTS
# Fill in both before opening the site: who runs it and where people can write (shown on /privacy and /terms).
# These three are public and baked into the web image: rebuild "web" after changing them.
NEXT_PUBLIC_OPERATOR_NAME=
NEXT_PUBLIC_CONTACT_EMAIL=
NEXT_PUBLIC_EXTENSION_URL=
# Microsoft Clarity project id (heatmaps, only for people who accept). Empty: off.
NEXT_PUBLIC_CLARITY_ID=
ENV
echo "Created $OUT for https://$DOMAIN"
UP="docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production up -d --build"
if [ -n "$LOCAL_CERTS" ]; then
  echo "Next (local test): $UP"
  echo "Then open https://$DOMAIN and trust Caddy's local certificate (docs/runbook.md#local-steam-test)."
else
  echo "Next: point the DNS A/AAAA record of $DOMAIN to this server, open ports 80 and 443, then:"
  echo "  $UP"
fi
