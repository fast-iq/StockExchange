#!/usr/bin/env bash
#
# StockExchange server setup: Docker + firewall + host env file + container.
#
# Run from a repository checkout on a Debian/Ubuntu VPS:
#
#   git clone https://github.com/fast-iq/StockExchange.git /opt/stockexchange
#   cd /opt/stockexchange && sudo bash deploy/server-setup.sh
#
# Idempotent: an existing env file is kept (default answer "n"); firewall
# rules are only added, never removed. Russian prompts, English identifiers.
#
set -euo pipefail
trap 'printf "[ERROR] %s (строка %s)\n" "$BASH_COMMAND" "$LINENO" >&2' ERR

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/deploy/docker/compose.yaml"
ENV_DIR="/etc/stockexchange"
ENV_FILE="$ENV_DIR/stockexchange.env"
IMAGE="ghcr.io/fast-iq/stockexchange"

log()  { printf '\n=== %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
die()  { printf '[ERROR] %s\n' "$*" >&2; exit 1; }

ask() {
  # ask VAR "вопрос" "по умолчанию"
  local __var="$1" __prompt="$2" __default="${3-}" __reply=""
  if [ -n "$__default" ]; then printf '%s [%s]: ' "$__prompt" "$__default"; else printf '%s: ' "$__prompt"; fi
  IFS= read -r __reply || true
  [ -z "$__reply" ] && __reply="$__default"
  printf -v "$__var" '%s' "$__reply"
}

# ---------------------------------------------------------------- 0. preflight
if [ "$(id -u)" -ne 0 ]; then exec sudo bash "${BASH_SOURCE[0]}" "$@"; fi
[ -r /etc/os-release ] || die "Не найден /etc/os-release."
# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in debian|ubuntu) ;; *) die "Поддерживаются Debian/Ubuntu (обнаружено: ${ID:-unknown}).";; esac
[ -f "$COMPOSE_FILE" ] || die "Не найден $COMPOSE_FILE — запускайте из клона репозитория."

# ---------------------------------------------------------------- 1. packages
log "Шаг 1. Пакеты"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq || warn "apt-get update не прошёл — продолжаем по кэшу."
apt-get install -y -qq -o DPkg::Lock::Timeout=120 git curl openssl ca-certificates ufw || die "Не удалось установить пакеты."
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  ask DOCKER_INSTALL "Docker с compose-плагином не установлен. Установить (get.docker.com)?" "y"
  case "$DOCKER_INSTALL" in
    [yYдД]*) curl -fsSL https://get.docker.com | sh ;;
    *) die "Docker нужен для контейнера — установите и повторите." ;;
  esac
fi
docker compose version >/dev/null 2>&1 || die "Docker Compose не работает после установки."

# ---------------------------------------------------------------- 2. env file
log "Шаг 2. Host env-файл ($ENV_FILE)"
OLD_HOST_PORT=""; OLD_TOKEN=""; OLD_BIND=""
if [ -f "$ENV_FILE" ]; then
  OLD_HOST_PORT="$(sed -n 's|^HOST_PORT=||p' "$ENV_FILE" | head -n1)"
  OLD_TOKEN="$(sed -n 's|^ADMIN_TOKEN=||p' "$ENV_FILE" | head -n1)"
  OLD_BIND="$(sed -n 's|^BIND_ADDR=||p' "$ENV_FILE" | head -n1)"
fi
if [ -n "$OLD_TOKEN" ]; then
  info "Существующий env-файл найден, оставляем как есть (перезапись не требуется)."
