"""Local pay-per-event run: paytest.py <dir> <budget> <input json>. Keeps storage between calls."""
import json,os,subprocess,sys,glob,resource
d,b,i=sys.argv[1:]; S=os.path.abspath(d); os.makedirs(S+"/key_value_stores/default",exist_ok=True)
open(S+"/key_value_stores/default/INPUT.json","w").write(i)
T=os.environ["TMPDIR"]+"/asr"
ev=lambda p:{"eventPriceUsd":p,"eventTitle":"x","eventDescription":"x"}
env={**os.environ,"MODEL_DIR":T+"/m","CRAWLEE_STORAGE_DIR":S,"APIFY_LOCAL_STORAGE_DIR":S,"CRAWLEE_PURGE_ON_START":"0","APIFY_PURGE_ON_START":"0","ACTOR_TEST_PAY_PER_EVENT":"1","ACTOR_USE_CHARGING_LOG_DATASET":"1","ACTOR_MAX_TOTAL_CHARGE_USD":b,
"APIFY_ACTOR_PRICING_INFO":json.dumps({"pricingModel":"PAY_PER_EVENT","apifyMarginPercentage":0.2,"createdAt":"2026-12-29T00:00:00Z","startedAt":"2026-12-29T00:00:00Z","pricingPerEvent":{"actorChargeEvents":{"audio-minute":ev(0.006),"speaker-minute":ev(0.002),"apify-default-dataset-item":ev(0)}}}),"APIFY_CHARGED_ACTOR_EVENT_COUNTS":"{\"audio-minute\":0}"}
r=subprocess.run([os.environ.get("PY",T+"/v/bin/python"),"/box/work/vault/actor-transcribe/src/main.py"],env=env,capture_output=True,text=True,timeout=int(os.environ.get("T",55))); print("memory MB",resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss//1024); print((r.stdout+r.stderr)[-1500:])
for f in sorted(glob.glob(S+"/datasets/*/*.json")):
    if "metadata" in f: continue
    x=json.load(open(f)); print(f[len(S):],{k:(v if len(str(v))<90 else str(v)[:60]+"…") for k,v in x.items()})
