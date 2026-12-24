# Техническое задание — StockExchange

Версия документа: 1.3 (24.12.2026, актуализирован под v0.14.0: bootstrap RUB-ряда из свечей OKX на первые ~10 дней). Документ описывает целевое и фактическое состояние системы; расхождения с кодом — ошибка документа, подлежит исправлению вместе с кодом.

---

## 1. Паспорт

| Параметр | Значение |
|---|---|
| Название | StockExchange |
| Назначение | Монитор выгодного момента вывода намайненного Zcash в рубли |
| Репозиторий | `github.com/fast-iq/StockExchange` (публичный) |
| Стек | TypeScript, Node.js ≥ 24 (node:sqlite), Fastify 5, React 19 + Vite, Capacitor 9 (AGP 9.4.1, Gradle 9.8.2, compileSdk 37, minSdk 26) |
| Продакшен | VPS 157.228.151.236, Docker-образ из GHCR, порт **8082** |
| Мобильный | Android APK (подписанный релизный, GitHub Releases) |
| Версия | semver, тег `vX.Y.Z` на каждое пользовательское изменение |

## 2. Цель и критерии успеха

Пользователь майнит ZEC и выводит его в рубли через BestChange (напрямую ZEC→RUB либо через USDT-TRC20). Система отвечает на один вопрос: **«продавать ли сейчас и по какому курсу»** — и делает это непрерывно:

1. собирает котировки ZEC-USDT (OKX) и курсы вывода (BestChange);
2. считает **сквозной эффективный курс** ZEC→RUB по обоим маршрутам;
3. накапливает историю и выдаёт **объяснимый вердикт** (не ML);
4. шлёт **Telegram-алерты** при смене вердикта и при поломке сбора данных;
5. показывает всё в веб-панели и Android-приложении.

Критерий успеха: вердикт «продавать» появляется в момент, когда сквозной курс находится у вершины 30-дневного диапазона с корректной аргументацией; простой любого коллектора не остаётся незамеченным дольше контрольного порога.

## 3. Границы системы

**В области:** мониторинг ZEC (символ OKX `ZEC-USDT`), рынков вывода BestChange, индекса альтсезона; оповещения; панели.

**Вне области (осознанно):** сигналы ПОКУПКИ (только вывод), авто-трейдинг и авто-обмен, неавторизованный доступ (панель одноключевая), другие криптовалюты и площадки, юридическая/налоговая функция. Вердикт — информационный, ответственность за решение на владельце.

## 4. Архитектура

```
┌─ collectors ─────────────┐      ┌─ analytics ──────────────┐
│ okx (1m/5m/1H/4H/1D)     │      │ history (сборка рядов)    │
│ bestchange (3 страницы)  │─DB──▶│ effective (маршруты)      │
│ season (индекс)          │      │ decision (вердикт)        │
└──────────────────────────┘      │ recommendation            │
                                  └──────────┬───────────────┘
node:sqlite (WAL)                            │
   ▲      ▲      ▲                           ▼
   │      │      │              ┌─ api (Fastify, 12 эндпоинтов)
 scheduler ──────┘              │
   │  alerts (TG)               ├─ web (React SPA, 5 страниц)
   │  watchdog (TG)             └─ mobile (Capacitor-оболочка)
   └─ maintenance (backup/trim)
```

Монорепо (pnpm workspaces): `apps/server` (Fastify + коллекторы + аналитика), `apps/web` (React SPA, раздаётся сервером), `apps/mobile` (Capacitor-обёртка над web-билдом с настройкой адреса сервера).

Поток данных: коллекторы по расписанию пишут сырые ряды в SQLite → аналитика читает БД (не сеть) → API отдаёт JSON → UI рисует. Единственный источник истины — SQLite + таблица `settings` (настройки живут в БД, а не в env).

## 5. Источники данных

| Источник | Что | Метод | Период |
|---|---|---|---|
| OKX public REST `/api/v5/market/history-candles` | свечи ZEC-USDT 1m/5m/1H/4H/1D | HTTP GET | 1m — 60 c; остальные — 10 мин |
| OKX, bootstrap при старте | история: 1D 400 дн, 4H 400 дн, 1H 30 дн, 5m 2 дн (пагинация `after`, по 300 за запрос) | HTTP GET | однократно |
| BestChange `zcash-to-visa-mastercard-rub.html` | строки «ZEC → рублёвая карта» | GET, парсинг HTML (cp1251, `bcNum` c NBSP/разделителями), click-through url | 10 мин |
| BestChange `usdt-to-...-card` / `...-sbp` | USDT-TRC20 → карта / СБП | GET, парсинг | 10 мин |
| Индекс альтсезона (api.blockchaincenter.net `/coin/altcoinseason`) | daily score 0–100 | GET | 6 ч |

