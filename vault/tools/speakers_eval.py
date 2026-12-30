"""Speaker error of actor-transcribe on cached fingerprints: v*.npz + v*.rttm in $TMPDIR/asr/dl/data (VoxConverse, first 10 minutes each).
usage: speakers_eval.py [far] [known]   (known = the real number of speakers is given as the maximum)
npz: win, sp (samples), E (fingerprints), L (seconds). Prints the share of speech given to the wrong speaker."""
import glob, os, sys, time, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src'))
import speakers as S
D = os.environ['TMPDIR'] + '/asr/dl/data/'; known = 'known' in sys.argv; num = [x for x in sys.argv[1:] if x != 'known']; far = float(num[0]) if num else S.FAR; tot = []
for f in sorted(glob.glob(D + 'v*.npz'), key=lambda f: int(os.path.basename(f)[1:-4])):
    m = os.path.basename(f)[:-4]; z = np.load(f); L = float(z['L']); n = int(L * 100)
    ref = [(float(q[3]), float(q[3]) + float(q[4]), q[7]) for q in map(str.split, open(D + m + '.rttm')) if float(q[3]) < L]
    names = sorted({r[2] for r in ref}); R = np.zeros((len(names), n), bool); t = time.time(); l = S.at_most(z['E'], len(names)) if known else S.group(z['E'], far); t = time.time() - t
    for a, b, k in ref: R[names.index(k), int(a * 100):int(b * 100)] = 1
    mid = z['win'].mean(1) / 160; H = np.full(n, -1)
    for a, b in z['sp']: x = np.arange(a // 160, min(n, b // 160)); H[x] = l[np.abs(mid[None] - x[:, None]).argmin(1)] if len(x) else -1
    ok = (R.sum(0) == 1) & (H >= 0); M = np.array([[(R[r] & (H == h) & ok).sum() for h in range(l.max() + 1)] for r in range(len(names))]); c = 0; P = M.copy()
    while P.max() > 0: i, j = np.unravel_index(P.argmax(), P.shape); c += P[i, j]; P[i] = 0; P[:, j] = 0
    e = 1 - c / ok.sum(); tot.append(e); print(m, f'wrong {e:.1%} speakers {len(names)} found {l.max() + 1} ({t:.1f}s)')
print(f'mean {np.mean(tot):.1%}, held-out (odd) {np.mean(tot[1::2]):.1%}')
