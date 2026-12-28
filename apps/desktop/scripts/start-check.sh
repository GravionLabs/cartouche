#!/usr/bin/env bash
# Starts the built desktop app with a diagram, without a display, and fails unless the app says that it
# has shown this diagram and ends with 0 (docs/desktop.md, "The check of the start"). Home, settings,
# session bus and display are its own, so nothing of the user who runs it is read or changed.
# Usage: start-check.sh <app> <diagram>; CARTOUCHE_START_CHECK_LIMIT is the time limit in seconds.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: start-check.sh <app> <diagram>" >&2
  exit 2
fi
app=$(realpath -e -- "$1")
diagram=$(realpath -e -- "$2")
limit=${CARTOUCHE_START_CHECK_LIMIT:-60}

own=$(mktemp -d)
# A process of the web view may still write into its cache for a moment after the app has ended. What
# cannot be removed stays; it does not change what the check says.
cleanup() {
  for _ in 1 2 3 4 5; do
    rm -rf "$own" 2>/dev/null && return 0
    sleep 1
  done
  echo "Not removed: $own" >&2
}
trap cleanup EXIT
mkdir -m 700 "$own/home" "$own/runtime" "$own/tmp"
result=$own/result
output=$own/output

# A bus that starts no service: the portals and the like of the system are not needed, and would mount
# file systems in these folders.
cat >"$own/bus.conf" <<BUS
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir=$own/runtime</listen>
  <policy context="default">
    <allow send_destination="*" eavesdrop="true"/>
    <allow eavesdrop="true"/>
    <allow own="*"/>
  </policy>
</busconfig>
BUS

# The limit is on the app alone, so that xvfb-run and the bus end their own parts after it.
status=0
env -u WAYLAND_DISPLAY -u XAUTHORITY \
  HOME="$own/home" \
  XDG_CONFIG_HOME="$own/home/config" \
  XDG_DATA_HOME="$own/home/data" \
  XDG_CACHE_HOME="$own/home/cache" \
  XDG_STATE_HOME="$own/home/state" \
  XDG_RUNTIME_DIR="$own/runtime" \
  TMPDIR="$own/tmp" \
  GDK_BACKEND=x11 \
  GSETTINGS_BACKEND=memory \
  NO_AT_BRIDGE=1 \
  CARTOUCHE_START_CHECK="$result" \
  dbus-run-session --config-file="$own/bus.conf" -- xvfb-run --auto-servernum \
  timeout --kill-after=10 "$limit" "$app" "$diagram" >"$output" 2>&1 </dev/null || status=$?

echo "--- output of the app ---"
cat "$output"
echo "--- end of the output ---"

if [[ $status -eq 124 || $status -eq 137 ]]; then
  echo "The app did not end within $limit s." >&2
  exit 1
fi
if [[ $status -ne 0 ]]; then
  echo "The app ended with $status." >&2
  exit 1
fi
if [[ ! -f $result ]]; then
  echo "The app ended without saying that it has shown a diagram." >&2
  exit 1
fi
if [[ $(<"$result") != "$diagram" ]]; then
  echo "The app says that it has shown $(<"$result"), not $diagram." >&2
  exit 1
fi
echo "The app has shown $diagram."
