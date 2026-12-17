#!/usr/bin/env bash
set -Eeuo pipefail

root=/opt/mirlex-cabinet2-staging
node=/opt/mirlex-node/bin/node
service_user=mirlex_cab2_stage
unit=mirlex-cabinet2-staging.service
port=3000
branch=refs/heads/codex/cabinet2-browser-integration
database=mirlex_cabinet2_test
schema=cabinet2_staging
stage=site/rop-cabinet2/staging

die() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }
dry=false
with_https=false
configure_auth=false
case "${1:-}" in
 --check) dry=true; shift ;;
 --with-https) with_https=true; shift ;;
 --configure-https) with_https=true; configure_auth=true; shift ;;
esac
if $with_https && ((EUID != 0)); then die 'Для установки HTTPS запустите от root.'; fi
[[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]] ||
 die 'Использование: mirlex-cab2-update [--check | --with-https | --configure-https] <полный SHA PR № 6>'
target=$1
export GIT_OPTIONAL_LOCKS=0

export PATH="${node%/*}:/usr/sbin:/usr/bin:/sbin:/bin"
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGDATABASE PGOPTIONS
umask 077
cd "$root"
[[ -O $root && -O $root/.git ]] || die 'Запустите от владельца checkout и .git (на стенде — root).'
[[ $(git rev-parse --show-toplevel) == "$root" ]] || die 'Неверный каталог checkout.'
git_dir=$(git rev-parse --absolute-git-dir)
[[ -d $git_dir && -O $git_dir ]] || die 'Каталог метаданных checkout должен принадлежать владельцу checkout.'
origin=$(git config --get remote.origin.url)
case "$origin" in
 https://github.com/artem1285/mirlex-data|https://github.com/artem1285/mirlex-data.git|git@github.com:artem1285/mirlex-data.git|ssh://git@github.com/artem1285/mirlex-data.git) ;;
 *) die 'origin не указывает на artem1285/mirlex-data.' ;;
esac
for cmd in psql pg_dump pg_restore curl ss systemctl flock; do
 command -v "$cmd" >/dev/null || die "Отсутствует $cmd."
done
[[ -x $node ]] || die 'Отсутствует Node.js стенда.'
[[ -z $(git status --porcelain --untracked-files=all) ]] || die 'В checkout есть локальные изменения.'
previous=$(git rev-parse HEAD)
unit_dir=$(systemctl show "$unit" -p WorkingDirectory --value)
[[ $(systemctl show "$unit" -p User --value) == "$service_user" &&
   ( $unit_dir == "$root" || $unit_dir == "$root/$stage" ) ]] ||
 die 'Пользователь или рабочий каталог тестового сервиса не совпадает с ожидаемым.'

scratch=
backup=
auth_backup=
auth_changed=false
auth_dropin=/etc/systemd/system/"$unit".d/99-mirlex-cabinet2-auth.conf
auth_env=${auth_dropin%.conf}.env
restart_required=false
dependency_install=false
inspect=()
if ((EUID == 0)); then
 command -v runuser >/dev/null || die 'Отсутствует runuser.'
else
 command -v sudo >/dev/null || die 'Отсутствует sudo.'
