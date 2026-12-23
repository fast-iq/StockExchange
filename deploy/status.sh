#!/usr/bin/env bash
#
# StockExchange quick status (Russian summary). Read-only.
#
#   cd /opt/stockexchange && sudo bash deploy/status.sh
#
set -euo pipefail
REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/deploy/docker/compose.yaml"
ENV_FILE="/etc/stockexchange/stockexchange.env"
[ -f "$ENV_FILE" ] || { echo "[ERROR] нет $ENV_FILE"; exit 1; }

compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }
HOST_PORT="$(sed -n 's|^HOST_PORT=||p' "$ENV_FILE" | head -n1)"
TOKEN_VAL="$(sed -n 's|^ADMIN_TOKEN=||p' "$ENV_FILE" | head -n1)"
BASE="http://localhost:$HOST_PORT"

printf '=== Контейнер\n'
compose ps --format '{{.Name}}  {{.Status}}  {{.Image}}' 2>/dev/null || echo "    контейнер не запущен"

printf '=== Панель (порт %s)\n' "$HOST_PORT"
curl -s -o /dev/null -w '    /api/health  -> HTTP %{http_code}\n' "$BASE/api/health" || true
curl -s -H "x-auth-token: $TOKEN_VAL" "$BASE/api/effective" | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    print("    /api/effective   -> нет данных (401? проверить токен в env)")
    sys.exit()
zu = d.get("zecUsdt")
print("    ZEC-USDT: %s" % (zu if zu is not None else "-"))
best = d.get("best")
if best:
    print("    лучший маршрут: %s -> %s RUB" % (best["label"], round(best["rate"])))
else:
    print("    лучший маршрут: - (BestChange ещё не ответил)")
' || true

printf '=== Коллекторы\n'
curl -s -H "x-auth-token: $TOKEN_VAL" "$BASE/api/status" | python3 -c '
import sys, json, datetime
def ts(v):
    return datetime.datetime.fromtimestamp(v/1000).strftime("%d.%m %H:%M") if v else "-"
try:
    d = json.load(sys.stdin)
except Exception:
    print("    нет доступа"); sys.exit()
for c in d["collectors"]:
    mark = "x" if c["last_error"] else "o"
    s = c["last_error"] if c["last_error"] else "ok - " + ts(c["last_ok_ts"])
    print("    %s %s: %s" % (mark, c["name"], s))
' || true

printf '=== БД (строки)\n'
compose exec -T server node --input-type=module -e '
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DB_PATH);
for (const t of ["candles", "bc_rates", "season"]) {
  console.log("    " + t + ": " + db.prepare("SELECT COUNT(*) n FROM " + t).get().n);
}' 2>/dev/null || echo "    (сервер не отвечает)"

printf '=== Свежие ошибки (30 мин)\n'
compose logs --since 30m server 2>/dev/null | grep -i 'ERROR' | tail -5 | sed 's/^/    /' || echo "    нет"
