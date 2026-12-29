import sys;sys.path.insert(0,"/box/work/vault/actor-transcribe/src")
import json,time,feeds,audio,text,urllib.parse as q,urllib.request as u
c,t=sys.argv[1:]
r=json.loads(feeds.fetch(f"https://itunes.apple.com/search?media=podcast&country={c}&limit=8&term={q.quote(t)}"))["results"]
n,_,e=feeds.load(next(x["feedUrl"] for x in r if x.get("feedUrl")))
open(f"l-{c}","wb").write(u.urlopen(u.Request(e[0]["audioUrl"],headers={**feeds.UA,"Range":"bytes=0-6000000"}),timeout=20).read(6000000))
p,f=audio.decode(f"l-{c}",f"l-{c}.raw",300);E=audio.Engine(1);t0=time.time();w,l=E.words(p);t0=time.time()-t0;s=text.paragraphs(text.cues(w));print("##",c,n,len(s.split()),"words",l,f"{len(p)/16000/t0:.1f}x","\n",s[250:])

# usage: lang_transcribe.py fr "actualité"   transcribes the first 5 minutes of the newest episode of the first show found in that country
