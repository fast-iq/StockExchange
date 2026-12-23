# Архитектура StockExchange

## Выбор стека

| Слой | Кандидаты | Решение |
|---|---|---|
| Сервер | Node 22 + TypeScript + Fastify ✅ / Python FastAPI / Go | ✅ Экосистема знакомая из StockKeeper (pnpm/TS), нативный fetch, один язык на всё |
| Хранилище | SQLite (better-sqlite3) ✅ / Timescale / Postgres | ✅ Один файл, достаточно для временных рядов <10 млн строк, простой деплой |
| Планировщик | node-cron ✅ / BullMQ | ✅ Нет очередей, только периодические опросы |
| Telegram | grammY ✅ / telegraf / raw Bot API | ✅ Типизирован, активен, командный интерфейс из коробки |
| Веб | Vite + React + TypeScript + Tailwind ✅ / Next.js / Vue | ✅ Статическая сборка, сервер отдаёт как статику; SSR не нужен |
| Графики | TradingView lightweight-charts ✅ / Recharts / ECharts | ✅ Биржевой вид, свечные графики, крошечный бандл |
| Мобильный | Capacitor 7 ✅ / React Native / нативный Kotlin | ✅ Переиспользует веб полностью, APK собирается gradle в Actions |
| APK-дистрибуция | GitHub Release + QR на сайте ✅ / Firebase App Distribution | ✅ Репозиторий публичный, QR ведёт на latest release |

## Дерево компонентов (монорепо pnpm)

```
apps/
  server/     Fastify: REST API + раздача статики web
    collectors/   okx.ts, bestchange.ts, season.ts
    analytics/    effective-rate.ts (ZEC→RUB маршруты, спреды)
    alerting/     telegram.ts, rules.ts (пороги, пик, дедуп)
    store/        sqlite.ts + миграции (tables: candles, bc_rates, season, alerts_log, settings)
  web/        Vite React: дашборд, /charts, /withdraw, /season, /settings, /app (QR APK)
  android/    Capacitor-обёртка web (cap sync), gradle-проект
.github/workflows/
  ci.yml          typecheck + build + npm audit
  apk.yml         тег v*: web build → cap sync → assembleRelease → GitHub Release
```

## Потоки данных и форматы

- OKX: `GET /api/v5/market/candles?instId=ZEC-USDT&bar={1m|1H|1D}` — полные
  свечи раз в 60 с (1m) и раз в 10 мин (1H/1D); сырьё — массив
  `[ts, o, h, l, c, vol, ...]`, складываем в `candles(symbol, tf, ts, o,h,l,c,v)`
  с первичным ключом `(symbol, tf, ts)`.
- BestChange: раз в 10 мин парсим `zcash-to-visa-mastercard-rub.html`,
  `usdt-to-visa-mastercard-rub.html`, `usdt-to-sbp-rub.html`; в `bc_rates`
  пишем строки (page, changer, ts): best/best rate, reserve, min/max лимиты.
- Сезон: раз в 6 ч `api.blockchaincenter.net/api/coin/altcoinseason/`;
  полная история в `season(day, score)`.
- API отдаёт JSON: `/api/candles?tf=1H&from=...`, `/api/withdraw/latest`,
  `/api/season`, `/api/effective` (итоговый курс ZEC→RUB + компоненты),
  `/api/settings` (GET/POST, защищён токеном).

## Тестируемость и производительность

- Коллекторы — чистые функции «response body → строки таблицы», тесты на
  зафиксированных HTML/JSON фикстурах.
- Правила алертов — чистые функции `(snapshot, history, settings) → alerts[]`.
- Бюджеты: страница сайта < 300 KB JS gzip; ответ API истории (1 год дневных
  свечей, ~365 точек) < 200 мс; CPU сервера от опросов < 1 %.
