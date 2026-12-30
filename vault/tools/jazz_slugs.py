"""JazzHR companies from the job sitemaps its robots.txt lists (http://app.jazz.co/robots.txt) -> $TMPDIR/cc/live-jazzhr.json (jobs per company). Seconds; run before `build_index.mjs jazzhr`."""
import collections,json,os,re,time,urllib.request as u
T=os.environ.get("TMPDIR",".")+"/cc"; os.makedirs(T,exist_ok=True); C=collections.Counter()
def get(x): return u.urlopen(u.Request(x,headers={"User-Agent":"Mozilla/5.0 (compatible; CareerSiteJobs/1.0)"}),timeout=60).read().decode("utf8","ignore")
for s in re.findall(r"Sitemap: (\S+)",get("http://app.jazz.co/robots.txt")):
    C.update(re.findall(r"<loc>https?://([\w-]+)\.applytojob\.com/apply/\w+",get(s))); time.sleep(1)
json.dump(C,open(f"{T}/live-jazzhr.json","w")); print(len(C),"companies",sum(C.values()),"jobs")
