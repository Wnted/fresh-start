"""Scan public Apify store (parallel) -> $TMPDIR/store.json. Usage: python3 store_scan.py [max]"""
import json,urllib.request as u,sys,os
from concurrent.futures import ThreadPoolExecutor
M=int(sys.argv[1]) if len(sys.argv)>1 else 12000
def g(o):
    for _ in range(3):
        try: return json.load(u.urlopen(f"https://api.apify.com/v2/store?limit=1000&offset={o}&sortBy=popularity",timeout=40))["data"]["items"]
        except Exception as e: err=e
    print("failed",o,err); return []
with ThreadPoolExecutor(4) as p: out=[x for r in p.map(g,range(0,M,1000)) for x in r]
json.dump(out,open(os.environ.get("TMPDIR",".")+"/store.json","w"));print(len(out))
