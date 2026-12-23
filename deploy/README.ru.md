# Деплой на VPS (Docker)

Паттерн повторяет StockKeeper: образы GHCR + env-файл на хосте, секреты
никогда не в репозитории.

## Быстрый старт на сервере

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

## Публикация наружу — открытое решение

На этой VPS порт 80/443 уже занят Caddy проекта StockKeeper, а `:51821` —
awg-easy. Варианты (выбрать при сборке v0.2):

1. **Только через VPN awg** (приватно, без TLS): `BIND_ADDR=10.42.42.42` —
   панель доступна из твоей AmneziaWG-сети, телефон с VPN видит API.
2. **Поддомен + DNS-01 сертификат**: свой Caddy-фронт на нестандартных
   портах, ACME через DNS-провайдер (нужен API-токен DNS).
3. **Общий реверс-прокси**: вывести контейнер во внутреннюю сеть и добавить
   один route в существующий фронт (связывает проекты).

GHCR-образ `ghcr.io/fast-iq/stockexchange-server` начнём публиковать воркфлоу
на main вместе с фронтом (v0.2). До этого — сборка `--build` на хосте.
