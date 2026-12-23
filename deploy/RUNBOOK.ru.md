# RUNBOOK — StockExchange на VPS

Один контейнер `stockexchange-server` (Fastify API + собранный веб).
Данные — SQLite в volume `stockexchange_data`. Панель — на своём публичном
порту (HTTP + токен), 80/443 других проектов не занимаем.

## Установка (чистая VPS, Debian/Ubuntu)

```sh
git clone https://github.com/fast-iq/StockExchange.git /opt/stockexchange
cd /opt/stockexchange
sudo bash deploy/server-setup.sh
```

Скрипт идемпотентен, вопросы по-русски. Шаги:

1. Пакеты (git/curl/ufw; Docker с compose поставит по запросу).
2. `/etc/stockexchange/stockexchange.env` (права 600): сгенерирует
   `ADMIN_TOKEN`, спросит `HOST_PORT` (по умолчанию 8082, проверит,
   что порт свободен). **Токен печатается один раз — сохраните.**
3. ufw: добавит SSH и панель (снимать старые правила не будет).
4. Проверит анонимную доступность образа `ghcr.io/fast-iq/stockexchange`.
5. `compose pull && up -d`, ждёт healthcheck и `/api/health → 200`.

Панель: `http://<IP>:8082` → «Настройки» → вставить токен из env.

## Обновление

```sh
cd /opt/stockexchange && sudo bash deploy/server-update.sh
```

git pull → apt upgrade → compose pull/up → healthcheck → очистка
(старые образы, apt-кэш, журнал). Данные не трогаются.

## Диагностика

```sh
cd /opt/stockexchange && sudo bash deploy/status.sh
```

Покажет: состояние контейнера, здоровье API, эффективный ZEC → RUB,
статусы коллекторов (с последними ошибками), размеры таблиц БД,
свежие ERROR из логов за 30 минут.

## Типовые проблемы

- **«Вывод» пустой** — BestChange ограничивает частые запросы (429).
  Это самопроходится: коллектор повторяет каждые ~10 минут. Проверка:
  `status.sh` → коллекторы `bestchange:*`.
- **Порт занят** — поменяйте `HOST_PORT` в env и
  `docker compose ... up -d` (env читается при каждом вызове).
- **401 в панели** — токен в «Настройках» ≠ `ADMIN_TOKEN` в env.
- **Образ 404/401 на шаге 4 setup** — пакет GHCR ещё не опубликован
  (ждём зелёный «Publish image» на main) или стал приватным.

## Вручную (без скриптов)

env-файл руками + те же `docker compose --env-file ... pull/up -d`,
см. `deploy/README.ru.md`.

## Удаление

```sh
docker compose --env-file /etc/stockexchange/stockexchange.env \
  -f /opt/stockexchange/deploy/docker/compose.yaml down
```

Volume с историей котировок остаётся; снести осознанно:
`docker volume rm stockexchange_data`.
