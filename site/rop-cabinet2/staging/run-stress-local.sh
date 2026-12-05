#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
trial_password=$(openssl rand -hex 24)
# Keep the same host port after a Docker stop/start.
free_port() {
 node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}
trial_pg_port=$(free_port)
trial_db=$(docker run -d -p "127.0.0.1:$trial_pg_port:5432" -e POSTGRES_DB=mirlex_cabinet2_test -e "POSTGRES_PASSWORD=$trial_password" postgres:18)
trial_dir=$(mktemp -d)
cleanup(){
 if [[ -n ${trial_backend:-} ]]; then kill "$trial_backend" 2>/dev/null || true; fi
 docker rm -fv "$trial_db" >/dev/null
 rm -rf "$trial_dir"
}
trap cleanup EXIT
for n in {1..30}; do
 if docker exec "$trial_db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
 sleep 1
done
docker exec "$trial_db" psql -U postgres -d mirlex_cabinet2_test -v ON_ERROR_STOP=1 -c  'CREATE SCHEMA cabinet2_staging; CREATE TABLE cabinet2_staging.stress_disposable_guard (id integer);' >/dev/null
export MIRLEX_STRESS_DATABASE_URL="postgres://postgres:$trial_password@$(docker port "$trial_db" 5432/tcp)/mirlex_cabinet2_test"
if [[ ${1:-} == --operational ]]; then
 export MIRLEX_STRESS_CONTAINER="$trial_db"
 node --test --test-name-pattern="${MIRLEX_OPERATIONAL_TEST_PATTERN:-.*}" operational.test.mjs
 exit
fi
trial_port=${MIRLEX_STRESS_PORT:-$(free_port)}
env -i PATH="$PATH" MIRLEX_STAGING_DATABASE_URL="$MIRLEX_STRESS_DATABASE_URL" MIRLEX_STAGING_SCHEMA=cabinet2_staging  node server.mjs --port "$trial_port" >"$trial_dir/backend.log" 2>&1 &
trial_backend=$!
export MIRLEX_STRESS_TEST_URL="http://127.0.0.1:$trial_port" MIRLEX_STRESS_CONTAINER="$trial_db" MIRLEX_STRESS_PID="$trial_backend"
for n in {1..30}; do
 if grep -Fq "MIRLEX staging listening on 127.0.0.1:$trial_port" "$trial_dir/backend.log" &&     curl -fsS "$MIRLEX_STRESS_TEST_URL/healthz" >/dev/null 2>&1; then break; fi
 if ! kill -0 "$trial_backend" 2>/dev/null; then cat "$trial_dir/backend.log" >&2; exit 1; fi
 sleep 1
done
if ! node --test stress-api.test.mjs; then
 tail -n 25 "$trial_dir/backend.log" >&2
 exit 1
fi
