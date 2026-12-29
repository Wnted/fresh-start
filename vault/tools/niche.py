"""Per keyword: supply and 30-day users, from store.json. Usage: python3 niche.py kw1 kw2 ... (regex); -v lists top actors"""
import json,os,re,sys
d=json.load(open(os.environ.get("TMPDIR",".")+"/store.json"))
v="-v" in sys.argv
for k in [a for a in sys.argv[1:] if a!="-v"]:
    m=[x for x in d if re.search(k,(x["name"]+" "+x["title"]).lower())]
    m.sort(key=lambda x:-(x["stats"].get("totalUsers30Days") or 0))
    u=[x["stats"].get("totalUsers30Days") or 0 for x in m]
    print(f"{k:32} n={len(m):4} users30={sum(u):6} top={u[:6]}")
    if v:
        for x in m[:6]: print("     ",x["username"]+"/"+x["name"],x["stats"].get("totalUsers30Days"),x["stats"].get("totalRuns"),x["title"][:70])
