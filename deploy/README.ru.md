# Деплой на VPS (Docker)

Паттерн повторяет StockKeeper: образы GHCR + env-файл на хосте, секреты
никогда не в репозитории.

## Быстрый старт на сервере

Рекомендуемый путь — скрипты (идемпотентны, вопросы по-русски):

```sh
git clone https://github.com/fast-iq/StockExchange.git /opt/stockexchange
cd /opt/stockexchange
sudo bash deploy/server-setup.sh      # первый запуск (создаст env-файл)
sudo bash deploy/server-update.sh     # обновление (pull + apt + cleanup)
sudo bash deploy/status.sh            # диагностика одной командой
```

Подробный распорядок и типовые проблемы — `deploy/RUNBOOK.ru.md`.

Ручная альтернатива:

```sh
sudo install -d -m 700 /etc/stockexchange
sudo tee /etc/stockexchange/stockexchange.env >/dev/null <<'EOF'
ADMIN_TOKEN=сгенерируй-сам
EOF
sudo chmod 600 /etc/stockexchange/stockexchange.env

docker compose --env-file /etc/stockexchange/stockexchange.env \
  -f deploy/docker/compose.yaml up -d --build
```

`ADMIN_TOKEN` — токен доступа к API (заголовок `x-auth-token`), сгенерировать:
`openssl rand -hex 24`.

Сервер слушает `127.0.0.1:8081` (переменные `BIND_ADDR`, `HOST_PORT`).
Проверка: `curl -s localhost:8081/api/health`.

## Публикация наружу — решение пользователя: свой порт

Панель и API публикуются на отдельном TCP-порту этой VPS (по образцу панели
awg-easy `:51821`), HTTP + токен `ADMIN_TOKEN` в заголовке `x-auth-token`.
80/443 Caddy StockKeeper не трогаем.

В `docker compose` задать:

```
BIND_ADDR=0.0.0.0
HOST_PORT=8082   # или любой свободный
```

Доступ: `http://<vps>:8082`. Для APK/браузера телефон в той же сети awg тоже
видит этот адрес. Если позже захочется TLS — Caddy-фронт с сертификатом
через DNS-01 на этот же порт, это отдельная задача (v1.x).

GHCR-образ `ghcr.io/fast-iq/stockexchange` публикуется воркфлоу
`docker.yml` на push в main (`latest` + `sha-…`) и на теги `v*`. На хосте:
`IMAGE_TAG=latest docker compose ... pull && docker compose ... up -d`.
