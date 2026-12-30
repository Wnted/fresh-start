"""How often does joining pieces put a full stop in the middle of a sentence? Every cut is read again with 5 s on both sides:
when that text has no sentence end within 0.4 s of the cut, but the joined text has one, it is a false stop.
usage: MODEL_DIR=... [SRC=<other src folder>] false_stops.py FILE.raw LANG [TAIL]   (16 kHz samples; TAIL = seconds each piece hears after itself, 0 = none); prints pieces, cuts, false stops and speed"""
import os, re, sys, time, numpy as np
sys.path.insert(0, os.environ.get('SRC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src'))
import audio
R = audio.RATE; f, lang = sys.argv[1:3]; T = float((sys.argv[3:] or [2])[0]); pcm = np.memmap(f, dtype=np.int16, mode='r'); parts = audio.speech(pcm); e = audio.Engine(1); size = audio.SHORT.get(lang, 24)
stop = lambda w: re.search(r'[.!?…]["”’)]?$', w[2])
cs = audio.chunks(audio.shorten(pcm, parts, size), len(pcm), size, short=min(8, size * 2 // 3)); t = time.time(); both = [e.piece(pcm, cs, k, T) if T else (e.read(pcm, *cs[k]), []) for k in range(len(cs))]; res = [x for x, _ in both]; [audio.seam(x, z, y) for (x, z), y in zip(both, res[1:])]; t = time.time() - t; false = n = 0; ex = []
for (a, b), (c, d), x, y in zip(cs, cs[1:], res, res[1:]):
    if not x or not y or c - b > 2 * R: continue
    n += 1; m = (b + c) / 2 / R; w = e.read(pcm, max(0, int((m - 5) * R)), min(len(pcm), int((m + 5) * R)))
    if stop(x[-1]) and not any(stop(k) and abs(k[1] - x[-1][1]) < 0.8 for k in w): false += 1; ex.append(f'{x[-1][2]} | {y[0][2]}')
slid = sum(audio.language(' '.join(k[2] for k in w)) == 'en' for w in res) if lang != 'en' else 0
up = sum(bool(x and y and not stop(x[-1]) and y[0][2][:1].isupper()) for x, y in zip(res, res[1:]))
print(os.path.basename(f), T, f'pieces {len(cs)}, cuts {n}, false stops {false}, capitals after no stop {up}, slid {slid}, words {sum(map(len, res))}, {len(pcm)/R/t:.1f}x', '; '.join(ex[:6]))
