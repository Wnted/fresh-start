"""Full stops INSIDE pieces against the punctuation of the reference text (FLEURS, see wer_fleurs.py get), by the pause after them.
usage: stops_inside.py es_419 [threads]   prints right / false stops per length of pause, and real sentence ends without a stop"""
import difflib, os, re, sys, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src')); os.environ.setdefault('MODEL_DIR', os.environ['TMPDIR'] + '/asr/m')
import audio
l = sys.argv[1]; D = os.environ['TMPDIR'] + '/asr/fleurs/'; pcm = np.load(f'{D}{l}.npy'); lines = open(f'{D}{l}.txt').read().split('\n'); ref = ' '.join(lines).split()
w, lang = audio.Engine(int((sys.argv + ['2'])[2]) if len(sys.argv) > 2 else 2).words(pcm, l[:2])
n = lambda s: re.sub(r'\W', '', s).lower(); stop = lambda s: bool(re.search(r'[.!?…]["”’»)]*$', s))
ends = set(); k = 0
for s in lines: k += len(s.split()); ends.add(k - 1)
at = {}
for a, b, m in difflib.SequenceMatcher(None, [n(x[2]) for x in w], [n(x) for x in ref], autojunk=False).get_matching_blocks():
    for x in range(m): at[a + x] = b + x
right, false, show, missed = [], [], [], 0
for i in range(len(w) - 1):
    if i not in at or i + 1 not in at or at[i + 1] != at[i] + 1: continue
    r = at[i]; true = stop(ref[r]) or r in ends; gap = w[i + 1][0] - w[i][1]
    if stop(w[i][2]):
        (right if true else false).append(gap)
        if not true: show.append(f'{gap:.2f} {w[i-1][2]} {w[i][2]} | {w[i+1][2]}   (reference: {ref[r]} {ref[r+1]})')
    elif true: missed += 1
B = [-9, .1, .2, .3, .5, .8, 99]; print(l, lang, 'words', len(w), 'missed ends', missed)
for x, y in zip(B, B[1:]): print(f'  pause {x:>4} to {y:<4}: right {sum(x <= g < y for g in right):3} false {sum(x <= g < y for g in false):3}')
print('\n'.join(show[:12]))
