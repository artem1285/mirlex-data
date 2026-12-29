#!/usr/bin/env bash
# Run only as root in a disposable Linux container with Node.js/npm, PostgreSQL
# server/client, Git, curl, iproute2, script and useradd. npm needs the lockfile cache or registry.
set -Eeuo pipefail
[[ $EUID == 0 && -f /.dockerenv ]]
source_repo=$(cd "$(dirname "$0")/../../.." && pwd -P)
stage=site/rop-cabinet2/staging
migration=$stage/accounting-nomenclature.sql
details_migration=$stage/accounting-nomenclature-details.sql
registry_migration=$stage/document-registry.sql
audit=$stage/acceptance/AUDIT-PP2414-GROUP40.sql
test_root=$(mktemp -d)
chmod 755 "$test_root"
export TEST_ROOT="$test_root" TEST_PORT=3116
cleanup() {
 if [[ -s $test_root/pid ]]; then kill "$(cat "$test_root/pid")" 2>/dev/null || true; fi
 runuser -u postgres -- pg_ctl -D "$test_root/db" -m fast stop >/dev/null 2>&1 || true
 rm -rf "$test_root"
}
trap cleanup EXIT
export PATH="$(pg_config --bindir):$PATH"
bin="$test_root/bin"
mkdir "$bin" "$test_root/socket" "$test_root/db"
chown postgres "$test_root/socket" "$test_root/db"
useradd -M mirlex_cab2_stage
runuser -u postgres -- initdb -D "$test_root/db" --auth-local=peer --auth-host=reject >/dev/null
runuser -u postgres -- pg_ctl -D "$test_root/db" -o "-h '' -k $test_root/socket" -l "$test_root/db/log" start >/dev/null
export PGHOST="$test_root/socket"
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
CREATE ROLE mirlex_cab2_stage LOGIN;
CREATE DATABASE mirlex_cabinet2_test;
\connect mirlex_cabinet2_test
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA cabinet2_staging AUTHORIZATION mirlex_cab2_stage;
CREATE TABLE public.mirlex2_claim_entry (id int);
CREATE TABLE public.mirlex2_claim_request (id int);
CREATE TABLE public.mirlex2_claim_source (id int);
INSERT INTO public.mirlex2_claim_entry VALUES (314);
INSERT INTO public.mirlex2_claim_request VALUES (315);
INSERT INTO public.mirlex2_claim_source VALUES (316);
SQL
public_hash() {
 runuser -u postgres -- pg_dump --schema=public --no-owner --no-acl mirlex_cabinet2_test |
  sed '/^\\restrict /d; /^\\unrestrict /d' | sha256sum
}
public_before=$(public_hash)
git -c safe.directory="$source_repo" -C "$source_repo" bundle create "$test_root/source.bundle" HEAD
git init -q -b fixture "$test_root/upstream"
git -C "$test_root/upstream" fetch -q "$test_root/source.bundle" HEAD
git -C "$test_root/upstream" switch -q -c assembled FETCH_HEAD
cd "$test_root/upstream"
git config user.name Tester
git config user.email test@example.invalid
cp "$migration" "$test_root/migration.sql"
cp "$details_migration" "$test_root/details-migration.sql"
cp "$registry_migration" "$test_root/registry-migration.sql"
cp "$audit" "$test_root/audit.sql"
cp "$stage/server.mjs" "$test_root/server.mjs"
sed -i "/readFile(new URL('.\/accounting-nomenclature.sql'/d" "$stage/server.mjs"
sed -i "/accounting-nomenclature-details.sql/d" "$stage/server.mjs"
sed -i "/readFile(new URL('.\/document-registry.sql'/d" "$stage/server.mjs"
git rm -q "$migration" "$details_migration" "$registry_migration" "$audit"
git commit -qam 'Earlier staging version'
branch=codex/cabinet2-browser-integration
git branch -f "$branch" HEAD
git clone -q -b "$branch" "$test_root/upstream" "$test_root/primary"
git -C "$test_root/primary" worktree add -q --detach "$test_root/checkout"
[[ -f $test_root/checkout/.git ]]
export TEST_CHECKOUT="$test_root/checkout"
git -C "$TEST_CHECKOUT" remote set-url origin https://github.com/artem1285/mirlex-data.git
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.file://$test_root/upstream.insteadOf" GIT_CONFIG_VALUE_0=https://github.com/artem1285/mirlex-data.git
cp "$test_root/migration.sql" "$migration"
cp "$test_root/details-migration.sql" "$details_migration"
cp "$test_root/registry-migration.sql" "$registry_migration"
cp "$test_root/audit.sql" "$audit"
cp "$test_root/server.mjs" "$stage/server.mjs"
printf '\n' >> "$stage/package-lock.json"
printf 'export {};\n' > "$stage/new-release.mjs"
git add "$migration" "$stage"
git commit -qm 'Approved migration and new application file'
git branch -f "$branch" HEAD
target=$(git rev-parse HEAD)
sed "s|^root=.*|root=$TEST_CHECKOUT|; s|^node=.*|node=$bin/node|; s|^port=.*|port=$TEST_PORT|; s|/var/tmp/mirlex-cabinet2-backup|$test_root/backup|" \
 "$source_repo/$stage/update-adminvps.sh" > "$test_root/updater"
