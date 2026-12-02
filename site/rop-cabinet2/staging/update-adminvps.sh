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
if [[ ${1:-} == --check ]]; then dry=true; shift; fi
[[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]] ||
 die 'Использование: mirlex-cab2-update [--check] <полный SHA PR № 6>'
target=$1
[[ $EUID != 0 ]] || die 'Запустите от владельца checkout без sudo. Скрипт запросит sudo для операций с сервисом.'
export PATH="${node%/*}:/usr/bin:/bin"
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGDATABASE PGOPTIONS
umask 077
cd "$root"
[[ $(git rev-parse --show-toplevel) == "$root" ]] || die 'Неверный каталог checkout.'
origin=$(git config --get remote.origin.url)
case "$origin" in
 https://github.com/artem1285/mirlex-data|https://github.com/artem1285/mirlex-data.git|git@github.com:artem1285/mirlex-data.git|ssh://git@github.com/artem1285/mirlex-data.git) ;;
 *) die 'origin не указывает на artem1285/mirlex-data.' ;;
esac
for cmd in psql pg_dump pg_restore curl ss systemctl sudo flock; do
 command -v "$cmd" >/dev/null || die "Отсутствует $cmd."
done
[[ -x $node ]] || die 'Отсутствует Node.js стенда.'
if ! $dry; then
 exec 9> "$root/.git/mirlex-cab2-update.lock"
 flock -n 9 || die 'Уже идёт обновление.'
fi
[[ -z $(git status --porcelain --untracked-files=all) ]] || die 'В checkout есть локальные изменения.'
previous=$(git rev-parse HEAD)
unit_dir=$(systemctl show "$unit" -p WorkingDirectory --value)
[[ $(systemctl show "$unit" -p User --value) == "$service_user" &&
   ( $unit_dir == "$root" || $unit_dir == "$root/$stage" ) ]] ||
 die 'Пользователь или рабочий каталог тестового сервиса не совпадает с ожидаемым.'

