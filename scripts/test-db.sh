#!/usr/bin/env bash
# Applies every migration to an empty Postgres (with pgvector), re-applies the
# latest one to prove idempotency, then runs the security regression tests.
#
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/test-db.sh
#
# Quick local Postgres:  docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg16
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?set DATABASE_URL to an EMPTY throwaway database}"
psql_() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q "$@"; }

psql_ -f supabase/tests/00_supabase_stubs.sql
for f in $(ls supabase/migrations/*.sql | sort); do
  echo "→ $(basename "$f")"
  psql_ -f "$f"
done
echo "→ re-applying $(basename "$f") (idempotency)"
psql_ -f "$f"

psql_ -f supabase/tests/security_test.sql
echo "✓ migrations + security tests passed"
