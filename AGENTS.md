# AGENTS.md — журнал агента

## Текущее состояние (переписывается в конце каждой сессии)

Сессия 2026-12-23 #3 (v0.2.0): фронт готов и проверен в браузере
(скриншоты: дашборд, свечи ZEC-USDT 4 периода, сезон с порогами):
Vite 8 + React 19 + Tailwind 4 + lightweight-charts v5, тёмная тема,
hash-навигация 5 вкладок. Сервер раздаёт статику (SPA-fallback), единый
Docker-образ, CI: ci.yml + docker.yml (GHCR) + dependabot. CI зелёный,
образ ghcr.io/fast-iq/stockexchange публично пуллится (latest и v0.2.0
проверены анонимным 200). Pitfall: pnpm 12 — разрешения build-скриптов
в pnpm-workspace.yaml (allowBuilds), не в package.json. OKX бэкфиллит
5m/4H; 1D 395 дней без разрывов. BestChange: IP этой машины в 429-бане
(не наша ошибка) — на VPS проверять после первого опроса; парсер покрыт
тестами на живом HTML. Следующий шаг: v0.3 — Telegram-алерты (grammy),
правила (пик effective, −X% за час, смена сезона), история лучших курсов.
Открытые решения: лицензия; ADMIN_TOKEN; TELEGRAM_BOT_TOKEN/CHAT_ID к v0.3.
Публикация: свой публичный порт HTTP+токен (решено 2026-12-23).

## Правила работы

- Перед любыми правками — `git pull` при чистом дереве (постоянная директива).
- Каждое пользовательское изменение — со своим номером версии: CHANGELOG +
  тег v<X.Y.Z> (постоянная директива, версии — единственный способ понять,
  что в сборке).
- В CI и зависимостях — актуальные мажоры, ноль depreciation-warning.
- Все пользовательские изменения документируются в README (раздел возможностей
  / список изменений) в том же коммите.
- Проза документа — по-русски, идентификаторы/код/YAML — по-английски.
- Секретов в репозиторий не класть никогда (репозиторий публичный): токен
  бота и прочее — только `.env` на сервере.
- Открытые решения пользователя: лицензия; сервер для деплоя; TELEGRAM_BOT_TOKEN
  и TELEGRAM_CHAT_ID (нужны к этапу v0.3).

## Журнал

| Дата | Агент | Что сделано |
|---|---|---|
| 2026-12-23 | ИРА | Концепция, документация v0.0.1, проверка источников, репозиторий на GitHub |
| 2026-12-23 | ИРА | v0.1.0: сервер-сборщик (OKX/BestChange/season), REST API, тесты, live-прогон, deploy/docker |
| 2026-12-23 | ИРА | v0.1.1: публикация — свой порт HTTP+токен |
| 2026-12-23 | ИРА | v0.2.0: веб (графики/вывод/сезон/настройки), статика в сервере, CI+GHCR, браузерная проверка |
| 2026-12-23 | ИРА | CI доведён до зелёного: pnpm-allowBuilds, @fastify/static ^10 (GHSA-83w8-p2f5-377r), Dockerfile-копирования, actions-мажоры; GHCR-образ публично пуллится (latest, v0.2.0 проверены HTTP 200) |
| 2026-12-23 | ИРА | FIX: маскирование write_file испортило compose.yaml и api.ts ('…' внутри строк) — восстановлено байт-в-байт через python |
| 2026-12-23 | ИРА | v0.2.1: deploy-скрипты setup/update/status + RUNBOOK (по образцу StockKeeper) |
| 2026-12-23 | ИРА | v0.3.0: три графика с тултипами, Telegram-настройки из панели, /api/rates/history, ADMIN_TOKEN_FILE; pitfall: JSX-children рендерятся eagerly — guard только через thunk |
| 2026-12-23 | ИРА | v0.4.0: обзор-экран решения (вердикт+причины+перцентиль+спарклайн), /api/recommendation |
| 2026-12-23 | ИРА | v0.5.0: alert-движок Telegram (смена вердикта, cooldown 30м, тумблер в настройках); рекомендация вынесена в analytics/recommendation.ts |
| 2026-12-23 | ИРА | v0.6.0: Capacitor-обёртка apps/mobile + workflow android.yml (debug APK на GitHub Release), QR и адрес сервера в настройках |
| 2026-12-23 | ИРА | v0.7.0: парсер bc — fm1/fm2 + bcNum (разряды), click.php url; Withdraw — калькулятор, «вне лимита», кнопка «сайт →» |
| 2026-12-23 | ИРА | v0.8.0: иконка Android (PIL-исходники в apps/mobile/assets, @capacitor/assets generate --android, скрипт icons) |
| 2026-12-23 | ИРА | v0.9.0: splash; подписанный assembleRelease в android.yml (секреты SX_RELEASE_*); ROADMAP актуализирован |
| 2026-12-23 | ИРА | v0.10.0: analytics/watchdog.ts (пороги из cfg.poll, bootTs-грейс, remind 6ч) + тумблер watchdog.enabled + 9 тестов |
| 2026-12-23 | ИРА | v0.11.0: analytics/maintenance.ts (VACUUM INTO бэкап+quick_check+ретейн 14д, trim 1m/5m/1H/bc + VACUUM), cfg.backup, daily tick; live-прогон на WAL-БД |
| 2026-12-23 | ИРА | v0.11.1: coverage 91.5% (api/collectors/alerts/watchdog моки fetch), vitest thresholds в CI; FIX: STATE_KEY содержал U+2026 (artifact записи файла), миграция ключа в openDb |