for cmd in node npm psql pg_dump pg_restore; do ln -s "$(command -v "$cmd")" "$bin/$cmd"; done
export MIRLEX_STAGING_DATABASE_URL="postgresql://mirlex_cab2_stage@/mirlex_cabinet2_test?host=$PGHOST"
export MIRLEX_STAGING_SCHEMA=cabinet2_staging MIRLEX_STAGING_PORT="$TEST_PORT"
cat > "$bin/systemctl" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[[ $2 == mirlex-cabinet2-staging.service ]]
case "$1" in
 show) case "$4" in
  WorkingDirectory) echo "$TEST_CHECKOUT";;
  User) echo mirlex_cab2_stage;;
  MainPID) cat "$TEST_ROOT/pid";;
 esac;;
 restart)
  printf 'restart\n' >> "$TEST_ROOT/actions"
  if [[ -s $TEST_ROOT/pid ]]; then
   kill "$(cat "$TEST_ROOT/pid")"
   for n in {1..30}; do
    if [[ -z $(ss -H -ltn "sport = :$TEST_PORT") ]]; then break; fi
    sleep .1
   done
  fi
  cd "$TEST_CHECKOUT"
  setsid runuser -u mirlex_cab2_stage -- sh -c 'echo $$; exec "$1" site/rop-cabinet2/staging/server.mjs >&2' sh "$TEST_ROOT/bin/node" </dev/null > "$TEST_ROOT/pid" 2>> "$TEST_ROOT/server.log" &
  ;;
 stop|start) printf 'Unexpected %s of transient unit\n' "$1" >&2; exit 1;;
esac
STUB
chmod 755 "$bin/systemctl"
cd "$TEST_CHECKOUT"
npm ci --prefix "$stage" --ignore-scripts --no-audit --no-fund >/dev/null
"$bin/systemctl" restart mirlex-cabinet2-staging.service
for n in {1..30}; do curl -fsS "http://127.0.0.1:$TEST_PORT/healthz" 2>/dev/null && break; sleep .2; done
if ! curl -fsS "http://127.0.0.1:$TEST_PORT/healthz" >/dev/null; then cat "$test_root/server.log" >&2; exit 40; fi
stage_sql(){
 runuser -u mirlex_cab2_stage -- env PGOPTIONS='-c search_path=cabinet2_staging' \
  psql -w -XAt -v ON_ERROR_STOP=1 -d mirlex_cabinet2_test "$@"
}
# Simulate a test database already populated with a nomenclature item.
stage_sql < "$test_root/migration.sql" >/dev/null
stage_sql <<'SQL' >/dev/null
insert into mirlex2_demo_scenario (organization_id,name,gross_kg,operations)
values ('existing-org','Существующая организация',0,
 (select jsonb_agg(jsonb_build_object('id',id,'quantity','1000','type','production')) from generate_series(1,1000) id));
insert into mirlex2_nomenclature values
 ('existing-org','00000000-0000-4000-8000-000000000001',7,'production','13.92.11.110','Одеяла','одеяла');