scratch=
backup=
restart_required=false
dependency_install=false
inspect=()
as_service() { sudo -u "$service_user" -- "$@"; }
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
  if [[ $(git rev-parse HEAD) == "$sha" ]] && health 2>/dev/null && runtime >/dev/null; then return 0; fi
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
install_dependencies() {
 [[ -x ${node%/*}/npm ]] || return 1
 "${node%/*}/npm" ci --prefix "$root/$stage" --ignore-scripts --no-audit --no-fund >&2
}
finish() {
 local code=$?
 trap - EXIT INT TERM
 if [[ -n $scratch ]]; then rm -rf -- "$scratch"; fi
 if ((code != 0)) && $restart_required; then
  printf 'Обновление не прошло. Возвращаю %s.\n' "$previous" >&2
  if sudo systemctl stop "$unit" 9>&- &&
     git -c core.hooksPath=/dev/null switch --quiet --detach "$previous" &&
     { ! $dependency_install || install_dependencies; } &&
     permissions && dependencies_ok &&
     sudo systemctl start "$unit" 9>&- && verify_start "$previous"; then
   printf 'Откат выполнен. SHA %s, healthz OK.\n' "$previous" >&2
  else
   printf 'Автоматический откат не подтверждён. Проверьте тестовый сервис, прежний SHA %s.\n' "$previous" >&2
  fi
 fi
 if [[ -n $backup ]]; then printf 'Резервная копия: %s\n' "$backup" >&2; fi
 exit "$code"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
PGDATABASE=$(runtime) || die 'Запущенный сервис не соответствует Node.js, схеме или параметрам локального запуска.'
export PGDATABASE PGOPTIONS="-c search_path=$schema"
health || die 'Исходный healthz не прошёл или порт слушает не только 127.0.0.1.'
permissions || die 'У пользователя сервиса нет доступа к файлам приложения.'
[[ $(psql -XAt -v ON_ERROR_STOP=1 -c "select current_database() || ':' || current_schema()") == "$database:$schema" ]] ||
 die 'Подключение сервиса ведёт в другую базу или схему.'
[[ $(psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from pg_tables where schemaname='public' and tablename like 'mirlex2_%'") == 0 ]] ||
 die 'В public обнаружены таблицы кабинета. Сначала определите источник данных.'
tip=$(git ls-remote --exit-code origin "$branch" | cut -f1)
[[ $tip =~ ^[0-9a-f]{40}$ ]] || die 'Интеграционная ветка PR № 6 недоступна.'
if ! git cat-file -e "$tip^{commit}" 2>/dev/null; then
 if $dry; then
  scratch=$(mktemp -d)
  git init --quiet --bare "$scratch/repo"
  printf '%s\n' "$(git rev-parse --absolute-git-dir)/objects" > "$scratch/repo/objects/info/alternates"
  inspect=(--git-dir="$scratch/repo")
  git "${inspect[@]}" fetch --quiet --no-tags "$origin" "$branch"
 else
  git fetch --quiet --no-tags origin "$branch"
 fi
fi
[[ $(git "${inspect[@]}" cat-file -t "$target" 2>/dev/null) == commit ]] &&
 git "${inspect[@]}" merge-base --is-ancestor "$target" "$tip" ||
 die 'Указанный SHA не входит в подтверждённую ветку PR № 6.'
git "${inspect[@]}" merge-base --is-ancestor "$previous" "$target" ||
 die 'Указанный SHA не является обновлением текущей версии.'
printf 'SHA %s → %s\n' "$previous" "$target"
git "${inspect[@]}" diff --stat "$previous" "$target"

migrations=(
 site/rop-cabinet2/server/report-revisions.sql
 site/rop-cabinet2/server/act-originals.sql
 site/rop-cabinet2/staging/work-schema.sql
 site/rop-cabinet2/server/pp1990-750-accounting.sql
)
approved=(
 c45a6c413a03ea4aa8e1bfae3c783dbcd06782b90a672e49b639dcc1b1dea2a2
 fdf9741c6dbbe07e76626d501d3c993c9d5adf20ced719efed91d4ef7b3d314f
 6903d2f75f6afbe818e6810ec0fbd5a7417dd19d4e273000b23078201de582ab
 e2b3870a7c814183e17adf0ec874ba606ec2c4b2d47a32e33764622f0c9a9f3d
)
changed_migrations=()
for index in "${!migrations[@]}"; do
 file=${migrations[index]}
 digest=$(git "${inspect[@]}" show "$target:$file" | sha256sum | cut -d' ' -f1)
 [[ $digest == "${approved[index]}" ]] || die "Миграция требует проверки совместимости: $file."
 if ! git "${inspect[@]}" diff --quiet "$previous" "$target" -- "$file"; then
  if git "${inspect[@]}" cat-file -e "$previous:$file" 2>/dev/null; then
   die "Предыдущая версия миграции требует отдельной проверки отката: $file."
  fi
  changed_migrations+=("$file")
 fi
done
while IFS= read -r file; do
 [[ -z $file ]] && continue
 case " ${migrations[*]} " in *" $file "*) ;; *) die "SQL вне списка проверенных миграций: $file.";; esac
done < <(git "${inspect[@]}" diff --name-only "$previous" "$target" -- 'site/rop-cabinet2/*.sql' 'site/rop-cabinet2/**/*.sql')

if ! git "${inspect[@]}" diff --quiet "$previous" "$target" -- "$stage/package.json" "$stage/package-lock.json" ||
   ! dependencies_ok; then dependency_install=true; fi
printf 'Миграций: %s. Установка зависимостей: %s.\n' "${#changed_migrations[@]}" "$dependency_install"
$dry && { printf 'Предварительная проверка пройдена.\n'; exit 0; }
{ [[ $previous != "$target" ]] || $dependency_install; } || { printf 'Этот SHA уже установлен. Healthz OK.\n'; exit 0; }
[[ -z $(git status --porcelain --untracked-files=all) && $(git rev-parse HEAD) == "$previous" ]] ||
 die 'Checkout изменился во время проверки.'
restart_required=true
sudo systemctl stop "$unit" 9>&-
if (("${#changed_migrations[@]}" > 0)); then
 backup=$(mktemp -d /var/tmp/mirlex-cabinet2-backup.XXXXXXXX)
 printf '%s\n' "$previous" > "$backup/commit"
 pg_dump --format=custom --schema="$schema" --file="$backup/staging.dump"
 pg_restore --list "$backup/staging.dump" > "$backup/staging.toc"
 [[ -s $backup/staging.dump && -s $backup/staging.toc ]] || die 'Резервная копия не прошла проверку.'
fi
git -c core.hooksPath=/dev/null switch --quiet --detach "$target"
if $dependency_install; then install_dependencies || die 'Установка зависимостей не прошла.'; fi
permissions && dependencies_ok || die 'Проверьте доступ пользователя сервиса к файлам и зависимостям.'
if (("${#changed_migrations[@]}" > 0)); then
 # The approved SQL files use their own BEGIN/COMMIT lines. One transaction
 # covers the complete upgrade when these wrappers are removed.
 {
  for file in "${changed_migrations[@]}"; do sed -E '/^[[:space:]]*(BEGIN|COMMIT);[[:space:]]*$/Id' "$file"; done
 } | psql -X -v ON_ERROR_STOP=1 --single-transaction --file=- >/dev/null
fi
sudo systemctl start "$unit" 9>&-
verify_start "$target" || die 'Новая версия не прошла проверку healthz, Node.js или SHA.'
restart_required=false
printf 'Обновлено: %s. Healthz OK.\n' "$target"
