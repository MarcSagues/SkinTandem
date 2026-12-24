#!/bin/sh
# S23-E · PostgreSQL backups for the production compose. The folder is a literal path on purpose: no deletion here
# depends on a variable.
#   loop    dump now and then every 24 h, keeping KEEP_DAYS days
#   once    one dump
#   recent  healthcheck: a finished dump younger than 26 h exists
#   verify  restore the newest dump into a throwaway database and compare the migrations; never touches the live one
set -eu
umask 077
once() {
  name="/backups/skintandem-$(date -u +%Y%m%dT%H%M%SZ).dump"
  pg_dump --format=custom --file="$name.part"
  # A dump that cannot be listed is not a backup.
  pg_restore --list "$name.part" >/dev/null
  mv "$name.part" "$name"
  find /backups -maxdepth 1 -type f -name 'skintandem-*.dump' -mtime "+${KEEP_DAYS:-14}" -delete
  find /backups -maxdepth 1 -type f -name 'skintandem-*.dump.part' -mmin +60 -delete
  # The API warns when this is more than a day old.
  psql -XAtqc "INSERT INTO ops_heartbeats(name,at) VALUES('backup',now()) ON CONFLICT(name) DO UPDATE SET at=now()" >/dev/null || echo 'heartbeat not written' >&2
  echo "backup ok: $(basename "$name") $(wc -c <"$name") bytes"
}
case "${1:-}" in
  once) once ;;
  recent) test -n "$(find /backups -maxdepth 1 -name 'skintandem-*.dump' -mmin -1560 | head -n 1)" ;;
  loop)
    while :; do
      if (once); then sleep 86400; else echo 'backup FAILED; retrying in 5 minutes' >&2; sleep 300; fi
    done ;;
  verify)
    file=$(ls -1t /backups/skintandem-*.dump | head -n 1); test -n "$file"
    dropdb --if-exists skintandem_verify; createdb skintandem_verify
    trap 'dropdb --if-exists skintandem_verify' EXIT
    pg_restore --exit-on-error --no-owner --dbname=skintandem_verify "$file"
    live=$(psql -XAtc 'SELECT max(version) FROM schema_migrations'); copy=$(psql -XAtd skintandem_verify -c 'SELECT max(version) FROM schema_migrations')
    test "$live" = "$copy"
    echo "restore ok: $(basename "$file") schema $copy" ;;
  *) echo 'usage: backup.sh loop|once|recent|verify' >&2; exit 2 ;;
esac
