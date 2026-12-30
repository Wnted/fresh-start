#!/bin/bash
# Restart test for product 4: kills the run at its first delivered rows, starts it again on the same dataset. usage: restart_jobs.sh <installed dir> '<input json>'
# Good: "duplicates: 0", no company above maxPerCompany, and the second run charges only the new rows.
V=$(cd "$(dirname "$0")" && pwd); D=$1; ds=$D/storage/datasets/default
rows() { ls "$ds" 2>/dev/null | grep -vc __; }
ids() { cat "$ds"/0*.json 2>/dev/null | jq -r 'select(.id)|.id'; }
rm -rf "$D/storage"; setsid bash "$V/paytest.sh" "$D" 1 "$2" > "$D/first.log" 2>&1 & P=$!
for _ in $(seq 250); do [ "$(rows)" -gt 0 ] && break; sleep 0.2; done; sleep 0.3
kill -9 -- -$P 2>/dev/null; wait $P 2>/dev/null
N=$(ids | wc -l); echo "delivered before the kill: $N"; ids | cut -d: -f1,2 | sort | uniq -c
S=$(date +%s); KEEP=1 timeout 60 bash "$V/paytest.sh" "$D" 1 "$2" "{\"job\":$N}"; echo "second run: $(($(date +%s)-S)) s"
ids | cut -d: -f1,2 | sort | uniq -c; echo "duplicates: $(ids | sort | uniq -d | wc -l)"
