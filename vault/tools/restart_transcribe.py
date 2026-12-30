"""Restart test of product 5 without models: a stub engine, a local feed, a run killed in its 2nd episode and started again.
usage: PY=<python with apify> restart_transcribe.py [noplan]   (noplan = without the saved choice of episodes, must give 3 rows)
The four parts run side by side, each in its own folder; one alone: only-new, total, since or dataset."""
import functools, glob, http.server, json, os, shutil, subprocess, sys, tempfile, threading
PARTS = ['only-new', 'total', 'since', 'dataset']; part = next((x for x in sys.argv[1:] if x in PARTS), None)
if not part:
    ps = [subprocess.Popen([sys.executable, __file__, x, *sys.argv[1:]], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for x in (PARTS[:1] if 'noplan' in sys.argv else PARTS)]
    for p in ps: print(p.communicate()[0], end='')
    sys.exit(max(p.returncode for p in ps))
R = tempfile.mkdtemp(); S = R + '/st'; W = R + '/web'; os.makedirs(W); shutil.copytree(os.path.dirname(os.path.abspath(__file__)) + '/../actor-transcribe/src', R + '/src')
open(R + '/src/audio.py', 'w').write('''import os
RATE = 10
class Bad(Exception): pass
def download(u, p): open(p, 'w').write(u)
def decode(a, b, cap): return [0] * 10 * min(120, cap or 120), 120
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
def run(die=0, charged=0, fresh=True, rows=None, **more):
    if fresh:
        for x in glob.glob(S + '/*/default'): shutil.rmtree(x)
    os.makedirs(S + '/key_value_stores/default', exist_ok=True); json.dump({**dict(podcasts=[U + '/f.xml'], onlyNew=True, maxEpisodes=2), **more}, open(S + '/key_value_stores/default/INPUT.json', 'w'))
    if rows is not None:
        d = S + '/datasets/scraped'; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
        for i, x in enumerate(rows): json.dump(x, open(f'{d}/{i + 1:09}.json', 'w'))
        t = '2026-12-30T00:00:00+00:00'; json.dump(dict(id='scraped', name='scraped', accessed_at=t, created_at=t, modified_at=t, item_count=len(rows)), open(d + '/__metadata__.json', 'w'))
    env = {**os.environ, 'DIE': str(die), 'CRAWLEE_STORAGE_DIR': S, 'APIFY_LOCAL_STORAGE_DIR': S, 'CRAWLEE_PURGE_ON_START': '0', 'APIFY_PURGE_ON_START': '0', 'ACTOR_TEST_PAY_PER_EVENT': '1', 'ACTOR_MAX_TOTAL_CHARGE_USD': '5', 'APIFY_CHARGED_ACTOR_EVENT_COUNTS': json.dumps({'audio-minute': charged}),
           'APIFY_ACTOR_PRICING_INFO': json.dumps(dict(pricingModel='PAY_PER_EVENT', apifyMarginPercentage=0.2, createdAt='2026-12-29T00:00:00Z', startedAt='2026-12-29T00:00:00Z', pricingPerEvent=dict(actorChargeEvents={'audio-minute': ev(0.006), 'speaker-minute': ev(0.002), 'apify-default-dataset-item': ev(0)})))}
    r = subprocess.run([os.environ.get('PY', sys.executable), R + '/src/main.py'], env=env, capture_output=True, text=True, timeout=50)
    rows = [json.load(open(f)) for f in sorted(glob.glob(S + '/datasets/default/*.json')) if 'metadata' not in f]
    print(f'exit {r.returncode}', [x.get('error') or (x['title'], x['transcribedSeconds'], x['complete']) for x in rows]); 
    if r.returncode not in (0, 9): print((r.stdout + r.stderr)[-1500:])
feed(6)
post = lambda i, sig: dict(url=f'https://www.instagram.com/p/{i}/', caption=f'Post {i}', videoUrl=f'{U}/{i}.mp4?sig={sig}')
if part == 'only-new':
    print('-- only new: E0; then E5 and a stop; E5, E4; E3, E2'); feed(1); run(); feed(6); run(die=2); run(charged=2, fresh=False); run()
if part == 'total':
    t = dict(onlyNew=False, maxEpisodes=5, maxTotalMinutes=3)
    print('-- 3 minutes in total: 2 files, the second cut at 1 minute; then the same with a stop in the 2nd file'); run(**t); run(**t, die=2); run(**t, charged=2, fresh=False)
if part == 'since':
    print('-- since 4 June: E3 to E5; then an unreadable date (exit 1)'); run(onlyNew=False, maxEpisodes=9, publishedSince='2026-06-04'); run(publishedSince='soon')
if part == 'dataset':
    d = dict(podcasts=[], dataset='scraped')
    print('-- dataset: 2 rows; only the new post 3 (new signatures); a stop and restart (4, 5); no files; an unknown dataset')
    run(**d, rows=[post(1, 'a'), post(2, 'a'), dict(url='https://a.org')]); run(**d, rows=[post(1, 'b'), post(2, 'b'), post(3, 'b')])
    run(**d, rows=[post(4, 'c'), post(5, 'c')], die=2); run(**d, charged=2, fresh=False); run(**d, rows=[{'url': 'https://a.org'}]); run(podcasts=[], dataset='nothing')
shutil.rmtree(R)
