#!/usr/bin/env bash
# Rounds back to back until the pacer or the clock says stop. Every round is a new chat. Usage: run.sh FOLDER (gets the work)
# Ends with 1 when something broke, so the saving computer can tell the owner.
set -uo pipefail
W=$1; U=/opt/pace/usage.json; BEGAN=$(date +%s); LIMIT=${LIMIT:-100}; MINROUND=${MINROUND:-60}; bad=0; busy=0; short=0
sudo rm -rf /opt/pace; sudo install -d -o "$(id -un)" -m 755 /opt/pace
fail() { echo "::error::$1"; bad=1; }
reading() { python3 -I "$W/system/pace.py" read $U || { sleep "${RETRY:-60}"; python3 -I "$W/system/pace.py" read $U; }; }
reading || { fail "the usage can't be read: is the key still good?"; exit 1; }
( while sleep 600; do python3 -I "$W/system/pace.py" read $U; done ) >/dev/null 2>&1 & READER=$!
trap 'pkill -P $READER 2>/dev/null; kill $READER 2>/dev/null' EXIT
round=0
while python3 -I "$W/system/pace.py" start $U; do
  room=$(( LIMIT - ( $(date +%s) - BEGAN ) / 60 )); [ "$room" -ge 10 ] || { echo "time is up for this run"; busy=1; break; }
  [ "$room" -le 45 ] || room=45
  round=$((round + 1)); from=$(date +%s)
  bash "$W/system/box.sh" make "$W" || { fail "could not build the wall"; break; }
  BOX_TOKEN=1 bash "$W/system/box.sh" in env CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1 \
    timeout -k 30 "${room}m" claude -p "Make me the most money" --model opus --setting-sources project --settings /opt/system/settings.json \
    --strict-mcp-config --allowedTools "Bash,Read,Edit,Write,Glob,Grep,WebSearch,WebFetch" --disallowedTools "Workflow,Agent,Task,ScheduleWakeup,ListAgents" \
    --output-format json > /opt/pace/round.json; code=$?
  python3 -I -c '
import json
try: r = json.load(open("/opt/pace/round.json")); print("round:", r.get("subtype"), "| turns", r.get("num_turns"), "| refused", len(r.get("permission_denials") or []), "|", str(r.get("result"))[:600])
except Exception as e: print("round gave no result:", type(e).__name__)'
  bash "$W/system/box.sh" save "$W" || { fail "could not copy the work back"; break; }
  [ $code -eq 0 ] || [ $code -eq 124 ] || { fail "round $round ended with code $code"; break; }
  if [ $(( $(date +%s) - from )) -ge "$MINROUND" ]; then short=0; else short=$((short + 1)); echo "that round was very short ($short in a row)"; fi
  [ $short -lt 3 ] || { echo "three very short rounds in a row: a break until the next run"; break; }   # else a fault would burn the usage
  reading || { fail "the usage can't be read"; break; }
done
echo "busy=$busy" >> "${GITHUB_OUTPUT:-/dev/null}"   # busy: the next run may start at once
echo "rounds: $round"; exit $bad
