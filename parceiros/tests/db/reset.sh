#!/usr/bin/env bash
# Recria o banco local de testes e aplica stub + migrations (+ seed opcional)
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGPASSWORD=${PGPASSWORD:-postgres}
PSQL="psql -h ${PGHOST:-localhost} -U ${PGUSER:-postgres} -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists flyb_test" -c "create database flyb_test"
$PSQL -d flyb_test -f tests/db/supabase-stub.sql
for f in supabase/migrations/*.sql; do $PSQL -d flyb_test -f "$f"; done
if [ "${1:-}" = "--seed" ]; then $PSQL -d flyb_test -c "select set_config('app.allow_demo_seed', 'on', false)" -c "select set_config('app.demo_password', 'local-demo-only-123', false)" -f supabase/seed.sql; fi
echo "Banco flyb_test pronto."