Требования к надёжности парсеров: устойчивость к пропуску строк/мусора, к кодировке cp1251, к поведению BestChange (429 — «rate-limited (429)» как именованная ошибка коллектора, без падения планировщика). Тесты-парсеры работают на живых HTML-фикстурах (`tests/fixtures/`).

## 6. Модель данных (SQLite, WAL)

| Таблица | Ключ | Назначение |
|---|---|---|
| `candles(symbol, tf, ts, o, h, l, c, volume)` | (symbol, tf, ts) | свечы OKX, все ТФ |
| `bc_rates(page, changer, ts, rate, from_min, from_max, reserve, reviews, has_claim, url)` | (page, changer, ts) | снимок строк BestChange; `url` — click-through |
| `season(day, score)` | day | дневной индекс альтсезона |
| `collector_status(name, last_ok_ts, last_error)` | name | heartbeat коллекторов (для watchdog) |
| `settings(key, value, updated_at)` | key | настройки + служебное состояние (alert_last, watchdog.state) |

**Retention (авто, см. §7.6):** 1m — 45 сут, 5m — 180 сут, 1H — 400 сут, bc_rates — 400 сут; 1D/4H/season — бессрочно (малый объём). Ряд 1H держится на глубине backfill (400 дн) — старше нечего удалять, иначе ломается годовое окно графиков.

## 7. Функциональные требования

### 7.1 Коллекторы и планировщик
- FR: каждый коллектор изолирован (`guard`): ошибка пишет `last_error` в `collector_status` и не останавливает остальные.
- FR: bootstrap при старте последовательный (щадящий темп), с jitter на интервалах.
- FR: настройки polling — константы конфига: okx-1m 60 с; okx-1h1d, bestchange 600 с; season 21 600 с.

### 7.2 Сквозной эффективный курс
- FR: `effective = max(ZEC→карта напрямую, ZEC→USDT(close OKX) × USDT→рубль best)` по всем трём страницам BestChange; отдаётся лучший маршрут с названием направления и ценой.
- FR: история эффективного курса — best-of ряд по снимкам (страницы card/SBP мержатся `mergeBest`), с децимацией ≤ 2000 точек (keep max в чанке).

### 7.3 Decision-движок v2 (объяснимый, детерминированный)

Все признаки считаются по **сквозной RUB-серии** (домен решения), а не по
долларовым свечам ZEC-USDT. Входы: текущий эффективный курс; ряд ~30 дней;
сезон сейчас/7 дней назад; предыдущий вердикт (гистерезис).

Urgency `score` 0..4 из компонентов:

| Фактор | Условие | Δ |
|---|---|---|
| Перцентиль 30 дн | ≥ 85 / ≥ 60 / ≤ 15 / ≤ 30 | +1.2 / +0.6 / −1.0 / −0.5 |
| Тренд RUB-серии (EMA7/21 по дневным закрытиям, мёртвая зона ±0.35σ) | down / up | +1.6 / −0.9 |
| Суточный импульс z = Δ24ч / σ (σ — ст.в. дневных лог. приращений, 11 дн) | z ≤ −2 и перцентиль ≤ 30 (капитуляция) | −1.8 |
| | z ≤ −1.5 и перцентиль ≥ 60 (снижение с высоты) | +0.8 |
| | z ≥ +1.5 (всплеск) | +0.6 |
| Перегретая неделя | Δ7д ≥ +15 % и перцентиль ≥ 70 | +0.5 |
| Сезон | ≥ 75 (фаза силы — ликвидность для выхода) / ≤ 25 (страх — спреды плохие) | +0.3 / −0.3 |

Вердикт по полосам urgency: `≥ 3.3` **sell_now**; `≥ 2.55` **sell_plan**
(частями); `≥ 1.4` **hold**; иначе **not_sell** (выжидание отскока после
капитуляции). **Гистерезис:** смена соседней полосы требует перевеса края
на 0.15 (прыжок через полосу — сразу); цель — убрать дёрганье вердикта
(v1 давал ~1.2 смены/день на реальных данных; v2 — ~0.8).

