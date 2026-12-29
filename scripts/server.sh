#!/usr/bin/env bash
# Runs server/index.js in Docker with the settings in .env: scripts/server.sh start [port]|stop|webhook|dry-run
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=trmnl-calendar
IMAGE=trmnl-calendar-server

if [ "${1:-}" = stop ]; then exec docker rm -f "$NAME"; fi
if [ ! -f .env ]; then echo 'No .env yet: run "cp .env.sample .env" and fill it in' >&2; exit 1; fi
docker build -q -f server/Dockerfile -t "$IMAGE" . > /dev/null
run=(--volume "$PWD/.env:/env:ro")
app=("$IMAGE" node --env-file=/env server/index.js)

case "${1:-}" in
  start)
    port=${2:-5000}
    docker rm -f "$NAME" > /dev/null 2>&1 || true
    docker run -d --name "$NAME" --restart unless-stopped -p "127.0.0.1:$port:5000" "${run[@]}" "${app[@]}" server > /dev/null
    sleep 2
    # A wrong setting stops it at once, and Docker would start it over and over.
    if [ "$(docker inspect -f '{{.RestartCount}} {{.State.Running}}' "$NAME")" != '0 true' ]; then
      docker logs "$NAME" 2>&1 | tail -1 >&2
      docker rm -f "$NAME" > /dev/null
      exit 1
    fi
    echo "Running on http://localhost:$port/calendar" ;;
  webhook) exec docker run --rm "${run[@]}" "${app[@]}" webhook ;;
  dry-run) exec docker run --rm "${run[@]}" "${app[@]}" webhook --dry-run ;;
  *) echo 'Usage: scripts/server.sh start [port]|stop|webhook|dry-run' >&2; exit 1 ;;
esac
