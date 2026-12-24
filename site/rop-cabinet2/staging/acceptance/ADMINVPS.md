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

## Закрытая автоматизированная приёмка

Инструмент запускается отдельным процессом на loopback и не публикуется через nginx или Tilda. Он берёт текущий SHA checkout, запускает копию именно этого SHA с новой PostgreSQL через существующий `run-local.sh`, затем удаляет контейнер базы. Операции, исходные файлы и отчёты создаются только в этой копии. Приёмка использует Docker, Node.js/npm, tar, Chromium и Playwright. Используйте существующую административную сессию с доступом к checkout и Docker. Установите Playwright в отдельный каталог, если он ещё не установлен.

Пример первого запуска на AdminVPS из административной сессии. Пароль страницы хранить в закрытом файле, передавать владельцу только по защищённому каналу.

```bash
cd /opt/mirlex-cabinet2-staging
umask 077
mkdir -p "$HOME/.mirlex-acceptance"
test -s "$HOME/.mirlex-acceptance/password" || openssl rand -hex 32 > "$HOME/.mirlex-acceptance/password"
export PATH="/opt/mirlex-node/bin:$PATH"
npm install --prefix "$HOME/.mirlex-acceptance" --ignore-scripts --no-audit --no-fund playwright@1.58.2
MIRLEX_ACCEPTANCE_PASSWORD_FILE="$HOME/.mirlex-acceptance/password" \
MIRLEX_PLAYWRIGHT_PACKAGE="$HOME/.mirlex-acceptance/node_modules/playwright/index.mjs" \
MIRLEX_CHROMIUM_BINARY=/usr/bin/chromium \
node site/rop-cabinet2/staging/acceptance/run-installed.mjs
```

Используйте существующий SSH-доступ с переадресацией `ssh -L 3310:127.0.0.1:3310 <уже-настроенный-AdminVPS>`. Откройте `http://localhost:3310`, войдите как `acceptance` с паролем из файла и нажмите «Запустить проверку». Страница показывает результат по блокам и скриншоты. Повторный запуск доступен после завершения. Хранится последний отчёт до перезапуска инструмента.

DaData проверяется реальным запросом к запущенному backend без изменения данных. Для проверки MIRLEX Auth можно задать `MIRLEX_ACCEPTANCE_AUTH_FILE` с путём к закрытому JSON-файлу с полями `origin`, `organizationId`, `email`, `password`. Указывайте только заранее выделенную испытательную организацию и её испытательную учётную запись. Внешний вход проверяет принадлежность к этой организации без чтения учёта. Недоступные внешние проверки отмечаются `BLOCKED`.

### Обновление с миграцией номенклатуры

Перед первым развёртыванием сборки с `accounting-nomenclature.sql` переустановите обновлятор из того же проверенного SHA по инструкции выше. Его список разрешённых миграций включает создание `mirlex2_nomenclature`. Предварительная проверка при обновлении с базового коммита `5275fd3` должна показать одну миграцию. Архив включает существующие операции и номенклатуру, если она уже присутствует. Откат приложения сохраняет добавочную таблицу и данные. Восстановление самой базы испытано на отдельной копии PostgreSQL.

Добавочная миграция `accounting-nomenclature-details.sql` изменяет только справочник Номенклатуры. Перед её применением штатный обновлятор делает резервную копию схемы. Незавершённая SQL-транзакция откатывается целиком. При возврате приложения к SHA до расширения колонки остаются в БД, включая сведения, уже заполненные новой версией. Прежняя версия читает прежние колонки и может показывать архивные позиции среди активных, поскольку не знает статуса архива. Восстановление полной копии схемы возвращает её состояние на момент копирования и требует отдельного решения при наличии более поздних записей. Удаление добавочных колонок для отката приложения не требуется.
