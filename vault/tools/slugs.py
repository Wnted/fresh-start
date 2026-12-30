"""Company job-board ids from Common Crawl's static index files -> $TMPDIR/cc/<index>-<ats>.json (page counts per slug).
Binary-searches cluster.idx with range requests, then reads only the blocks needed (seconds; the query server takes minutes). Usage: python3 slugs.py [index] [system ...]"""
import json,os,re,sys,time,zlib,urllib.request as u,urllib.parse as q,collections as c
from concurrent.futures import ThreadPoolExecutor
T=os.environ.get("TMPDIR",".")+"/cc"; os.makedirs(T,exist_ok=True)
IDX=sys.argv[1] if len(sys.argv)>1 else "CC-MAIN-2026-51"
B=f"https://data.commoncrawl.org/cc-index/collections/{IDX}/indexes/"
H=[("greenhouse","io,greenhouse,boards)/"),("greenhouse","io,greenhouse,job-boards)/"),("lever","co,lever,jobs)/"),("levereu","co,lever,eu,jobs)/"),("ashby","com,ashbyhq,jobs)/"),("workable","com,workable,apply)/"),("recruitee","com,recruitee,"),("personio","de,personio,jobs,"),("personio","com,personio,jobs,"),("pinpoint","com,pinpointhq,"),("teamtailor","com,teamtailor,"),("bamboohr","com,bamboohr,"),("gem","com,gem,jobs)/")]
SUB={"recruitee","personio","pinpoint","teamtailor","bamboohr"} # company = subdomain
if len(sys.argv)>2: H=[h for h in H if h[0] in sys.argv[2:]]
def rng(f,a,n):
    for k in range(4):
        try:
            r=u.urlopen(u.Request(B+f,headers={"User-Agent":"slug-index/1.0","Range":f"bytes={a}-{a+n-1}"}),timeout=30)
            if r.status!=206: raise Exception(f"status {r.status}")
            return r.read(),int(r.headers["Content-Range"].split("/")[1])
        except Exception as e: err=e; time.sleep(1.5*2**k)
    raise err
SIZE=rng("cluster.idx",0,10)[1]
def blocks(p):
    p=p.encode(); lo,hi=0,SIZE
    while hi-lo>60000:
        m=(lo+hi)//2; l=rng("cluster.idx",m,2000)[0].split(b"\n")[1]
        if l<p: lo=m
        else: hi=m
    L=rng("cluster.idx",max(0,lo-2000),70000)[0].split(b"\n")[1:-1]
    before=[l for l in L if l<p][-1:]; inn=[l for l in L if l.startswith(p)]
    return [l.decode().split("\t")[1:4] for l in before+inn]
def block(b): return zlib.decompress(rng(b[0],int(b[1]),int(b[2]))[0],31).decode("utf8","ignore")
S=c.defaultdict(c.Counter)
with ThreadPoolExecutor(4) as ex:
    BL=list(ex.map(blocks,[p for _,p in H]))
    print("blocks",[len(b) for b in BL])
    for (a,p),bl in zip(H,BL):
        for t in ex.map(block,bl):
            for l in t.split("\n"):
                if not l.startswith(p): continue
                if a in SUB:
                    n=l[len(p):].split(")")[0].split(",")[0].split(":")[0]
                    if re.fullmatch(r"[\w-]{2,63}",n) and n not in ("www","api","app","docs","support","help","careers"): S[a][n]+=1
                    continue
                m=re.search(r'"url": "https?://[^/]+/([^/?#"]+)([^"]*)',l)
                if not m: continue
                s=q.unquote(m[1])
                if a=="workable" and s.lower() in ("j","api","static","assets"): continue
                if s=="embed":
                    e=re.search(r"[?&]for=([\w-]+)",m[2]); s=e[1] if e else ""
                if a!="ashby": s=s.lower()
                if re.fullmatch(r"[\w .&+-]{2,80}",s) and not re.search(r"\.(txt|xml|ico|js|css|json|png)$",s): S[a][s]+=1
for a,v in S.items(): json.dump(v,open(f"{T}/{IDX}-{a}.json","w")); print(a,len(v),v.most_common(5))