else
  ask HOST_PORT "Публичный порт панели" "${OLD_HOST_PORT:-8082}"
  [[ "$HOST_PORT" =~ ^[0-9]+$ ]] || die "Некорректный порт: $HOST_PORT"
  if ss -tln | grep -q ":$HOST_PORT "; then die "Порт $HOST_PORT уже занят — выберите другой."; fi
  install -d -m 700 "$ENV_DIR"
  TMP_ENV="$(mktemp)"
  {
    printf 'ADMIN_TOKEN=%s\n' "$(openssl rand -hex 24)"
    printf 'BIND_ADDR=%s\n' "${OLD_BIND:-0.0.0.0}"
    printf 'HOST_PORT=%s\n' "$HOST_PORT"
  } >"$TMP_ENV"
  install -m 600 "$TMP_ENV" "$ENV_FILE"; rm -f "$TMP_ENV"
  info "Записан $ENV_FILE (600)."
  TOKEN="$(sed -n 's|^ADMIN_TOKEN=||p' "$ENV_FILE")"
  info "Токен панели: $TOKEN"
  info "СОХРАНИТЕ его: понадобится в «Настройках» веб-панели (x-auth-token)."
fi
HOST_PORT="$(sed -n 's|^HOST_PORT=||p' "$ENV_FILE" | head -n1)"
[ -n "$HOST_PORT" ] || die "В $ENV_FILE нет HOST_PORT."

# ---------------------------------------------------------------- 3. firewall
log "Шаг 3. Firewall (ufw) — добавляем правила, ничего не снимаем"
SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}' || true)"; [ -n "$SSH_PORT" ] || SSH_PORT=22
ufw allow "${SSH_PORT}/tcp" >/dev/null
ufw allow "${HOST_PORT}/tcp" >/dev/null
if ufw status | grep -q "Status: active"; then
  info "ufw активен, правила обновлены."
else
  ask UFW_ENABLE "ufw выключен. Включить сейчас (SSH $SSH_PORT, панель $HOST_PORT)?" "n"
  case "$UFW_ENABLE" in [yYдД]*) ufw --force enable;; *) info "ufw остаётся выключен.";; esac
fi

# ---------------------------------------------------------------- 4. image check
log "Шаг 4. Доступность образа GHCR"
TOKEN_IMG="$(curl -fsS "https://ghcr.io/token?scope=repository:${IMAGE#ghcr.io/}:pull&service=ghcr.io" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')"
CODE="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN_IMG" \
  -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' \
  "https://ghcr.io/v2/${IMAGE#ghcr.io/}/manifests/latest" || true)"
case "$CODE" in
  200) info "$IMAGE:latest — доступен." ;;
  401) die "$IMAGE приватный: GitHub → пакет → Package settings → Change visibility → Public." ;;
  *)   die "$IMAGE: реестр ответил HTTP $CODE (ждём зелёный workflow «Publish image» на main)." ;;
esac

# ---------------------------------------------------------------- 5. run
compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }
log "Шаг 5. Запуск контейнера"
compose config --quiet
compose pull
compose up -d
CID="$(compose ps -q server)"; [ -n "$CID" ] || die "Контейнер не запустился: $(compose ps)"
HEALTH="unknown"
for _ in $(seq 1 60); do
  HEALTH="$(docker inspect -f '{{.State.Health.Status}}' "$CID" 2>/dev/null || echo missing)"
  [ "$HEALTH" = "healthy" ] && break
  { [ "$HEALTH" = "exited" ] || [ "$HEALTH" = "missing" ]; } && { compose logs --tail 40 server >&2; die "Контейнер завершился."; }
  sleep 2
done
[ "$HEALTH" = "healthy" ] || die "healthcheck не прошёл за 120 с (status: $HEALTH)."
CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$HOST_PORT/api/health" || echo 000)"
[ "$CODE" = "200" ] || die "localhost:$HOST_PORT/api/health → HTTP $CODE."
info "API healthy, /api/health → 200."

# ---------------------------------------------------------------- 6. done
PUB_IP="$(curl -4 -s --max-time 5 https://api.ipify.org || echo ВАШ-IP)"
log "Готово"
info "Панель:  http://$PUB_IP:$HOST_PORT  (токен — в «Настройках»; значение в $ENV_FILE)"
info "Логи:    docker compose --env-file $ENV_FILE -f $COMPOSE_FILE logs -f server"
info "Статус:  sudo bash deploy/status.sh"
info "Обновка: sudo bash deploy/server-update.sh"
info "BestChange заполнится за 1-2 минуты (первый опрос ~15 с после старта)."
