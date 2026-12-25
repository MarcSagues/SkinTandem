#!/usr/bin/env sh
# S26-K · Who moderates. Run it on the server, from anywhere:
#   sh scripts/staff.sh list
#   sh scripts/staff.sh reserve "Name"     only sees the cases that involve every moderator (ADR-019)
#   sh scripts/staff.sh moderator "Name"   sees and decides everything, except their own cases
# Only for people who already have a role: the first time is in docs/runbook.md, by SteamID.
set -eu
cd "$(dirname "$0")/.."
sql() { docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U skintandem -d skintandem -At -F ' · ' "$@"; }
list() { echo 'SELECT s.role, u.display_name FROM staff_roles s JOIN users u ON u.id=s.user_id ORDER BY s.role, u.display_name;' | sql; }
case "${1:-}" in
  list) list ;;
  reserve|moderator)
    [ -n "${2:-}" ] || { echo 'Whose? sh scripts/staff.sh list' >&2; exit 1; }
    # Exactly one person with that name, and always a moderator left.
    done=$(sql -v role="$1" -v name="$2" <<'SQL'
WITH who AS (SELECT s.user_id FROM staff_roles s JOIN users u ON u.id=s.user_id WHERE lower(btrim(u.display_name))=lower(btrim(:'name')))
UPDATE staff_roles SET role=:'role' WHERE user_id=(SELECT min(user_id) FROM who) AND (SELECT count(*) FROM who)=1
   AND (:'role'='moderator' OR EXISTS(SELECT 1 FROM staff_roles m WHERE m.role='moderator' AND m.user_id NOT IN (SELECT user_id FROM who))) RETURNING 1;
SQL
)
    if [ "$done" = 1 ]; then echo "$2 is now: $1"; else echo "Nothing changed: there is no single staff member called \"$2\", or no moderator would be left. Now:" >&2; list >&2; exit 1; fi ;;
  *) sed -n '2,6p' "$0" >&2; exit 1 ;;
esac
