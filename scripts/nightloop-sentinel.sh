#!/usr/bin/env bash
set -u

REPO="$HOME/CareerOS"
LOG="$REPO/logs/nightloop.log"
mkdir -p "$REPO/logs"

while true; do
  TS=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  echo "[$TS] AGENT_LOOP_TICK_nightloop" | tee -a "$LOG"

  CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://127.0.0.1:4000/jobs/discover/scrape" \
    -H "Content-Type: application/json" \
    -d '{"roles":"swe","mode":"ats"}' || echo "000")
  echo "[$TS] scrape post http=$CODE" >> "$LOG"

  for _ in $(seq 1 60); do
    sleep 5
    RUNNING=$(curl -sf "http://127.0.0.1:4000/jobs/discover/status" | python3 -c "import sys,json; print(json.load(sys.stdin).get('running', False))" 2>/dev/null || echo "False")
    if [ "$RUNNING" = "False" ]; then
      break
    fi
  done

  SCRAPE_RES=$(curl -sf "http://127.0.0.1:4000/jobs/discover/status" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('lastResult',''))" 2>/dev/null || echo "unavailable")
  RUNNER_RES=$(curl -sf "http://127.0.0.1:4000/application-assistant/autopilot/status" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('run') or {}; print(f'running={d.get(\"running\")} status={d.get(\"status\")} processed={r.get(\"processedCount\")} submitted={r.get(\"submittedCount\")}')" 2>/dev/null || echo "unavailable")
  echo "[$TS] scrape done: $SCRAPE_RES | $RUNNER_RES" | tee -a "$LOG"

  sleep 1800
done
