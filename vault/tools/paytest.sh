#!/bin/bash
# Local pay-per-event test with real prices. usage: paytest.sh <installed actor dir> <budget usd> '<input json>' ['{"event":count already charged}']
# Install first in a temp copy: npm_config_cache=$TMPDIR/npmc npm_config_logs_dir=$TMPDIR/npml npm i --omit=optional
# Storage is kept between calls (named stores = memory); delete <dir>/storage for a fresh start.
# Restart test: KILL=<seconds> kills the run; then KEEP=1 with the counts already charged starts it again on the same dataset.
cd "$1" || exit 1
# Off-platform the SDK counts every event as $1 for the limit. Make this temp copy use the real price like the platform.
sed -i "s/return this.isAtHome ? this.pricingInfo\[eventName\]?.price : 1;/return this.pricingInfo[eventName]?.price;/" node_modules/apify/dist/charging.js
grep -q "return this.pricingInfo\[eventName\]?.price;" node_modules/apify/dist/charging.js || { echo "SDK changed: patch failed"; exit 1; }
[ -n "$KEEP" ] || rm -rf storage/datasets storage/key_value_stores/default; mkdir -p storage/key_value_stores/default; echo "$3" > storage/key_value_stores/default/INPUT.json
ev() { echo "\"$1\":{\"eventPriceUsd\":$2,\"eventTitle\":\"$1\"}"; }
export APIFY_ACTOR_PRICING_INFO="{\"pricingModel\":\"PAY_PER_EVENT\",\"pricingPerEvent\":{\"actorChargeEvents\":{$(ev apify-default-dataset-item 0),$(ev job 0.002),$(ev companies-searched 0.001),$(ev lead 0.01),$(ev carrier-check 0.005),$(ev carrier-unchanged 0.001),$(ev company-report 0.01),$(ev company-unchanged 0.002),$(ev large-site-pages 0.005)}}}"
PRE=${4:-"{}"}; export APIFY_CHARGED_ACTOR_EVENT_COUNTS="$PRE"
export ACTOR_MAX_TOTAL_CHARGE_USD=$2 ACTOR_USE_CHARGING_LOG_DATASET=1 ACTOR_TEST_PAY_PER_EVENT=1 CRAWLEE_PURGE_ON_START=0
${KILL:+timeout -s KILL $KILL} node src/main.js 2>&1 | grep -vE 'System info' | tail -4
echo "rows: $(ls storage/datasets/default 2>/dev/null | grep -vc __)"
cat storage/datasets/charging*/*.json 2>/dev/null | jq -rs '.[]|select(.eventName)|"\(.eventName) \(.chargedCount) \(.eventPriceUsd)"' | sort | uniq -c