fi
as_service() {
 if ((EUID == 0)); then runuser -u "$service_user" -- "$@"; else sudo -u "$service_user" -- "$@"; fi
}
restart_service() {
 # A stopped transient unit can be garbage-collected. Keep one restart job.
 if ((EUID == 0)); then systemctl restart "$unit" 9>&-; else sudo systemctl restart "$unit" 9>&-; fi
}
db() {
 # Explicit environment survives sudo and excludes inherited PG configuration.
 local client=$1
 shift
 as_service env -i PATH="$PATH" PGOPTIONS="-c search_path=$schema" "$client" --dbname="$db_connection" "$@"
}
switch_version() (
 umask 022
 git -c core.hooksPath=/dev/null switch --quiet --detach "$1"
)
runtime() {
 local pid
 pid=$(systemctl show "$unit" -p MainPID --value)
 [[ $pid =~ ^[1-9][0-9]*$ ]] || return 1
 as_service "$node" - "$pid" "$root/$stage/server.mjs" "$node" "$schema" "$port" <<'JS'
const fs=require('node:fs'),path=require('node:path');
const [pid,entry,exe,schema,port]=process.argv.slice(2);
try{
 const base='/proc/'+pid;
 const cwd=fs.readlinkSync(base+'/cwd');
 const args=fs.readFileSync(base+'/cmdline','utf8').split('\0');
 const env=Object.fromEntries(fs.readFileSync(base+'/environ','utf8').split('\0').filter(s=>s.includes('='))
  .map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)]));
 if(fs.realpathSync(base+'/exe')!==fs.realpathSync(exe)||!args[1]||path.resolve(cwd,args[1])!==entry||
    env.MIRLEX_STAGING_SCHEMA!==schema||!env.MIRLEX_STAGING_DATABASE_URL||
    (env.MIRLEX_STAGING_BIND||'127.0.0.1')!=='127.0.0.1'||
    (env.MIRLEX_STAGING_PORT||env.PORT||'3000')!==port||
    args.slice(2).some(arg=>/^--(?:host|port)(?:=|$)/.test(arg)))process.exit(1);
 process.stdout.write(env.MIRLEX_STAGING_DATABASE_URL);
}catch{process.exit(1);}
JS
}
health() {
 local listeners response
 listeners=$(ss -H -ltn "sport = :$port") || return 1
 [[ $(awk '{print $4}' <<<"$listeners") == "127.0.0.1:$port" ]] || return 1
 response=$(curl -fsS --noproxy '*' --max-time 2 "http://127.0.0.1:$port/healthz") || return 1
 [[ $response == '{"status":"ok"}' ]] || return 1
}
verify_start() {
 local sha=$1 attempt
 for attempt in {1..15}; do
  if [[ $(git rev-parse HEAD) == "$sha" ]] && health 2>/dev/null && [[ $(runtime) == "$db_connection" ]]; then return 0; fi
  sleep 1
 done
 return 1
}
permissions() {
 local unreadable
 as_service test -r "$root/$stage/server.mjs" &&
 as_service test -r "$root/rop-2414.json" &&
 as_service test -x "$node" &&
 unreadable=$(as_service find "$root/$stage" "$root/site/rop-cabinet2/core" "$root/site/rop-cabinet2/data" "$root/site/rop-cabinet2/server" \( -type f ! -readable -o -type d ! -executable \) -print -quit) &&
 [[ -z $unreadable ]]
}
dependencies_ok() {
 as_service "$node" -e 'require(process.argv[1])' "$root/$stage/node_modules/pg" >/dev/null 2>&1
}
install_dependencies() (
 umask 022
 [[ -x ${node%/*}/npm ]] || return 1
 "${node%/*}/npm" ci --prefix "$root/$stage" --ignore-scripts --no-audit --no-fund >&2
)
read_running_auth_origin() {
 local pid
 pid=$(systemctl show "$unit" -p MainPID --value)
 [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
 "$node" --input-type=module - "$pid" <<'JS'
import {readFileSync} from 'node:fs';
const key='MIRLEX_CABINET2_AUTH_ORIGIN=';
const value=readFileSync('/proc/'+process.argv[2]+'/environ','utf8').split('\0').find(entry=>entry.startsWith(key));
if(value)process.stdout.write(value.slice(key.length));
JS
}
discover_auth_organization() {
 local email password choices approved
 set +x
 IFS= read -rp 'Почта действующей учётной записи MIRLEX: ' email </dev/tty
 IFS= read -rsp 'Пароль MIRLEX (ввод скрыт): ' password </dev/tty
 printf '\n' >&2
 choices=$(printf '%s\n' "$email" "$password" |
  "$node" "$root/$stage/read-auth-organizations.mjs" "$auth_origin") ||
  die 'MIRLEX не вернул доступные организации. Список допуска не изменён.'
 unset password
 [[ "$choices" != *$'\n'* ]] ||
  die 'Учётная запись возвращает несколько организаций. Кабинету нужна сессия одной организации.'
 printf 'UUID организации из сессии MIRLEX: %s\n' "$choices" >&2
 IFS= read -rp 'Для допуска в кабинет № 2 повторите этот UUID: ' approved </dev/tty
 [[ "$approved" == "$choices" ]] || die 'Допуск организации не подтверждён.'
 auth_organizations=$approved
}
configure_auth_dropin() {
 local name candidate
 if [[ -z "$auth_organizations" ]]; then discover_auth_organization; fi
 # Render and validate with the same provider contract as the new backend.
 auth_backup=$(mktemp -d /var/tmp/mirlex-cabinet2-auth.XXXXXXXX)
 printf '%s\n' "$auth_origin" "$auth_organizations" "$register_url" "$recovery_url" |
  "$node" "$root/$stage/render-auth-dropin.mjs" > "$auth_backup/environment"
 printf '[Service]\nEnvironmentFile=%s\n' "$auth_env" > "$auth_backup/dropin"
 install -d -m 0755 "$(dirname "$auth_dropin")"
 for name in "$auth_env" "$auth_dropin"; do
  if [[ -e "$name" ]]; then cp -a -- "$name" "$auth_backup/${name##*/}"; fi
 done
 auth_changed=true
 for name in environment dropin; do
  candidate=$(mktemp "$(dirname "$auth_dropin")/.mirlex-auth.XXXXXXXX")
  install -m 0600 "$auth_backup/$name" "$candidate"
  if [[ $name == environment ]]; then mv -fT -- "$candidate" "$auth_env"
  else mv -fT -- "$candidate" "$auth_dropin"; fi
 done
 systemctl daemon-reload 9>&-
}
restore_auth_dropin() {
 local name
 if ! $auth_changed; then return 0; fi
 for name in "$auth_env" "$auth_dropin"; do
  if [[ -e "$auth_backup/${name##*/}" ]]; then
   cp -a -- "$auth_backup/${name##*/}" "$name" || return 1
  else
   rm -f -- "$name" || return 1
  fi
 done
 systemctl daemon-reload 9>&-
}
finish() {
 local code=$?
 trap - EXIT INT TERM
 if [[ -n $scratch ]]; then rm -rf -- "$scratch"; fi
 if ((code != 0)) && $restart_required; then
  printf 'Обновление не прошло. Возвращаю %s.\n' "$previous" >&2
  if restore_auth_dropin && switch_version "$previous" &&
     { ! $dependency_install || install_dependencies; } &&
     permissions && dependencies_ok &&
     restart_service && verify_start "$previous"; then
   printf 'Откат выполнен. SHA %s, healthz OK.\n' "$previous" >&2
  else
   printf 'Автоматический откат не подтверждён. Проверьте тестовый сервис, прежний SHA %s.\n' "$previous" >&2
  fi
 fi
 if [[ -n $auth_backup ]]; then printf 'Копия настроек авторизации: %s.\n' "$auth_backup" >&2; fi
 if [[ -n $backup ]]; then printf 'Резервная копия: %s\n' "$backup" >&2; fi
 exit "$code"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
db_connection=$(runtime) || die 'Запущенный сервис не соответствует Node.js, схеме или параметрам локального запуска.'
health || die 'Исходный healthz не прошёл или порт слушает не только 127.0.0.1.'
permissions || die 'У пользователя сервиса нет доступа к файлам приложения.'
# Require the service's local socket and role, without password or caller credentials.
MIRLEX_UPDATE_DB_URL="$db_connection" "$node" - "$database" "$service_user" <<'JS' ||
const [database,role]=process.argv.slice(2);
try {
 // Match node-postgres support for a username with the socket in ?host=.
 const url=new URL(process.env.MIRLEX_UPDATE_DB_URL.replace(/^(postgres(?:ql)?:\/\/[^/?#]*@)\//,'$1localhost/'));
 const socket=url.searchParams.get('host')||decodeURIComponent(url.hostname);
 const user=url.searchParams.get('user')||decodeURIComponent(url.username);
 if(!['postgresql:','postgres:'].includes(url.protocol)||url.password||
    url.pathname!=='/'+database||(user&&user!==role)||
    !socket?.startsWith('/')||[...url.searchParams.keys()].some(key=>!['host','user','port'].includes(key))||
    new Set(url.searchParams.keys()).size!==[...url.searchParams.keys()].length)process.exit(1);
}catch{process.exit(1);}
JS
 die 'Требуется подключение сервиса через локальный сокет PostgreSQL без пароля.'
[[ $(db psql -w -XAt -v ON_ERROR_STOP=1 -c "select current_database() || ':' || current_user || ':' || current_schema() || ':' || array_to_string(current_schemas(false), ',') || ':' || (inet_server_addr() is null)::text") == "$database:$service_user:$schema:$schema:true" ]] ||
 die 'Peer-подключение пользователя сервиса не подтвердило локальную базу и изолированную схему.'
tip=$(git ls-remote --exit-code origin "$branch" | cut -f1)
[[ $tip =~ ^[0-9a-f]{40}$ ]] || die 'Интеграционная ветка PR № 6 недоступна.'
if ! git cat-file -e "$tip^{commit}" 2>/dev/null; then
 scratch=$(mktemp -d)
 git init --quiet --bare "$scratch/repo"
 printf '%s\n' "$(git rev-parse --path-format=absolute --git-path objects)" > "$scratch/repo/objects/info/alternates"
 inspect=(--git-dir="$scratch/repo")
 git "${inspect[@]}" fetch --quiet --no-tags "$origin" "$branch:refs/heads/verified"
fi
[[ $(git "${inspect[@]}" cat-file -t "$target" 2>/dev/null) == commit ]] &&
 git "${inspect[@]}" merge-base --is-ancestor "$target" "$tip" ||
 die 'Указанный SHA не входит в подтверждённую ветку PR № 6.'
git "${inspect[@]}" merge-base --is-ancestor "$previous" "$target" ||
 die 'Указанный SHA не является обновлением текущей версии.'
printf 'SHA %s → %s\n' "$previous" "$target"
git --no-pager "${inspect[@]}" diff --stat "$previous" "$target"

migrations=(
 site/rop-cabinet2/server/report-revisions.sql
 site/rop-cabinet2/server/act-originals.sql
 site/rop-cabinet2/staging/work-schema.sql
 site/rop-cabinet2/server/pp1990-750-accounting.sql
 site/rop-cabinet2/staging/accounting-nomenclature.sql
 site/rop-cabinet2/staging/accounting-nomenclature-details.sql
 site/rop-cabinet2/staging/document-registry.sql
)
approved=(
 c45a6c413a03ea4aa8e1bfae3c783dbcd06782b90a672e49b639dcc1b1dea2a2
 fdf9741c6dbbe07e76626d501d3c993c9d5adf20ced719efed91d4ef7b3d314f
 6903d2f75f6afbe818e6810ec0fbd5a7417dd19d4e273000b23078201de582ab
 e2b3870a7c814183e17adf0ec874ba606ec2c4b2d47a32e33764622f0c9a9f3d
 5bff2f13dafc7bff61dd7dc59a6ae20811fe48e6b427f67de4c47292677699f6
 ba60b96d0ca22d249ef811a0899d03dbd0404d407af33b62d8c9e63f86cafd3b
 gitblob:aea86f708ea31f318dad7b22381452cedd84f4ca
)
verify_migration_digest() {
 local revision=$1 file=$2 expected=$3 actual
 if [[ $expected == gitblob:* ]]; then
  actual=$(git "${inspect[@]}" show "$revision:$file" | git hash-object --stdin) || return 1
  [[ $actual == "${expected#gitblob:}" ]]
 else
  actual=$(git "${inspect[@]}" show "$revision:$file" | sha256sum | cut -d' ' -f1) || return 1
  [[ $actual == "$expected" ]]
 fi
}
changed_migrations=()
for index in "${!migrations[@]}"; do
 file=${migrations[index]}
 if [[ $file == */accounting-nomenclature-details.sql || $file == */document-registry.sql ]] &&
    ! git "${inspect[@]}" cat-file -e "$target:$file" 2>/dev/null; then
  # The earlier app can use the original columns. Keep the extension and its data when rolling back code.
  if git "${inspect[@]}" cat-file -e "$previous:$file" 2>/dev/null; then
   verify_migration_digest "$previous" "$file" "${approved[index]}" || die "Миграция требует проверки совместимости: $file."
  fi
  continue
 fi
 verify_migration_digest "$target" "$file" "${approved[index]}" || die "Миграция требует проверки совместимости: $file."
 if ! git "${inspect[@]}" diff --quiet "$previous" "$target" -- "$file"; then
  if git "${inspect[@]}" cat-file -e "$previous:$file" 2>/dev/null; then
   die "Предыдущая версия миграции требует отдельной проверки отката: $file."
  fi
  changed_migrations+=("$file")
 fi
done
while IFS= read -r file; do
 [[ -z $file ]] && continue
 # The pinned read-only audit is never executed by the updater.
 if [[ $file == site/rop-cabinet2/staging/acceptance/AUDIT-PP2414-GROUP40.sql ]]; then
  if git "${inspect[@]}" cat-file -e "$target:$file" 2>/dev/null; then
   verify_migration_digest "$target" "$file" gitblob:7d2a98afc6f9b85f53c6de75cae5abdc60610d4e || die "Изменённый SQL-аудит требует проверки: $file."
  fi
  continue
 fi
 case " ${migrations[*]} " in *" $file "*) ;; *) die "SQL вне списка проверенных миграций: $file.";; esac
done < <(git "${inspect[@]}" diff --name-only "$previous" "$target" -- 'site/rop-cabinet2/*.sql' 'site/rop-cabinet2/**/*.sql')

if ! git "${inspect[@]}" diff --quiet "$previous" "$target" -- "$stage/package.json" "$stage/package-lock.json" ||
   ! dependencies_ok; then dependency_install=true; fi
printf 'Миграций: %s. Установка зависимостей: %s.\n' "${#changed_migrations[@]}" "$dependency_install"
$dry && { printf 'Предварительная проверка пройдена.\n'; exit 0; }
install_https() {
 bash "$root/$stage/install-https-route.sh" 9>&- ||
  die 'HTTPS не установлен. Проверьте этап HTTPS выше.'
}
if [[ $previous == "$target" ]] && ! $dependency_install && ! $with_https; then
 printf 'Этот SHA уже установлен. Healthz OK.\n'
 exit 0
fi
# Only an operator in a terminal can authorize the displayed release.
[[ -t 0 ]] || die 'Подтверждение обновления доступно только в терминале владельца.'
printf 'Для обновления только тестового кабинета введите показанный SHA целиком: ' >&2
IFS= read -r approval </dev/tty || die 'Подтверждение не получено.'
[[ $approval == "$target" ]] || die 'Обновление не подтверждено.'
if $configure_auth; then
 IFS= read -rp 'Адрес провайдера MIRLEX (Enter — использовать существующий сервис): ' auth_origin </dev/tty
 if [[ -z "$auth_origin" ]]; then auth_origin=$(read_running_auth_origin); fi
 if [[ -z "$auth_origin" ]] && systemctl is-active --quiet mirlex-auth.service; then
  identity_status=$(curl --noproxy '*' -sS -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:10001/auth/session) || identity_status=''
  if [[ "$identity_status" == 401 ]]; then auth_origin=http://127.0.0.1:10001; fi
 fi
 [[ -n "$auth_origin" ]] || die 'У работающего сервиса нет MIRLEX_CABINET2_AUTH_ORIGIN. Нужен утверждённый адрес действующего провайдера.'
 IFS= read -rp 'UUID допущенных организаций через запятую (Enter — получить из учётной записи): ' auth_organizations </dev/tty
 IFS= read -rp 'HTTPS-страница регистрации, Enter если адрес неизвестен: ' register_url </dev/tty
 IFS= read -rp 'HTTPS-страница восстановления, Enter если адрес неизвестен: ' recovery_url </dev/tty
fi
exec 9> "$git_dir/mirlex-cab2-update.lock"
flock -n 9 || die 'Уже идёт обновление.'
[[ -z $(git status --porcelain --untracked-files=all) && $(git rev-parse HEAD) == "$previous" ]] ||
 die 'Checkout изменился во время проверки.'
# Revalidate the exact release after the operator prompt, before any changes.
[[ $(git ls-remote --exit-code origin "$branch" | cut -f1) == "$tip" ]] ||
 die 'Ветка PR № 6 изменилась во время подтверждения. Повторите проверку.'
health && [[ $(runtime) == "$db_connection" ]] && permissions ||
 die 'Состояние сервиса изменилось во время подтверждения.'
if [[ $previous == "$target" ]] && ! $dependency_install && ! $configure_auth; then
 install_https
 printf 'HTTPS проверен. SHA %s, healthz OK.\n' "$target"
 exit 0
fi
if [[ -n $scratch ]]; then
 git fetch --quiet --no-tags "$scratch/repo" refs/heads/verified
fi
if (("${#changed_migrations[@]}" > 0)); then
 backup=$(mktemp -d /var/tmp/mirlex-cabinet2-backup.XXXXXXXX)
 printf '%s\n' "$previous" > "$backup/commit"
 db pg_dump -w --format=custom --schema="$schema" > "$backup/staging.dump"
 pg_restore --list "$backup/staging.dump" > "$backup/staging.toc"
 [[ -s $backup/staging.dump && -s $backup/staging.toc ]] || die 'Резервная копия не прошла проверку.'
fi
restart_required=true
switch_version "$target"
if $dependency_install; then install_dependencies || die 'Установка зависимостей не прошла.'; fi
permissions && dependencies_ok || die 'Проверьте доступ пользователя сервиса к файлам и зависимостям.'
if (("${#changed_migrations[@]}" > 0)); then
 # The approved SQL files use their own BEGIN/COMMIT lines. One transaction
 # covers the complete upgrade when these wrappers are removed.
 {
  for file in "${changed_migrations[@]}"; do sed -E '/^[[:space:]]*(BEGIN|COMMIT);[[:space:]]*$/Id' "$file"; done
 } | db psql -w -v ON_ERROR_STOP=1 --single-transaction --file=- >/dev/null
fi
if $configure_auth; then configure_auth_dropin; fi
restart_service
verify_start "$target" || die 'Новая версия не прошла проверку healthz, Node.js или SHA.'
if $with_https; then install_https; fi
restart_required=false
printf 'Обновлено: %s. Healthz OK.\n' "$target"
