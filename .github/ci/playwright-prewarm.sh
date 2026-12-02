#!/usr/bin/env bash
# Install frontend packages, Chromium and its system libraries in the background
# while the AIO image builds, instead of serially after it.
#
#   playwright-prewarm.sh start   launch the install and return immediately
#   playwright-prewarm.sh wait    block until it finishes; fail if it failed
#
# Background processes survive between steps of one job. `wait` always prints
# the install log and propagates its exit status, so a failed install fails the
# job exactly as the former inline install did. After a successful `wait`, the
# browser smoke scripts skip their own install (KIMA_PLAYWRIGHT_READY=1).
set -euo pipefail

STATE="${RUNNER_TEMP:-/tmp}/playwright-prewarm"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

case "${1:-}" in
start)
    mkdir -p "$STATE"
    rm -f "$STATE/status"
    (
        set +e
        cd "$ROOT/frontend"
        { npm ci --no-audit --no-fund && npx playwright install --with-deps chromium; } \
            >"$STATE/log" 2>&1
        echo "$?" >"$STATE/status.tmp"
        mv "$STATE/status.tmp" "$STATE/status"
    ) &
    echo "Started background Playwright install (pid $!)"
    ;;
wait)
    deadline=$((SECONDS + ${PLAYWRIGHT_PREWARM_TIMEOUT:-900}))
    until [ -f "$STATE/status" ]; do
        if [ "$SECONDS" -ge "$deadline" ]; then
            echo "Background Playwright install did not finish in time" >&2
            tail -n 50 "$STATE/log" >&2 || true
            exit 1
        fi
        sleep 2
    done
    status="$(cat "$STATE/status")"
    tail -n 20 "$STATE/log" || true
    if [ "$status" != 0 ]; then
        echo "Background Playwright install failed (exit $status)" >&2
        cat "$STATE/log" >&2 || true
        exit "$status"
    fi
    if [ -n "${GITHUB_ENV:-}" ]; then
        echo "KIMA_PLAYWRIGHT_READY=1" >>"$GITHUB_ENV"
    fi
    echo "Playwright and Chromium ready"
    ;;
*)
    echo "usage: $0 start|wait" >&2
    exit 2
    ;;
esac
