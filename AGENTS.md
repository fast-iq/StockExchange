# AGENTS.md — журнал агента

## Текущее состояние (переписывается в конце каждой сессии)

Сессия 2026-12-30 #5 (v0.15.0–0.17.0): направления «поумнее» 1–3 из roadmap:
журнал вердиктов+самооценка (verdicts/rate_daily, /api/verdicts[/report],
карточки на дашборде; hit-rate по исходу через 7 дней, heartbeat 6 ч,
try/catch — журнал не роняет рекомендацию); второй источник цены Gate.io
(candles symbol ZEC-USDT#GATE, медиана закрытий в effectiveSnapshot,
Bybit ZEC не имеет) + резерв лучшего маршрута в решении (<2 ZEC −1.0,
<10 −0.4, UI-строка «резерв ~N ZEC»); позиция/PnL/лимитки (settings
position.*/limit.sellAbove, /api/position, целевые алерты 🎯/💰 с
перезарядкой 2%/1%, карточка «Позиция · план выхода», транши по резерву).
93 теста; TZ 1.4; живой прогон на свежей БД подтвердил gate/медиану/
ликвидность/журнал/позицию. Открытые решения: лицензия; HTTPS.
Сессия 2026-12-23 #4 (v0.13.0): decision v2 на проде; приёмка ТЗ закрыта.
Capacitor 8→9.2.1: Android-проект мигрирован на стандарт Cap9 (AGP 9.4.1,
Gradle 9.8.2, compile/target SDK 37, minSdk 26, edge-to-edge, cordova-модуль
убран, network_security_config.xml, node 24 в android.yml). Pitfalls:
`cap migrate` не работает в монорепо — сверять с чистым шаблоном (scratch
cap9probe-приём); codeql-action теперь `github/codeql-action@v4` (не
actions/…); ZAP-экшен — `zaproxy/action-baseline` (не …-action-action);
gitleaks брать CLI v8.30.1, экшен требует GITLEAKS_LICENSE. Новый
security.yml: OWASP ZAP baseline (docker, --network host, против
поднятого сервера; HTML/JSON/MD + Summary), gitleaks по всей истории git,
CodeQL JS/TS, Trivy fs (vuln+secret+misconfig) и Docker-образ, pnpm audit
(перенесён из ci.yml), dependency-review на PR; отчёты — артефакты, SARIF —
в code scanning; расписание weekly. BestChange по-прежнему может отвечать
429 с IP CI — это не ломает пайплайн. Следующий шаг: прогон security.yml
в CI, разбор первых ZAP/Trivy-отчётов — сделано, security-CI полностью
зелёный с v0.12.4. Первые отчёты разобраны:
gitleaks — ложный chart_token в фикстуре парсера (.gitleaks.toml), Trivy —
busybox CVE + tar из npm (образ пересобран: apk upgrade, npm/corepack
удалены из рантайма), ZAP — Markdown-отчёт пишется `-w`, не `-M`
(Pitfall: exit 3 = нераспознанный флаг; `-g` там — генератор конфига).
Открытые решения: лицензия; HTTPS. Закрыто: CSP+заголовки (v0.12.5,
прод проверен); decision v2 (v0.13.0, прод); приёмка ТЗ §12.1–12.5 —
§12.4 подтверждён дневными бэкапами на проде, ADMIN_TOKEN в env (API 401).
Подпись релизного APK (критерий приёмки ТЗ §12.5): CN=StockExchange,
SHA-256 отпечаток сертификата кеystore —
FB:E7:30:88:34:3C:E9:80:1E:7E:F9:F0:05:CA:F8:EB:A2:E4:3A:46:2C:42:80:3D:CF:B1:46:6A:B2:EE:A8:DF
(keystore `~/opt/sx-keystore/stockexchange.jks`, годен до 2054).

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
| 2026-12-23 | ИРА | v0.12.0: все зависимости на последние стабильные (Capacitor 9.2.1: AGP 9.4.1/Gradle 9.8.2/SDK 37/minSdk 26, миграция android-проекта по чистому шаблону); security.yml: ZAP baseline + gitleaks + CodeQL + Trivy fs/image + pnpm audit + dependency-review, отчёты-артефакты |
| 2026-12-23 | ИРА | v0.12.1: доводка security-CI по первым отчётам — .gitleaks.toml (фикстуры парсера), ZAP без -g, Dockerfile: apk upgrade + runtime без npm/corepack; APK v0.12.0 собран и выложен CI (зелёно) |
| 2026-12-23 | ИРА | docs: ТЗ 1.1 приведён к v0.12.1 (Capacitor 9, hardened-образ, security-CI); приёмка §12.1/§12.3/§12.5 проверена локально (вердикт sell_plan c reasons, токен не утекает, CN=StockExchange + отпечаток в AGENTS.md) |
| 2026-12-23 | ИРА | v0.12.2: ZAP baseline -w вместо несуществующего -M (exit 3 = нераспознанный флаг); gitleaks/Trivy/CodeQL/audit зелёные с v0.12.1 |
| 2026-12-23 | ИРА | v0.12.3: ZAP пишет отчёты (chmod 777 каталога — контейнерный uid 1000); первый реальный baseline: FAIL 0 / WARN 10 (Medium-заголовки CSP/COEP) — зафиксировано как backlog |
| 2026-12-23 | ИРА | v0.12.4: ZAP -I (gate = FAIL/High; exit 2 у baseline = наличие warnings, не ошибка пайплайна); бэклог: CSP+заголовки на сервере |
| 2026-12-23 | ИРА | v0.12.5: security-заголовки (строгая CSP, nosniff, XFO, Referrer, Permissions, COOP/COEP) — security-headers.ts+тест; UI под CSP проверен в браузере (дашборд/графики/вывод/сезон/QR, консоль чиста) |
| 2026-12-23 | ИРА | ZAP-контроль после CSP: Medium 2→1 (замечание к нашей style-src 'unsafe-inline' — нужно lightweight-charts, принято осознанно), Low 6→3 (warning'и самого ZAP + 200 на robots/sitemap из SPA-fallback); High 0 |
| 2026-12-23 | ИРА | Деплой v0.12.5 на VPS (пользователь) + внешняя проверка живым curl: CSP и все security-заголовки в ответах 8082, health ok — security-часть ТЗ закрыта полностью |
| 2026-12-23 | ИРА | v0.13.0: decision v2 ( RUB-домен всех признаков, EMA7/21 тренд с приоритетом, z-импульс, страж капитуляции, сезон ±0.3, гистерезис 0.15, settings.decision_prev_verdict); replay-bэктест v1-vs-v2 на 40 реальных днях (флиппинг 1.2→0.8/день, якорная ловушка not_sell 54% времени устранена); тесты 79, ТЗ 1.2 |
| 2026-12-24 | ИРА | Деплой v0.13.0 на VPS + приёмка: /api/recommendation на проде — движок v2 (regime в ответе, защитный режим hold до 11 дневных закрытий); §12.4 ЗАКРЫТ — ежедневные бэкапы VACUUM INTO лежат (stockexchange-2026-12-23/24.sqlite). Открыто: лицензия, HTTPS, ADMIN_TOKEN в env (токен задан — API отдаёт 401 без него ✓) |
| 2026-12-24 | ИРА | v0.14.0: bootstrap RUB-ряда из свечей OKX × текущий USDT→RUB до 11 дневных закрытий (реакция на пропущенный пик 22-23.12: fresh DB больше не «слепая», тест sell_now в пике); ТЗ 1.3; тесты 82 |
| 2026-12-24 | ИРА | v0.14.1: фикс UI — poll-эффекты графиков добавляли серию за серией (копились метки последней цены на шкале); серии создаются один раз, обновления только setData; проверено в браузере ≥2 циклов опроса |
| 2026-12-24 | ИРА | Деплой 0.14.x + приёмка на проде: sell_now с regime down и bootstrap-пометкой; найдено, что метрики считались по 60-дневному bootstrap-ряду → v0.14.2: окно percentile30/best30 строго 30 дней; v0.14.2 задеплоен, повторная приёмка: best30Ts в окне, vsBest30 −15%, bootstrap ~32 дн., sell_now score 3.5 — движок принят |
| 2026-12-30 | ИРА | v0.15.0–0.17.0 (три релиза по выбранным направлениям 1–3): журнал вердиктов+самооценка (7-дн. исход, hit-rate); Gate.io второй источник (медиана) + резерв маршрута в решении (−1.0/<2 ZEC, −0.4/<10); позиция/PnL, лимитка и тейк-профит с алертами, план выхода по траншам; 93 теста, TZ 1.4, живой прогон на :18095 зелёный |
