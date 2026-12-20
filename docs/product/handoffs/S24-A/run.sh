#!/bin/sh
# Fresh demo database, API on :4000 (web dev server must already run on :3000), then the audit.
set -e
REPO=${REPO:-$(git rev-parse --show-toplevel)}; DB=${DB:-s24a}
pkill -f "apps/api/src/main.ts" || true; sleep 1
PGPASSWORD=localdev psql "${PGADMIN_URL:-postgresql://skintandem:localdev@127.0.0.1:55432/postgres}" -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" 2>/dev/null
(cd "$REPO" && DEMO_MODE=1 DATABASE_URL=postgresql://skintandem:localdev@127.0.0.1:55432/$DB nohup node --import tsx apps/api/src/main.ts > /tmp/$DB-api.log 2>&1 &)
for i in $(seq 1 30); do curl -sf http://127.0.0.1:4000/api/v1/health/ready >/dev/null && break; sleep 1; done
CHROMIUM_PATH=${CHROMIUM_PATH:?set CHROMIUM_PATH} OUT=${OUT:-shots} python3 "$(dirname "$0")/audit.py" 2>err.txt
