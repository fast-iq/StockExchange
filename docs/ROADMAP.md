# Roadmap

## Этап 0 — Концепция и документация ✅ (v0.0.1)

- [x] Проверены все источники данных (DATA_SOURCES.md)
- [x] Концепция, архитектура, CI-план
- [x] Репозиторий fast-iq/StockExchange на GitHub

## v0.1 — Сервер-сборщик ✅

- [x] Монорепо pnpm: apps/server (Fastify + TS + node:sqlite)
- [x] Коллектор OKX (1m/1H/1D свечи ZEC-USDT, бэкфилл 400д/30д) + таблица candles
- [x] Коллектор BestChange (zec-card, usdt-trc20-card, usdt-trc20-sbp) + bc_rates + статус-лог
- [x] Коллектор сезона + season (blockchaincenter, история 2+ года)
- [x] REST API: health/status/candles/withdraw/season/effective (+ADMIN_TOKEN guard)
- [x] Тесты на живых фикстурах + live-прогон всех коллекторов

## v0.2 — Сайт с графиками ✅

- [x] apps/web: дашборд (эффективный курс, цена ZEC, сезон, статусы коллекторов)
- [x] Графики lightweight-charts v5, периоды: день / неделя / месяц / год, объёмы, тултипы
- [x] Страница рынка вывода: три вкладки, таблица с резервами/лимитами/претензиями
- [x] История лучших/сквозных курсов графиками (v0.3)
- [x] Страница сезонности: area-график 2 года, пороги 25/75 с подписями
- [x] Настройки: токен доступа (x-auth-token) + диагностика коллекторов

## v0.3–v0.5 — Аналитика, вердикты, Telegram ✅

- [x] Эффективный курс ZEC → RUB (маршрут через USDT и прямой)
- [x] Экран-решение «когда продавать»: вердикт sell_now/sell_plan/hold/not_sell
      с объясняющими причинами, перцентилем 30 дней, импульсами, спарклайном (v0.4)
- [x] Telegram-оповещения о смене вердикта: токен/chatId из панели, тумблер,
      cooldown 30 мин (v0.5)
- [ ] Команды бота (/status /season /mute) — пока не нужны, оповещений хватает

## v0.6–v0.9 — APK и дистрибуция ✅

- [x] apps/mobile (Capacitor 8), иконка (adaptive + legacy), splash (v0.6/v0.8/v0.9)
- [x] android.yml: тег v* → сборка → GitHub Release (`StockExchange.apk`)
- [x] Подписанный release-APK: keystore в GitHub Secrets, versionName=тег,
      versionCode=номер ранна (v0.9)
- [x] QR на скачивание + адрес сервера в «Настройках»
- [ ] Публичный HTTPS-доступ сайта (Caddy рядом со StockKeeper — по заявке)
- [x] README-инструкция по установке APK

## v1.0 — Стабильность

- [x] Деплой-скрипты на сервер (setup/update/status)
- [x] Watchdog коллекторов (оповещение о молчании + напоминания, v0.10)
- [x] Бэкап БД (VACUUM INTO + quick_check, ретейн) и ротация рядов (v0.11)
- [ ] Бэкап БД, ротация старых рядов
- [ ] Лицензия выбрана и проставлена
