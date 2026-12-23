# Changelog

Формат — Keep a Changelog, версионирование — SemVer.

## [0.1.1] — 2026-12-23

### Изменено

- Публикация панели: свой публичный порт HTTP+ADMIN_TOKEN (решение
  пользователя), 80/443 StockKeeper не затрагиваются.

## [0.1.0] — 2026-12-23

### Добавлено

- Монорепо pnpm; сервер `@stockexchange/server` (Fastify 5 + TypeScript +
  встроенный node:sqlite, без нативных зависимостей).
- Коллекторы: OKX ZEC-USDT (бэкфилл 400 дней / 1H 30 дней, опрос 1m),
  BestChange (3 страницы вывода, вежливый интервал, бэк-офф на 429),
  Altcoin Season Index (вся история, опрос 6 ч).
- REST API: `/api/health`, `/api/status`, `/api/candles`, `/api/withdraw/latest`,
  `/api/season`, `/api/effective` (сквозной курс ZEC → RUB по маршрутам).
- 11 тестов на живых фикстурах; live-прогон всех коллекторов.
- `deploy/docker/` (Dockerfile, compose) по образцу StockKeeper.

## [0.0.1] — 2026-12-23

### Добавлено

- Концепция проекта, архитектура, план CI, roadmap.
- Проверенные живыми запросами источники данных: OKX ZEC-USDT, скрапинг
  BestChange, Altcoin Season Index (blockchaincenter), фолбэк CoinGecko.
- Публичный репозиторий github.com/fast-iq/StockExchange.
