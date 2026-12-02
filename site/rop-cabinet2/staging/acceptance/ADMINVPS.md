# Обновление тестового кабинета AdminVPS

## Установка один раз

Установить только после согласования владельцем MIRLEX, в уже доступном административном терминале AdminVPS. Checkout принадлежит root. Нужны Git-доступ к PR № 6, Node.js стенда, клиенты PostgreSQL и существующий временный сервис systemd.

Перед установкой подставьте полный согласованный SHA версии инструмента в `CABINET2_UPDATER_SHA`:

```bash
cd /opt/mirlex-cabinet2-staging
installer=$(mktemp)
git fetch origin refs/heads/codex/cabinet2-browser-integration &&
  git merge-base --is-ancestor "$CABINET2_UPDATER_SHA" FETCH_HEAD &&
  git show "$CABINET2_UPDATER_SHA:site/rop-cabinet2/staging/update-adminvps.sh" > "$installer" &&
  sudo install -m 0755 "$installer" /usr/local/bin/mirlex-cab2-update
rm -f -- "$installer"
```

Рабочий сервис использует `/opt/mirlex-node/bin/node`, каталог checkout или `site/rop-cabinet2/staging` и пользователя `mirlex_cab2_stage`. Проверяются рабочий процесс, привязка `127.0.0.1:3000` и `healthz`. Для PostgreSQL используется локальный сокет из настроек процесса и peer-аутентификация от имени пользователя сервиса. Ожидаются БД `mirlex_cabinet2_test` и явная схема `MIRLEX_STAGING_SCHEMA=cabinet2_staging`. Конфигурация systemd, proxy и firewall остаётся прежней.

## Каждое обновление

1. Разработчик запускает целевой автоматический тест и передаёт владельцу полный SHA из PR № 6 вместе с результатом испытания.
2. Владелец выполняет одну команду в административном терминале AdminVPS:

   ```bash
   sudo /usr/local/bin/mirlex-cab2-update <полный-верифицированный-SHA>
   ```

3. Сценарий показывает текущий и целевой SHA, состав изменений, необходимость миграций и установки зависимостей. Владелец подтверждает обновление, вводя показанный SHA целиком. Подтверждение читается с терминала. Для отмены достаточно нажать Enter.
4. После сообщения `Обновлено: … Healthz OK.` владелец обновляет страницу по существующему закрытому адресу. При ошибке сценарий сообщает результат отката.

Режим `--check <SHA>` отдельно доступен для предварительной проверки. В обоих режимах до подтверждения отсутствуют записи в checkout и БД. Для отсутствующего локально коммита используется временный Git-каталог. После подтверждения сценарий берёт блокировку, сверяет head ветки PR № 6, чистоту checkout и состояние сервиса. Результат целевого теста проверяет владелец перед подтверждением. Сценарий проверяет принадлежность SHA ветке и возможность обновления от установленного коммита.

## Изоляция и откат

GitHub хранит код и результаты испытаний. У GitHub Actions нет серверных ключей, runner на AdminVPS и доступа к терминалу. Обновление запускает владелец через свой существующий доступ. Новый сетевой вход для обновления не требуется.

Копия `cabinet2_staging` создаётся с закрытыми правами в `/var/tmp/mirlex-cabinet2-backup.*` до изменения схемы. Разрешены только добавочные SQL-миграции с проверенными контрольными суммами. Объекты `public` не входят в копию и не изменяются. Новая версия и откат используют `systemctl restart` для имеющегося временного сервиса. При сбое сценарий возвращает прежний SHA, при необходимости его зависимости, и повторяет проверку `healthz`. Копия сохраняется. Откат не перезаписывает данные.

Изолированное испытание использует реальный Git, Node.js, npm, HTTP и PostgreSQL с peer-аутентификацией. Вызовы systemd проверяются через тестовую модель временного сервиса.

## Подключение DaData к тестовому сервису

Выполнить владельцу на AdminVPS после согласования конфигурации. Команда читает ключ без эха, хранит его в root-only файле и передаёт только backend тестового сервиса через `EnvironmentFile`. Скопируйте блок целиком, затем введите ключ в приглашении терминала.

```bash
sudo bash <<'BASH'
set +x
set -euo pipefail
umask 077
unit=mirlex-cabinet2-staging.service
envdir=/etc/mirlex-cabinet2-staging
dropin=/etc/systemd/system/"$unit".d
systemctl is-active --quiet "$unit"
printf 'DaData API key: ' >/dev/tty
IFS= read -rs key </dev/tty
printf '\n' >/dev/tty
[[ $key =~ ^[[:alnum:]]+$ ]] || { printf 'Неверный формат ключа.\n' >&2; exit 1; }
install -d -m 0700 "$envdir"
temp=$(mktemp "$envdir/.dadata.XXXXXXXX")
trap 'rm -f -- "$temp"' EXIT
printf 'DADATA_API_KEY=%s\n' "$key" >"$temp"
unset key
mv -fT -- "$temp" "$envdir/dadata.env"
install -d -m 0755 "$dropin"
printf '[Service]\nEnvironmentFile=%s/dadata.env\n' "$envdir" >"$dropin/60-dadata.conf"
systemctl daemon-reload
systemctl restart "$unit"
curl --noproxy '*' -fsS --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:3000/healthz
BASH
```

После запуска выполните поиск по ИНН в тестовом кабинете. При сбое фильтр `sudo journalctl -u mirlex-cabinet2-staging.service -n 100 --grep='DaData:'` покажет код причины без ключа, ИНН и ответа провайдера. `KEY_MISSING` означает отсутствие ключа в окружении, `KEY_REJECTED` — отказ DaData в доступе, `PROVIDER_LIMIT` — ограничение провайдера, `PROVIDER_TIMEOUT` и `PROVIDER_REQUEST_FAILED` — сбой связи. Для отката подключения удалите только `60-dadata.conf` и `dadata.env`, перечитайте конфигурацию и перезапустите тот же сервис.
