#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm ci --ignore-scripts --no-audit --no-fund
cabinet_password=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')
cabinet_db=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_DB=mirlex_cabinet2_test -e "POSTGRES_PASSWORD=$cabinet_password" postgres:18)
cleanup() { docker stop "$cabinet_db" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cabinet_ready=false
for attempt in {1..30}; do
  if docker exec "$cabinet_db" pg_isready -h 127.0.0.1 -U postgres -d mirlex_cabinet2_test >/dev/null; then
    cabinet_ready=true
    break
  fi
  sleep 1
done
if [[ $cabinet_ready != true ]]; then
  echo 'Тестовая PostgreSQL не запустилась.' >&2
  exit 1
fi
if [[ ${MIRLEX_STAGING_SCHEMA:-} == cabinet2_staging ]]; then
  docker exec "$cabinet_db" psql -U postgres -d mirlex_cabinet2_test -v ON_ERROR_STOP=1 -c "CREATE SCHEMA cabinet2_staging" >/dev/null
fi
cabinet_address=$(docker port "$cabinet_db" 5432/tcp)
cabinet_url="postgres://postgres:$cabinet_password@$cabinet_address/mirlex_cabinet2_test"
if [[ -n ${MIRLEX_STAGING_DATABASE_URL_FILE:-} ]]; then
  (umask 077; printf "export MIRLEX_STAGING_DATABASE_URL=%q\n" "$cabinet_url" > "$MIRLEX_STAGING_DATABASE_URL_FILE")
fi
MIRLEX_STAGING_DATABASE_URL="$cabinet_url" node server.mjs "$@"
