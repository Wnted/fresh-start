#!/bin/bash
# Live paid tests side by side. usage: live.sh <cases file>; a line per case: name|product folder without "actor-"|budget|input json
# Needs $TMPDIR/<product> with installed node_modules (see paytest.sh). Each case gets 60 s and its own new folder.
V=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d "$TMPDIR/live.XXXX")
while IFS='|' read -r n p b i; do [ -n "$n" ] || continue; M=$TMPDIR/$p/node_modules
    sed -i "s/return this.isAtHome ? this.pricingInfo\[eventName\]?.price : 1;/return this.pricingInfo[eventName]?.price;/" "$M/apify/dist/charging.js"
    mkdir "$T/$n"; cp -r "$V/actor-$p/src" "$V/actor-$p/package.json" "$T/$n/"; ln -s "$M" "$T/$n/node_modules"
    timeout 60 bash "$V/tools/paytest.sh" "$T/$n" "$b" "$i" > "$T/$n.log" 2>&1 &
done < "$1"; wait
while IFS='|' read -r n _; do [ -n "$n" ] || continue; echo "== $n"; cat "$T/$n.log"
    cat "$T/$n"/storage/datasets/default/0*.json 2>/dev/null | jq -rs '(.[]|select(.error)|"\(.company): \(.error)"), (map(select(.id))|"jobs \(length), with place \(map(select(.location))|length), date \(map(select(.postedAt))|length), text \(map(select((.description//"")|length>200))|length)"), (.[0:2][]|if .id then [.id,.title,.company,.location,.postedAt,.department,.workplaceType,.employmentType] else [.company,.openRoles,.postedLast30Days,.rolesByTeam] end|tostring)'
done < "$1"
