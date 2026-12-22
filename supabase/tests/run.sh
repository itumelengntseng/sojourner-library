#!/usr/bin/env bash
# Runs the RLS test-suite against a throwaway database on a local Postgres (16+).
# Usage: npm run test:rls     (needs a running local Postgres; uses sudo -u postgres if available)
set -euo pipefail
cd "$(dirname "$0")/.."
DB="sl_rls_test_$$"
PSQL=(psql -v ON_ERROR_STOP=1 -q)
if [ "$(id -u)" = "0" ] && id postgres >/dev/null 2>&1; then RUN=(su postgres -c); else RUN=(bash -c); fi
"${RUN[@]}" "createdb $DB"
trap '"${RUN[@]}" "dropdb --if-exists $DB"' EXIT
cat tests/bootstrap.sql migrations/*.sql tests/rls.sql > "/tmp/$DB.sql"
chmod 644 "/tmp/$DB.sql"
"${RUN[@]}" "psql -v ON_ERROR_STOP=1 -q -t -A -d $DB -f /tmp/$DB.sql" 2>&1 | grep -E "NOTICE|ERROR|FAILED|PASSED" | sed "s/^psql:[^:]*:[0-9]*: //"
rm -f "/tmp/$DB.sql"
