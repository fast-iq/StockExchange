# CI / CD (GitHub Actions)

## ci.yml — на каждый push и PR

- Матрица: ubuntu-latest (server+web), job `apk-build` опционально на PR с лейблом.
- Шаги: pnpm install --frozen-lockfile → typecheck → build → `pnpm audit --audit-level=high`.
- Скан зависимостей + Dependabot (`.github/dependabot.yml`, weekly).
- Ноль depreciation-warning в логах — требование (мажоры держим актуальными).

## apk.yml — релиз APK по тегу `v*`

1. Checkout, pnpm install, `pnpm -C apps/web build`.
2. `npx cap sync android` в `apps/android`.
3. Gradle `assembleRelease` (Android SDK на ubuntu-runner предустановлен;
   подписка debug-ключом на v0.x, релизный keystore — позже в secrets).
4. `gh release create v<X> app-release.apk` — артефакт в GitHub Release.
5. Сайт на странице `/app` ходит в `api.github.com/repos/fast-iq/StockExchange/releases/latest`
   и рисует кнопку скачивания + QR через browser-библиотеку.

## Deploy сервера

- v0.x: systemd-юнит на VPS, деплой вручную (`git pull && pnpm build && systemctl restart`).
- v1.0: workflow `deploy.yml` по тегу (SSH), если появится стабильный сервер.

## Секреты Actions

`TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` нужны только серверу (`.env`),
не Actions. Actions секреты появятся при подключении релизного keystore.
