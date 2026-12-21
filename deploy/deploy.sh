#!/usr/bin/env bash
set -euo pipefail

: "${DEPLOY_SHA:?DEPLOY_SHA must be set by the workflow}"
BASE=/opt/short-video-board
RELEASE="$BASE/releases/$DEPLOY_SHA"
CURRENT="$BASE/current"
DATA=/var/lib/short-video-board
UNIT=short-video-board
PREVIOUS=""

if ! id short-video-board >/dev/null 2>&1; then
  useradd --system --home-dir "$BASE" --shell /usr/sbin/nologin short-video-board
fi
install -d -o root -g root -m 0755 "$BASE"
if [[ -L "$CURRENT" ]]; then
  PREVIOUS=$(readlink -f "$CURRENT")
fi

install -d -m 0755 "$BASE/releases" "$DATA"
if [[ ! -d "$RELEASE" ]]; then
  mv "$BASE/incoming/$DEPLOY_SHA" "$RELEASE"
fi
install -m 0644 "$RELEASE/deploy/short-video-board.service" /etc/systemd/system/short-video-board.service
systemctl daemon-reload

if [[ ! -f "$DATA/projects.json" ]]; then
  printf '[]\n' > "$DATA/projects.json"
  chown short-video-board:short-video-board "$DATA/projects.json"
fi
chown -R short-video-board:short-video-board "$DATA"
ln -sfn "$RELEASE" "$BASE/current.next"
mv -Tf "$BASE/current.next" "$CURRENT"

rollback() {
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
    ln -sfn "$PREVIOUS" "$BASE/current.rollback"
    mv -Tf "$BASE/current.rollback" "$CURRENT"
    systemctl restart "$UNIT" || true
  fi
}

if ! systemctl restart "$UNIT"; then
  rollback
  exit 1
fi

for attempt in {1..12}; do
  if curl --fail --silent --show-error http://127.0.0.1:3000/api/v1/health >/dev/null; then
    exit 0
  fi
  sleep 2
done

rollback
echo "Deployment health check failed; previous release restored when available." >&2
exit 1