SQL
snapshot(){
 runuser -u postgres -- psql -XAt -v ON_ERROR_STOP=1 -d "$1" -c  "select md5(operations::text) || ':' || jsonb_array_length(operations) from cabinet2_staging.mirlex2_demo_scenario where organization_id='existing-org';
  select id || ':' || version || ':' || name from cabinet2_staging.mirlex2_nomenclature where organization_id='existing-org';"
}
data_before=$(snapshot mirlex_cabinet2_test)
[[ $data_before == *:1000*$'\n'*:7:Одеяла ]]
: > "$test_root/actions"
baseline=$(git rev-parse HEAD)
umask 077
bash "$test_root/updater" --check "$target"
[[ $(stage_sql -c "select to_regclass('cabinet2_staging.mirlex2_document_registry') is null") == t ]]
[[ $(git rev-parse HEAD) == "$baseline" && ! -s $test_root/actions ]]
if git cat-file -e "$target^{commit}" 2>/dev/null; then exit 34; fi
touch dirty
if bash "$test_root/updater" --check "$target"; then exit 31; fi
rm dirty
chmod 600 "$stage/server.mjs"
if bash "$test_root/updater" --check "$target"; then exit 33; fi
chmod 644 "$stage/server.mjs"
if printf '%s\n' "$target" | bash "$test_root/updater" "$target"; then exit 36; fi
operator() {
 printf '%s\n' "$2" | script -qec "bash '$test_root/updater' '$1'" /dev/null
}
if operator "$target" "$baseline"; then exit 37; fi
[[ $(git rev-parse HEAD) == "$baseline" && ! -s $test_root/actions ]]
if git cat-file -e "$target^{commit}" 2>/dev/null; then exit 38; fi
lock=$(git rev-parse --absolute-git-dir)/mirlex-cab2-update.lock
(
 exec 8>"$lock"
 flock -n 8
 if operator "$target" "$target" 8>&- > "$test_root/blocked.log"; then exit 39; fi
 grep -q 'Уже идёт обновление.' "$test_root/blocked.log"
)
[[ $(git rev-parse HEAD) == "$baseline" && ! -s $test_root/actions ]]
operator "$target" "$target"
[[ $(git rev-parse HEAD) == "$target" && $(cat "$test_root/actions") == restart ]]
runuser -u mirlex_cab2_stage -- test -r "$stage/new-release.mjs"
[[ $(stage_sql -c "select to_regclass('cabinet2_staging.mirlex2_document_registry') is not null") == t ]]
backup=$(find "$test_root" -name staging.dump -print -quit)
[[ -s $backup && $(stat -c '%a' "$backup") == 600 ]]
if grep -qw public < <(pg_restore --list "$backup"); then exit 35; fi
[[ $(public_hash) == "$public_before" ]]
[[ $(snapshot mirlex_cabinet2_test) == "$data_before" ]]
runuser -u postgres -- createdb mirlex_restore_check
runuser -u postgres -- pg_restore -w --exit-on-error -d mirlex_restore_check < "$backup"
[[ $(snapshot mirlex_restore_check) == "$data_before" ]]
: > "$test_root/actions"
bash "$test_root/updater" "$target"
[[ ! -s $test_root/actions ]]
cd "$test_root/upstream"
sed -i "s/{status:'ok'}/{status:'broken'}/" "$stage/server.mjs"
git commit -qam 'Broken health check'
git branch -f "$branch" HEAD
broken=$(git rev-parse HEAD)
cd "$TEST_CHECKOUT"
if operator "$broken" "$broken"; then exit 32; fi
[[ $(git rev-parse HEAD) == "$target" && $(wc -l < "$test_root/actions") == 2 ]]
[[ $(curl -fsS "http://127.0.0.1:$TEST_PORT/healthz") == '{"status":"ok"}' ]]
[[ $(public_hash) == "$public_before" ]]
[[ $(git -C "$test_root/primary" rev-parse HEAD) == "$baseline" ]]
[[ $(snapshot mirlex_cabinet2_test) == "$data_before" ]]
# Exercise the combined updater with a controlled failure after successful healthz.
: > "$test_root/actions"
cd "$test_root/upstream"
git checkout -q "$target"
printf '#!/bin/sh\necho fixture-https-failure >&2\nexit 41\n' > "$stage/install-https-route.sh"
git commit -qam 'Working backend with a rejected HTTPS installation'
git branch -f "$branch" HEAD
https_failure=$(git rev-parse HEAD)
cd "$TEST_CHECKOUT"
if printf '%s\n' "$https_failure" | script -qec "bash '$test_root/updater' --with-https '$https_failure'" /dev/null > "$test_root/https.log"; then exit 41; fi
grep -q 'fixture-https-failure' "$test_root/https.log"
grep -q 'Откат выполнен' "$test_root/https.log"
[[ $(git rev-parse HEAD) == "$target" && $(wc -l < "$test_root/actions") == 2 ]]
[[ $(public_hash) == "$public_before" ]]
[[ $(snapshot mirlex_cabinet2_test) == "$data_before" ]]
printf 'Linked root worktree, lock contention, real PostgreSQL peer, public isolation, umask and transient-unit restart/rollback passed.\n'
