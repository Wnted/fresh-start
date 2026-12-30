"""False full stops at the cuts between pieces, judged by the punctuation of the reference text (FLEURS, see wer_fleurs.py get).
usage: MODEL_DIR=... stops_truth.py es_419 [BEFORE AFTER ...]   seconds of sound around a cut that are read again, several pairs possible.
Prints per variant: false stops left / cuts inside a sentence, right stops lost / cuts at a sentence end, wrong capitals, and the extra sound read."""
import difflib, os, re, sys, time, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src'))
import audio
from text import rejoin
R = audio.RATE; l = sys.argv[1]; lang = l[:2]; D = os.environ['TMPDIR'] + '/asr/fleurs/'; pcm = np.load(f'{D}{l}.npy'); ref = open(f'{D}{l}.txt').read().split()
size = audio.SHORT.get(lang, 24); e = audio.Engine(4); cs = audio.chunks(audio.shorten(pcm, audio.speech(pcm), size), len(pcm), size, short=min(8, size * 2 // 3))
t = time.time(); base = list(e.pool.map(lambda c: e.read(pcm, *c), cs)); t0 = time.time() - t
n = lambda s: re.sub(r'\W', '', s).lower(); stop = lambda s: bool(re.search(r'[.!?…]["”’»)]*$', s))
flat = [(i, j) for i, w in enumerate(base) for j in range(len(w))]; hyp = [n(base[i][j][2]) for i, j in flat]; at = {}
lines = open(f'{D}{l}.txt').read().split('\n'); ends = set(); k = 0
for s in lines: k += len(s.split()); ends.add(k - 1)
for a, b, m in difflib.SequenceMatcher(None, hyp, [n(x) for x in ref], autojunk=False).get_matching_blocks():
    for x in range(m): at[flat[a + x]] = b + x
cuts = []
for i, (x, y) in enumerate(zip(base, base[1:])):
    if x and y and (i, len(x) - 1) in at: r = at[(i, len(x) - 1)]; cuts.append((i, stop(ref[r]) or r in ends, ref[r + 1][:1].isupper() if r + 1 < len(ref) else True))
def show(name, res, sec):
    f = sum(stop(res[i][-1][2]) for i, end, _ in cuts if not end); lost = sum(not stop(res[i][-1][2]) for i, end, _ in cuts if end)
    cap = sum(res[i + 1][0][2][:1].isupper() for i, end, up in cuts if not end and not up)
    print(f'{l} {name}: false stops {f}/{sum(not c[1] for c in cuts)}, right stops lost {lost}/{sum(c[1] for c in cuts)}, wrong capitals {cap}, extra sound {sec / (len(pcm) / R):.0%}', flush=True)
copy = lambda: [[list(w) for w in p] for p in base]
r = copy(); [rejoin(a, b, lang) for a, b in zip(r, r[1:])]; show('now', r, 0)
for B, A in zip(*[iter(map(float, sys.argv[2:]))] * 2):
    r = copy(); todo = [i for i in range(len(r) - 1) if e.doubt(cs, r, i)]; t = time.time(); list(e.pool.map(lambda i: e.mend(pcm, cs, r, i, B, A), todo)); t = time.time() - t
    [rejoin(a, b, lang) for a, b in zip(r, r[1:])]; show(f'{B}+{A}', r, len(todo) * (A + B)); print(f'   read again {len(todo)} of {len(cs)} cuts, time +{t / t0:.0%}')
