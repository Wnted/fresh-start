"""Title phrases with many 30-day users but few sellers, from store.json. Usage: python3 gaps.py [min_users] [max_actors]"""
import json,os,re,sys,collections as c
d=json.load(open(os.environ.get("TMPDIR",".")+"/store.json"))
mu=int(sys.argv[1]) if len(sys.argv)>1 else 150; ma=int(sys.argv[2]) if len(sys.argv)>2 else 12
S=set("scraper api and for the with from to of a an in by no key data | - extractor actor all fast cheap login".split())
g=c.defaultdict(dict)
for x in d:
    w=[t for t in re.findall(r"[a-z0-9.]+",x["title"].lower()) if t not in S]
    for p in set(w)|set(map(" ".join,zip(w,w[1:]))): g[p][x["username"]+"/"+x["name"]]=x["stats"].get("totalUsers30Days") or 0
r=[(sum(v.values()),len(v),p,sorted(v.items(),key=lambda t:-t[1])[:2]) for p,v in g.items()]
seen=set()
for u,n,p,t in sorted(r,reverse=True):
    k=t[0][0]
    if u>=mu and 2<=n<=ma and k not in seen: seen.add(k); print(u,n,p,"|"," ".join(f"{a}:{b}" for a,b in t))
