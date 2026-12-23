# Источники данных (проверены 2026-12-23 с сервера разработки)

## 1. ZEC-USDT котировки — OKX (основной)

- `GET https://www.okx.com/api/v5/market/candles?instId=ZEC-USDT&bar=1D&limit=300`
- Проверен: HTTP 200, ключ не нужен, отдаёт полные свечи.
- `bar`: `1m`, `5m`, `1H`, `4H`, `1D`. Пагинация через параметр `after`.
- Запасной: KuCoin `api.kucoin.com/api/v1/market/candles?type=1day&symbol=ZEC-USDT`,
  Gate.io `api.gateio.ws/api/v4/spot/candlesticks?currency_pair=ZEC_USDT&interval=1d`.

## 2. Рынок вывода RUB — BestChange (скрапинг)

Страницы отдают публичный HTML без hCaptcha при обычном GET (проверено:
HTTP 200, 481 KB, строки обменников на месте):

- `https://www.bestchange.ru/zcash-to-visa-mastercard-rub.html` (ZEC → карта RUB)
- `https://www.bestchange.ru/usdt-to-visa-mastercard-rub.html` (USDT → карта)
- `https://www.bestchange.ru/usdt-to-rub-sbp.html` (USDT → СБП, уточнить URL пары)
- `https://www.bestchange.ru/index.php?mt=stats&from=162&to=59` (история курсов, уточнить формат)

Парсим таблицу курсов (строки «Отдаете/Получаете/Резерв/Отзывы»). Официальный
API (bestchange.app) доступен только партнёрам-обменникам — не используем.

## 3. Altcoin Season Index — blockchaincenter

- Текущее + вся история: `GET https://api.blockchaincenter.net/api/coin/altcoinseason/`
- Проверен: HTTP 200, JSON `{"score":{"30":{"2017-02-01":"81",...}}}`.
- Своя история дублируется в БД (защита от изменений источника).
- Фолбэк-расчёт: по доминантам CoinGecko `GET /api/v3/global` (проверен) —
  доля топ-50 альтов в рыночной капитализации, та же формула, что у индекса.

## 4. Что НЕ работает (проверено, не закладываем)

- OKX P2P C2C API (`/v3/c2c/tradingOrders`, `/api/v5/c2c/orders`) — 404/HTML.
- Спот `USDT-RUB` на OKX — инструмент удалён.
- P2P API HTX/Bynex — недоступны без авторизации/таймаут.
- `api.blockchaincenter.net/alt-index/` — старый путь, 404 (верный: §3).

## Politeness

Интервалы: OKX 60 с (1 свеча/запрос), BestChange 10 мин (+jitter 60 с),
сезон 6 ч. Браузерный User-Agent без «бот»-хвостов.
**pitfall 2026-12-23**: серия из ~15 разведочных запросов за пару минут
привела к 429 на весь IP (держится час+), даже для раньше работавших URL.
Лечится только паузой; коллектор на 429 фиксирует статус и ждёт следующий
цикл, интервалы со случайным джиттером. Обход капчи — не вариант.