- FR: к вердикту прикладываются причины (человеческий текст, ru) и метрики: percentile30, best30 + дата, отступ vsBest30 %, regime.
- FR: история < 20 точек или < 11 дневных закрытий → urgency = 2 (нейтральный hold), ложных «продавай» на пустой истории быть не должно.
- FR (bootstrap, v0.14.0): пока реальных снимков BestChange накопилось < 11 дневных закрытий, ряд дополняется синтетическими ранними точками (дневная свеча OKX ZEC-USDT × текущий USDT→RUB); в причины добавляется пометка о приближённости. Решение не «слепнет» первые ~10 дней: всплеск вида пик+2σ ловится с первого дня жизни сервера.
- FR: прошлый вердикт хранится в `settings.decision_prev_verdict` (для гистерезиса).
- Обоснование v2 (replay на 40 реальных днях нисходящего рынка): v1 сидел в not_sell 54 % времени по «якорной» ловушке низкого перцентиля, пока цена продолжала падать; v2 переносит вес на трендовый режим.

### 7.4 Telegram-алерты
- FR: при смене вердикта (либо первой проверке) — сообщение с заголовком-вердиктом, причиной, курсом и маршрутом.
- FR: cooldown повторных алертов 30 мин; состояние — `settings.alert_last` (verdict, ts).
- FR: отправка не сохраняет состояние при ошибке Telegram (ретраится следующей проверкой).
- FR: отключается тумблером `alerts.enabled` в UI.

### 7.5 Watchdog
- FR: пороги молчания: okx-1m 15 мин; okx-1h1d 2×poll+15 мин; bestchange 3×poll+20 мин; season +12 ч.
- FR: события `stale` («⚠ OKX 1m: нет данных N мин»), `recovered` («✅ снова в норме»), напоминание каждые 6 ч пока не восстановлено; состояние — `settings["watchdog.state"]`.
- FR: при первом запуске на свежей БД — grace (×2 порог) пока коллекторы не сделали первый проход; «только ошибки» получают удвоенный порог.
- FR: тик 5 мин; тумблер `watchdog.enabled`.

### 7.6 Автообслуживание БД
- FR: ежедневно: снимок `VACUUM INTO backups/stockexchange-YYYY-MM-DD.sqlite`, проверка `PRAGMA quick_check`, хранение `BACKUP_KEEP_DAYS` (14); trim по retention §6 + `VACUUM` при непустой чистке. Первый проход через 10 мин после старта.
- FR: полный выключатель `BACKUP_ENABLED=0`.

### 7.7 API (Fastify)
- Guard: заголовок `x-auth-token` == `ADMIN_TOKEN` на всех `/api/*`, кроме `health`/`meta`; пустой токен = guard выключен (dev).
- Эндпоинты: `GET /api/meta`, `/api/health`, `/api/status`, `/api/candles?tf&days` (валидация tf, clamp days), `/api/withdraw/latest`, `/api/season?days`, `/api/effective`, `/api/rates/history?days`, `/api/recommendation`; `GET|POST /api/settings`, `POST /api/settings/telegram-test`.
- FR: `POST /api/settings` принимает botToken/chatId/тумблеры; **в ответах API токен не отдаётся никогда** — только маска (первые 4/последние 4) и флаг `botTokenSet`.
- FR: секреты (ADMIN_TOKEN, bot token) — только env/БД, никогда в репозитории и в ответах.

### 7.8 Веб-панель (React SPA, ru)
Страницы: **Dashboard** (вердикт-карточка с причинами, график эффективного курса, статусы коллекторов, сезон), **Charts** (ZEC-USDT по ТФ, USDT-RUB, ZEC-RUB; состояния «Сбор данных…»), **Withdraw** (калькулятор: количество × лучший курс → ₽; лимиты «от–до» ru-locale; ⚠ выход за лимит; click-through на обменник через BestChange), **Season**, **Settings** (токен сервера, Telegram (маска + test), тумблеры alerts/watchdog, QR-код APK).
- FR: адрес сервера на native-оболочке настраивается в Settings и хранится в localStorage (`sx-server-url`).

### 7.9 Android (Capacitor 9)
- FR: `assembleRelease`, подпись release-кейстором из env (`SX_RELEASE_KEYSTORE_FILE/PASSWORD`, alias `stockexchange`), `versionCode` = номер CI-рана, `versionName` = тег.
- FR: фирменная adaptive-иконка (молния на тёмном градиенте) + splash (светлый/тёмный) из `apps/mobile/assets/` через capacitor-assets; пайплайн `pnpm icons`.
- FR: APK публикуется в GitHub Release (`StockExchange.apk`); установка — по QR из Settings.
- security: cleartext разрешён (http-панель в локальной сети) через генерируемый `network_security_config.xml` (механизм Cap 9 вместо флага `server.cleartext`), HTTPS не запрещается; edge-to-edge.

## 8. Нефункциональные требования

