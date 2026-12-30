"""European companies with a website from Wikidata (CC0), in the format site_boards.mjs reads.
usage: python3 wikidata_sites.py <cache dir> <out.json>   ends within about 75 s; run again to fetch only the missing parts.
Kept: at least 50 employees, or no number known and founded since 1995."""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
C = dict(de=183, fr=142, gb=145, nl=55, se=34, ch=39, at=40, es=29, it=38, be=31, dk=35, no=20, fi=33, ie=27, pl=36, pt=45, ee=191, cz=213, lt=37, lv=211, lu=32, ro=218, hu=28, gr=41)
T = {"a": "wd:Q4830453", "b": "wd:Q6881511 wd:Q783794 wd:Q891723"}  # business | enterprise, company, public company
cache, out = sys.argv[1:3]; os.makedirs(cache, exist_ok=True); end = time.time() + 45; stop = []
def part(p):
    cc, t = p; f = f"{cache}/{cc}-{t}.json"
    if os.path.exists(f) or stop or time.time() > end: return
    q = ("PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT ?w ?e ?i ?x WHERE { VALUES ?t { %s } ?c wdt:P31 ?t; wdt:P17 wd:Q%d; wdt:P856 ?w. "
         "OPTIONAL { ?c wdt:P1128 ?e } OPTIONAL { ?c wdt:P571 ?i } OPTIONAL { ?c wdt:P576 ?x } }") % (T[t], C[cc])
    try:
        r = urllib.request.Request("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"}), headers={"User-Agent": "company-site-list/1.0"})
        rows = [{k: v["value"] for k, v in b.items()} for b in json.load(urllib.request.urlopen(r, timeout=30))["results"]["bindings"]]
        json.dump(rows, open(f + ".tmp", "w")); os.replace(f + ".tmp", f)
    except urllib.error.HTTPError as x:
        print(cc, t, x.code, file=sys.stderr)
        if x.code == 429: stop.append(1)
    except Exception as x: print(cc, t, x, file=sys.stderr)
P = [(c, t) for c in C for t in T]
with ThreadPoolExecutor(4) as ex: list(ex.map(part, P))
sites = {}
for cc, t in P:
    try: rows = json.load(open(f"{cache}/{cc}-{t}.json"))
    except FileNotFoundError: continue
    for b in rows:
        h = urllib.parse.urlparse(b["w"]).hostname
        if not h or "x" in b: continue
        s = sites.setdefault(h, dict(cc=cc, e=0, y=0))
        try: s["e"] = max(s["e"], float(b.get("e", 0)))
        except ValueError: pass
        if b.get("i", "")[:4].isdigit(): s["y"] = max(s["y"], int(b["i"][:4]))
keep = [dict(status="Active", website="https://" + h, team_size=s["e"] or 50, country=s["cc"]) for h, s in sites.items() if s["e"] >= 50 or (not s["e"] and s["y"] >= 1995)]
json.dump(keep, open(out, "w"))
print("missing parts", [f"{c}-{t}" for c, t in P if not os.path.exists(f"{cache}/{c}-{t}.json")], "hosts", len(sites), "kept", len(keep))
