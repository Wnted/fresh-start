"""Restart test of product 5 without models: a stub engine, a local feed, a run killed in its 2nd episode and started again.
usage: PY=<python with apify> restart_transcribe.py [noplan]   (noplan = without the saved choice of episodes, must give 3 rows)"""
import functools, glob, http.server, json, os, shutil, subprocess, sys, tempfile, threading
R = tempfile.mkdtemp(); S = R + '/st'; W = R + '/web'; os.makedirs(W); shutil.copytree(os.path.dirname(os.path.abspath(__file__)) + '/../actor-transcribe/src', R + '/src')
open(R + '/src/audio.py', 'w').write('''import os
RATE = 10
class Bad(Exception): pass
def download(u, p): open(p, 'w').write(u)
def decode(a, b, cap): return [0] * 1200, 120
class Engine:
    n = 0
    def __init__(self, c): pass
    def words(self, pcm, lang, hint):
        Engine.n += 1
        if Engine.n == int(os.environ.get('DIE', 0)): os._exit(9)
        return [[0, 1, 'Hello.'], [1, 2, 'World.']], 'en'
''')
if 'noplan' in sys.argv:
    p = R + '/src/main.py'; s = open(p).read(); assert 'if k in plan:' in s; open(p, 'w').write(s.replace('if k in plan:', 'if False:'))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=W)); threading.Thread(target=srv.serve_forever, daemon=True).start(); U = f'http://127.0.0.1:{srv.server_port}'
def feed(n): open(W + '/f.xml', 'w').write('<rss><channel><title>T</title>' + ''.join(f'<item><guid>e{i}</guid><title>E{i}</title><pubDate>Mon, {i + 1:02} Jun 2026 10:00:00 GMT</pubDate><enclosure url="{U}/e{i}.mp3" type="audio/mpeg"/></item>' for i in range(n)) + '</channel></rss>')
ev = lambda p: dict(eventPriceUsd=p, eventTitle='x', eventDescription='x')
def run(die=0, charged=0, fresh=True):
    if fresh:
        for x in glob.glob(S + '/*/default'): shutil.rmtree(x)
    os.makedirs(S + '/key_value_stores/default', exist_ok=True); json.dump(dict(podcasts=[U + '/f.xml'], onlyNew=True, maxEpisodes=2), open(S + '/key_value_stores/default/INPUT.json', 'w'))
    env = {**os.environ, 'DIE': str(die), 'CRAWLEE_STORAGE_DIR': S, 'APIFY_LOCAL_STORAGE_DIR': S, 'CRAWLEE_PURGE_ON_START': '0', 'APIFY_PURGE_ON_START': '0', 'ACTOR_TEST_PAY_PER_EVENT': '1', 'ACTOR_MAX_TOTAL_CHARGE_USD': '5', 'APIFY_CHARGED_ACTOR_EVENT_COUNTS': json.dumps({'audio-minute': charged}),
           'APIFY_ACTOR_PRICING_INFO': json.dumps(dict(pricingModel='PAY_PER_EVENT', apifyMarginPercentage=0.2, createdAt='2026-12-29T00:00:00Z', startedAt='2026-12-29T00:00:00Z', pricingPerEvent=dict(actorChargeEvents={'audio-minute': ev(0.006), 'speaker-minute': ev(0.002), 'apify-default-dataset-item': ev(0)})))}
    r = subprocess.run([os.environ.get('PY', sys.executable), R + '/src/main.py'], env=env, capture_output=True, text=True, timeout=50)
    rows = [json.load(open(f)) for f in sorted(glob.glob(S + '/datasets/default/*.json')) if 'metadata' not in f]
    print(f'exit {r.returncode}', [x.get('error') or x['title'] for x in rows]); 
    if r.returncode not in (0, 9): print((r.stdout + r.stderr)[-1500:])
feed(1); run(); feed(6); run(die=2); run(charged=2, fresh=False); run()
shutil.rmtree(R)