- **Безопасность.** Репозиторий публичный: секреты только env/GitHub Secrets/БД. Все приватные эндпоинты за токеном. Публичный доступ — штатно HTTPS (открытый вопрос §11); до HTTPS — закрытый порт. CI безопасности (`security.yml`, push/PR + weekly + вручную, каждая проверка с отчётом-артефактом): OWASP ZAP baseline против поднятого сервера, gitleaks по истории git (allowlist фикстур — `.gitleaks.toml`), CodeQL JS/TS, Trivy fs (CVE/секреты/misconfig) и Docker-образа (CRITICAL/HIGH блокируют), pnpm audit (high блокирует), dependency-review на PR; SARIF — в GitHub code scanning.
- **Надёжность.** Ни одна сетевая ошибка не роняет процесс; shutdown корректный (stopJobs → close). БД переживает kill -9 (WAL).
- **Производительность.** API-ответы с децимацией ≤ 2000 точек; БД держится в retention (десятки МБ).
- **Качество.** Типы строгие (`typecheck` чисто); тесты vitest — 73+, покрытие `src/**` (кроме бутстрапа) **не ниже порогов CI: statements 85 / branches 72 / functions 90 / lines 88** (фактически ~91/80/94/94); сеть мокается, парсеры проверяются живыми фикстурами; `pnpm audit --audit-level=high` чист (transitive-дыры закрываются pnpm overrides в `pnpm-workspace.yaml`).
- **Актуальность.** CI и зависимости — актуальные мажоры, ноль depreciation-варнингов.
- **Документация.** Каждое пользовательское изменение: CHANGELOG (ru) + README + git-тег vX.Y.Z.

## 9. Конфигурация (env)

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `PORT` / `HOST` | 8080 / 0.0.0.0 | (прод: 8082) |
| `DB_PATH` | `./data/stockexchange.sqlite` | база в volume |
| `ADMIN_TOKEN` / `ADMIN_TOKEN_FILE` | — (guard выкл) | токен панели (прод: файл first-line) |
| `BACKUP_DIR` | `<dirname(DB_PATH)>/backups` | папка снимков |
| `BACKUP_KEEP_DAYS` | 14 | ротация снимков |
| `BACKUP_ENABLED` | 1 (=0 выкл) | автообслуживание |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | — | env-fallback, основной источник — settings из UI |

Секреты CI/подписи: `SX_RELEASE_KEYSTORE_B64`, `SX_RELEASE_STORE_PASSWORD` (GitHub Secrets; keystore вне репозитория).

## 10. Деплой и релизный цикл

- **Сервер:** образ `ghcr.io/fast-iq/stockexchange:latest|edge|vX.Y.Z` (multi-stage: build + proddeps → `node:24-alpine` с `apk upgrade` и без npm/corepack в рантайме) в `/opt/stockexchange`; обновление: `deploy/server-update.sh`; секреты — env-файл на хосте, БД — volume.
- **CI (GitHub Actions):** lint-free pipeline = typecheck → test → coverage-gate → web build → docker publish (на теги); Android — assembleRelease + публикация APK в Release; security.yml — см. §8 (ZAP/gitleaks/CodeQL/Trivy/audit, отчёты в артефактах).
- **Релизный цикл:** правка → тесты → версия+CHANGELOG → commit → tag → CI зелёный → `server-update.sh` на VPS.

## 11. Открытые вопросы (следующие версии)

1. **Лицензия** публичного репозитория — решение владельца (кандидаты: MIT / GPL-3.0 / без лицензии).
2. **HTTPS**: Caddy-поддомен + сертификат для панели; до решения панель остаётся http+токен на порту 8082.
3. Тесты UI (React Testing Library) — вне текущих порогов (логика вынесена на сервер).
4. 3 moderate advisories (dependabot, dev-tree ниже audit-level=high) — наблюдать.

## 12. Критерии приёмки (как проверить систему)

1. Чистая БД + запуск: через ~минуту `GET /api/recommendation` вернул вердикт из множества {sell_now, sell_plan, hold, not_sell} с непустым `reasons`; коллекторы в `/api/status` — ok.
2. Подменить в БД `ts` okx-1m на −40 мин: в течение 5 мин в Telegram приходит stale-алерт, после восстановления — recovered (тесты `alerts-io` доказывают без реального Telegram).
3. `POST /api/settings` с botToken: последующие GET-ответы **не содержат** строку токена.
4. Удалить сервер на 2 суток: после рестарта история 30 дней не потеряна; `backups/` содержит вчерашний снимок, `quick_check` = ok.
5. APK из Release: ставится на Android ≥ 8, показывает вердикт, QR ведёт на свежий релиз; подпись `CN=StockExchange` (отпечаток SHA-256 зафиксирован в AGENTS.md).
