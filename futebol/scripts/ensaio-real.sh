#!/usr/bin/env bash
# Ensaio de ponta a ponta com o caminho REAL dos dados, sem rede nem chaves:
#   PostgreSQL descartável → migrações → worker verdadeiro (fornecedores simulados) → app compilada
#   em modo real (lê só da base de dados) → Playwright abre as páginas.
# No fim apaga tudo. Nunca toca numa base de dados que não seja a descartável.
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
PORT="${PG_ENSAIO_PORT:-54331}"
DATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/relvado-ensaio-XXXXXX")"

run_pg() {
  if [[ "$(id -u)" == "0" ]]; then runuser -u postgres -- "$@"; else "$@"; fi
}
cleanup() {
  run_pg "$PG_BIN/pg_ctl" -D "$DATA_DIR/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$DATA_DIR"
}
trap cleanup EXIT
if [[ "$(id -u)" == "0" ]]; then chown postgres "$DATA_DIR"; fi

run_pg "$PG_BIN/initdb" -D "$DATA_DIR/data" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
run_pg "$PG_BIN/pg_ctl" -D "$DATA_DIR/data" -o "-p $PORT -k $DATA_DIR -c listen_addresses=127.0.0.1 -c fsync=off" -l "$DATA_DIR/log" -w start >/dev/null

export PGOPTIONS="-c client_min_messages=warning"
PSQL=("$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PORT" -U postgres -d postgres)
"${PSQL[@]}" -f tests/db/shim.sql
for migration in supabase/migrations/*.sql; do "${PSQL[@]}" -f "$migration"; done

# Modo real: nunca demonstração (a compilação e o servidor leem só a base de dados descartável).
export DEMO_MODE=false
export DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres"
export REVALIDACAO_SEGREDO="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')"
unset PGOPTIONS

echo "→ worker: dia de jogo até às 20:45 (jogo a decorrer)"
npx tsx tests/e2e-real/semear.ts ao-vivo

if [[ "${SEM_BUILD:-}" != "1" ]]; then
  echo "→ compilar a app (modo real)"
  npx next build >/dev/null
fi

echo "→ Playwright"
npx playwright test --config playwright.real.config.ts "$@"
