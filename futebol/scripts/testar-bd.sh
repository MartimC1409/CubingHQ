#!/usr/bin/env bash
# Testes da base de dados: cria um PostgreSQL descartável, aplica o shim do Supabase e as migrações,
# corre os testes de tests/db e apaga tudo no fim. Não toca em nenhuma base de dados real.
# Requisitos: PostgreSQL 15+ com as extensões pg_trgm e unaccent (pacote contrib).
set -euo pipefail
cd "$(dirname "$0")/.."

find_pg_bin() {
  if [[ -n "${PG_BIN:-}" ]]; then echo "$PG_BIN"; return; fi
  if command -v pg_ctl >/dev/null 2>&1; then dirname "$(command -v pg_ctl)"; return; fi
  local candidate
  candidate="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
  if [[ -n "$candidate" ]]; then echo "$candidate"; return; fi
  echo "PostgreSQL não encontrado. Instala-o ou define PG_BIN com a pasta de pg_ctl." >&2
  exit 1
}

PG_BIN="$(find_pg_bin)"
PORT="${PG_TEST_PORT:-54329}"
DATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/relvado-pg-XXXXXX")"

# O PostgreSQL recusa correr como root: nesse caso usa o utilizador postgres.
run_pg() {
  if [[ "$(id -u)" == "0" ]]; then
    runuser -u postgres -- "$@"
  else
    "$@"
  fi
}

cleanup() {
  run_pg "$PG_BIN/pg_ctl" -D "$DATA_DIR/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$DATA_DIR"
}
trap cleanup EXIT

if [[ "$(id -u)" == "0" ]]; then chown postgres "$DATA_DIR"; fi

run_pg "$PG_BIN/initdb" -D "$DATA_DIR/data" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
run_pg "$PG_BIN/pg_ctl" -D "$DATA_DIR/data" -o "-p $PORT -k $DATA_DIR -c listen_addresses=127.0.0.1 -c fsync=off -c wal_level=logical" -l "$DATA_DIR/log" -w start >/dev/null

export PGOPTIONS="-c client_min_messages=warning"
PSQL=("$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PORT" -U postgres -d postgres)
"${PSQL[@]}" -f tests/db/shim.sql
for migration in supabase/migrations/*.sql; do
  echo "→ $migration"
  "${PSQL[@]}" -f "$migration"
done

export TEST_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres"
npx vitest run --project db "$@"
