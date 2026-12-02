# Обновление тестового стенда AdminVPS

Целевой контур — `/opt/mirlex-cabinet2-staging`, сервис `mirlex-cabinet2-staging`, локальный порт 3000, БД `mirlex_cabinet2_test`, схема `cabinet2_staging`. Инструкция рассчитана на существующий checkout и unit. Порядок запуска проверить локально через `systemctl show mirlex-cabinet2-staging -p WorkingDirectory -p FragmentPath -p EnvironmentFiles`.

## Резервная копия и проверка схемы

В командах `PGSERVICE=cabinet2-admin` — локальное имя уже настроенного подключения оператора PostgreSQL. При необходимости подставить своё имя сервиса. Оно должно подключаться к указанной тестовой БД. Настройки подключения и резервную копию хранить в закрытом каталоге.

```bash
cd /opt/mirlex-cabinet2-staging
git status --short
git rev-parse HEAD
git fetch origin codex/cabinet2-browser-integration

export PGSERVICE=cabinet2-admin
psql -X -v ON_ERROR_STOP=1 -c 'SELECT current_database(), current_user'
psql -X -v ON_ERROR_STOP=1 -c "
SELECT schemaname, tablename FROM pg_tables
WHERE schemaname IN ('cabinet2_staging','public') AND tablename LIKE 'mirlex2%';"
```

Если таблицы кабинета находятся в `public`, сначала согласовать перенос данных. Переключение поиска схемы в таком случае покажет пустой контур. Если используются обе схемы, определить единственный источник данных до обновления.

После проверки БД и каталога окружения:

```bash
umask 077
backup_dir=$(mktemp -d /var/tmp/mirlex-cabinet2-backup.XXXXXXXX)
git rev-parse HEAD > "$backup_dir/commit"
sudo systemctl stop mirlex-cabinet2-staging
pg_dump --format=custom --schema=cabinet2_staging --file="$backup_dir/staging.dump"
pg_restore --list "$backup_dir/staging.dump" > "$backup_dir/staging.toc"
test -s "$backup_dir/staging.dump" && test -s "$backup_dir/staging.toc"
```

Продолжать только после успешной проверки копии. При ошибке до миграции запустить прежний сервис.

## Применение сборки

1. В checkout выбрать точный проверенный коммит PR № 6 командой `git switch --detach "$CABINET2_COMMIT"`. Если существующий unit запускает контейнер, собрать этот коммит штатным Dockerfile и обновить только образ этого сервиса.
2. В защищённом окружении сервиса задать `MIRLEX_STAGING_SCHEMA=cabinet2_staging`, оставив существующее подключение `MIRLEX_STAGING_DATABASE_URL` и локальный порт 3000. Для запуска Node.js непосредственно на хосте сохранить привязку к `127.0.0.1` и выполнить `npm ci --ignore-scripts --no-audit --no-fund --prefix site/rop-cabinet2/staging`.
3. Применить имеющиеся SQL-миграции в указанном порядке под ролью миграции. Схема должна существовать. Роль приложения должна иметь доступ к таблицам и право выполнить идемпотентные DDL-проверки при запуске. Каждый SQL-файл проверяет имя БД.

```bash
export PGOPTIONS='-c search_path=cabinet2_staging'
psql -X -v ON_ERROR_STOP=1 -c 'SELECT current_schema()'
psql -X -v ON_ERROR_STOP=1 -f site/rop-cabinet2/server/report-revisions.sql
psql -X -v ON_ERROR_STOP=1 -f site/rop-cabinet2/server/act-originals.sql
psql -X -v ON_ERROR_STOP=1 -f site/rop-cabinet2/staging/work-schema.sql
psql -X -v ON_ERROR_STOP=1 -f site/rop-cabinet2/server/pp1990-750-accounting.sql
sudo systemctl start mirlex-cabinet2-staging
curl --fail --silent --show-error http://127.0.0.1:3000/healthz
```

Ожидаемый ответ — `{"status":"ok"}`. Проверить данные до обновления, затем выполнить ручной сценарий приёмки. Не менять proxy, Tilda и производственные сервисы.

## Откат

Остановить только тестовый сервис, вернуть коммит из `"$backup_dir/commit"` либо прежний образ и прежнее окружение, затем запустить и проверить локальный маршрут. SQL добавляет таблицы и поля. При исправном хранилище откат кода выполняется без удаления таблиц. Если потребуется восстановление данных, сначала сохранить состояние после сбоя, проверить архив в отдельной БД и согласовать момент восстановления тестовой схемы. Содержимое исходной схемы не перезаписывать без этой проверки.
