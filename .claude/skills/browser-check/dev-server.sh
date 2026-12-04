#!/usr/bin/env bash
# Start (or stop) the Vite dev server for browser checks.
#   dev-server.sh start   -> http://127.0.0.1:8080  (log: $LOG)
#   dev-server.sh stop    -> stops it and removes the .env this skill wrote
# 127.0.0.1 is deliberate: the default host binds IPv6, which the cloud
# sandbox does not have (EAFNOSUPPORT).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
LOG="${LOG:-${TMPDIR:-/tmp}/discogs-stream-dev.log}"
cd "$root"

case "${1:-start}" in
  start)
    [ -d node_modules ] || npm ci --no-audit --no-fund
    if [ ! -f .env ]; then "$here/ensure-env.sh" && touch .env.written-by-browser-check; fi
    if curl -fsS -m 2 -o /dev/null http://127.0.0.1:8080/ 2>/dev/null; then echo "already running"; exit 0; fi
    nohup npx vite --host 127.0.0.1 --port 8080 --strictPort > "$LOG" 2>&1 &
    for _ in $(seq 1 40); do
      curl -fsS -m 2 -o /dev/null http://127.0.0.1:8080/ 2>/dev/null && { echo "ready: http://127.0.0.1:8080  (log: $LOG)"; exit 0; }
      sleep 0.5
    done
    echo "dev server did not start; see $LOG" >&2; tail -20 "$LOG" >&2; exit 1 ;;
  stop)
    pkill -f "vite --host 127.0.0.1 --port 8080" 2>/dev/null || true
    if [ -f .env.written-by-browser-check ]; then rm -f .env .env.written-by-browser-check; fi
    echo "stopped" ;;
  *) echo "usage: dev-server.sh start|stop" >&2; exit 2 ;;
esac
