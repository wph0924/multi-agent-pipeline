#!/usr/bin/env bash
set -euo pipefail

: "${DEPLOY_SHA:?DEPLOY_SHA must be set by the workflow}"
BASE=/opt/short-video-board
RELEASE="$BASE/releases/$DEPLOY_SHA"
CURRENT="$BASE/current"
DATA=/var/lib/short-video-board
PIDFILE="$BASE/service.pid"
LOGFILE="$BASE/service.log"
PREVIOUS=""

mkdir -p "$BASE/releases" "$DATA"
if [[ -L "$CURRENT" ]]; then
  PREVIOUS=$(readlink -f "$CURRENT")
fi

if [[ ! -d "$RELEASE" ]]; then
  mv "$BASE/incoming/$DEPLOY_SHA" "$RELEASE"
fi

if [[ ! -f "$DATA/projects.json" ]]; then
  printf '[]\n' > "$DATA/projects.json"
fi

stop_service() {
  if [[ -f "$PIDFILE" ]]; then
    local pid
    pid=$(cat "$PIDFILE")
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid"
      for _ in {1..10}; do
        kill -0 "$pid" 2>/dev/null || break
        sleep 1
      done
      if kill -0 "$pid" 2>/dev/null; then kill -9 "$pid" || true; fi
    fi
    rm -f "$PIDFILE"
  fi
}

start_service() {
  local release=$1
  cd "$release"
  PORT=3000 DATA_DIR="$DATA" nohup node "$release/backend/server.js" >>"$LOGFILE" 2>&1 </dev/null &
  echo "$!" > "$PIDFILE"
}

health_check() {
  for _ in {1..12}; do
    if curl --fail --silent http://127.0.0.1:3000/api/v1/health >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

ln -sfn "$RELEASE" "$BASE/current.next"
mv -Tf "$BASE/current.next" "$CURRENT"
stop_service
start_service "$RELEASE"
if health_check; then
  exit 0
fi

echo "Deployment health check failed; restoring previous release." >&2
stop_service
if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
  ln -sfn "$PREVIOUS" "$BASE/current.rollback"
  mv -Tf "$BASE/current.rollback" "$CURRENT"
  start_service "$PREVIOUS"
  health_check || echo "Previous release did not pass health check." >&2
else
  rm -f "$CURRENT"
fi
exit 1
