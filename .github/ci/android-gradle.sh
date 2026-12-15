#!/usr/bin/env bash
# Runs Gradle for the Android app, from apps/android, with the arguments it is given.
#
# The repositories the build fetches its parts from sometimes refuse for a while: Maven Central
# answers 429 (too many requests) to a runner, or says that a Kotlin plugin does not exist while
# another job of the same run fetches it. Only then is the same command tried again, after a wait.
# Anything else (a lint finding, a failing test, a compile error) fails at once, as before.
set -uo pipefail

log="$(mktemp)"
refresh=()
for attempt in 1 2 3 4; do
    ./gradlew "$@" --console=plain "${refresh[@]}" 2>&1 | tee "$log"
    status=${PIPESTATUS[0]}
    [ "$status" -eq 0 ] && exit 0
    grep -q "was not found in any of the following sources\|Could not resolve\|Could not GET\|Could not download" "$log" || exit "$status"
    [ "$attempt" -eq 4 ] && break
    echo "Attempt $attempt could not fetch the build's parts; trying again in $((attempt * 45)) seconds."
    sleep $((attempt * 45))
    # A "does not exist" is remembered for a day; the next attempt asks again. After a 429 nothing is
    # asked again that is there already: that would only add to the requests.
    if grep -q "was not found in any of the following sources" "$log"; then refresh=(--refresh-dependencies); else refresh=(); fi
done
exit 1
