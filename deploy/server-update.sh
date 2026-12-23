#!/usr/bin/env bash
#
# StockExchange update + cleanup: repo, apt, image, container, disk.
# Idempotent. Never touches the data volume (SQLite lives in a named volume).
#
#   cd /opt/stockexchange && sudo bash deploy/server-update.sh
#
set -euo pipefail
trap 'printf "[ERROR] %s (строка %s)\n" "$BASH_COMMAND" "$LINENO" >&2' ERR

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/deploy/docker/compose.yaml"
ENV_FILE="/etc/stockexchange/stockexchange.env"

log()  { printf '\n=== %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
die()  { printf '[ERROR] %s\n' "$*" >&2; exit 1; }

if [ "$(id -u)" -ne 0 ]; then exec sudo bash "${BASH_SOURCE[0]}" "$@"; fi
[ -f "$COMPOSE_FILE" ] || die "Нет $COMPOSE_FILE."
[ -f "$ENV_FILE" ] || die "Нет $ENV_FILE — выполните deploy/server-setup.sh."
command -v docker >/dev/null 2>&1 || die "Docker не найден."
compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }

DISK_BEFORE="$(df -h / | awk 'NR==2 {print $4 " свободно (" $5 ")"}')"
GIT_BEFORE="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"

log "Шаг 1. Репозиторий"
if [ -n "$(git -C "$REPO_ROOT" status --porcelain --untracked-files=no 2>/dev/null || true)" ]; then
  warn "Есть локальные изменения — pull пропущен, обновляем текущий checkout."
elif git -C "$REPO_ROOT" pull --ff-only -q; then
  info "Коммит: $GIT_BEFORE → $(git -C "$REPO_ROOT" rev-parse --short HEAD)"
else
  warn "git pull не прошёл — продолжаем с текущим checkout."
fi

log "Шаг 2. Системные пакеты"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get upgrade -y -qq -o DPkg::Lock::Timeout=120 && info "Пакеты обновлены." || warn "apt пропущен (сеть/lock)."
[ -f /var/run/reboot-required ] && warn "Требуется перезагрузка (/var/run/reboot-required)."

log "Шаг 3. Контейнер (pull → up)"
compose config --quiet
compose pull
compose up -d
CID="$(compose ps -q server)"; [ -n "$CID" ] || die "Контейнер не поднялся: $(compose ps)"
HEALTH="unknown"
for _ in $(seq 1 60); do
  HEALTH="$(docker inspect -f '{{.State.Health.Status}}' "$CID" 2>/dev/null || echo missing)"
  [ "$HEALTH" = "healthy" ] && break
  { [ "$HEALTH" = "exited" ] || [ "$HEALTH" = "missing" ]; } && { compose logs --tail 40 server >&2; die "Контейнер завершился."; }
  sleep 2
done
[ "$HEALTH" = "healthy" ] || die "healthcheck не прошёл (status: $HEALTH)."

HOST_PORT="$(sed -n 's|^HOST_PORT=||p' "$ENV_FILE" | head -n1)"
CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$HOST_PORT/api/health" || echo 000)"
[ "$CODE" = "200" ] || die "localhost:$HOST_PORT/api/health → HTTP $CODE."
info "health → 200, контейнер healthy."

log "Шаг 4. Очистка"
docker image prune -a -f >/dev/null 2>&1 || true
apt-get clean
journalctl --vacuum-time=7d >/dev/null 2>&1 || true

DISK_AFTER="$(df -h / | awk 'NR==2 {print $4 " свободно (" $5 ")"}')"
GIT_AFTER="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"
log "Готово"
[ "$GIT_BEFORE" != "$GIT_AFTER" ] && { info "Обновления кода:"; git -C "$REPO_ROOT" log --oneline "$GIT_BEFORE..$GIT_AFTER" | sed 's/^/      /'; } || info "Код был актуален ($GIT_AFTER)."
info "Диск: $DISK_BEFORE → $DISK_AFTER"
info "Статус: $(compose ps --format '{{.Name}}: {{.Status}}' | tr '\n' ' ')"
