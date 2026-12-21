#!/usr/bin/env bash
# Checks the kitchen alert triggers (web/supabase/staff-alert-trigger.sql) on a throwaway local Postgres.
# Usage: bash run_alert_test.sh /path/to/shared/supabase   (the folder holding migrations/ and tests/local_stub.sql)
# Run as a normal user (initdb refuses root). Exit 0 only when every check passed.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
core="${1:?path to shared/supabase}"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
port="${PG_PORT:-55434}"
tmp="$(mktemp -d)"
cleanup() { "$bin/pg_ctl" -D "$tmp/db" stop -m fast >/dev/null 2>&1; rm -rf "$tmp"; }
trap cleanup EXIT
"$bin/initdb" -D "$tmp/db" -U postgres -A trust >/dev/null || exit 1
"$bin/pg_ctl" -D "$tmp/db" -o "-k $tmp -p $port -c listen_addresses='' -c timezone=UTC" -l "$tmp/log" start >/dev/null || exit 1
run() { psql -h "$tmp" -p "$port" -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA -o /dev/null -f "$1" 2>&1; }
run "$core/tests/local_stub.sql" | grep -E "ERROR" && exit 1
for m in "$core"/migrations/*.sql "$here/alert_stub.sql" "$here/../staff-alert-trigger.sql"; do
  run "$m" | grep -E "ERROR" && { echo "in $m"; exit 1; }; done
out="$(run "$here/staff_alert_test.sql")"; code=$?
echo "$out" | sed -n 's/.*NOTICE:  //p; /ERROR/p'
{ [ $code -eq 0 ] && ! echo "$out" | grep -q "ERROR"; } || exit 1
