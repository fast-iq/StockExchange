# Changelog

Формат — Keep a Changelog, версионирование — SemVer.

## [0.3.0] — 2026-12-23

### Добавлено

- Графики: три отдельных — свечи ZEC-USDT (OKX), USDT → RUB (лучшие
  курсы BestChange: карта / СБП / лучший), сквозной ZEC → RUB со
  сравнением маршрутов «через USDT» против «напрямую». Периоды
  день/неделя/месяц/год для всех трёх.
- Наведение на любой график показывает значения (дата, OHLC и объём
  для свечей; значения каждой линии для графиков курсов).
- Настройки: токен Telegram-бота и chat_id редактируются из панели
  (хранятся в БД сервера, env — запасной вариант), кнопка «Проверить»
  шлёт тестовое сообщение. `GET/POST /api/settings`,
  `POST /api/settings/telegram-test`.
- Новый API: `GET /api/rates/history?days=N` (история курсов с
  прореживанием до 2000 точек).
- `ADMIN_TOKEN_FILE` — токен можно задать mounted-файлом, не только env.

### Исправлено

- Версия в шапке больше не «?» (эндпоинт `/api/meta` сделан публичным
  + build-time запасное значение).

## [0.2.1] — 2026-12-23

### Добавлено

- Деплой-скрипты по образцу StockKeeper: `deploy/server-setup.sh`
  (пакеты, env-файл, ufw, проверка образа GHCR, запуск с healthcheck),
  `deploy/server-update.sh` (repo+apt+контейнер+очистка),
  `deploy/status.sh` (диагностика: панель, коллекторы, БД, ошибки).
- `deploy/RUNBOOK.ru.md` — распорядок эксплуатации и типовые проблемы.

## [0.2.0] — 2026-12-23

### Добавлено

- Веб-интерфейс (Vite 8 + React 19 + Tailwind 4): дашборд выгодного
  ZEC → RUB, свечные графики ZEC-USDT (день/неделя/месяц/год, объёмы),
  рынок вывода BestChange (3 вкладки, лучшие выделены), сезонность
  (area-график, пороги 25/75), настройки (токен + диагностика).
- Сервер раздаёт собранный фронт (SPA-fallback); единый Docker-образ.
- CI: ci.yml (typecheck/test/build/audit) и docker.yml (GHCR `latest`,
  `sha-*`, теги `v*`), dependabot.
- Коллектор OKX теперь бэкфиллит и опрашивает 5m и 4H.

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
