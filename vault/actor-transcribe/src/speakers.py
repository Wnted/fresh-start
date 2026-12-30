"""Who speaks when. Voice fingerprints (3D-Speaker CAM++, Apache-2.0) of short windows, grouped by likeness."""
import os, re
import numpy as np

RATE = 16000
WIN, HOP = int(1.6 * RATE), int(0.8 * RATE)
FAR = 0.55  # tuned on 8 VoxConverse recordings, checked on 8 others (tools/speakers_eval.py)
SPLIT, LEAST_SPLIT = 4.0, 80
unit = lambda x: x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9)


def windows(parts):
    out = []
    for a, b in parts:
        for i in range(max(1, int(np.ceil((b - a - WIN) / HOP)) + 1)):
            s = min(a + i * HOP, max(a, b - WIN)); out.append((s, min(b, s + WIN)))
    return out


def tree(X, far):
    """Average-linkage grouping by cosine distance (nearest-neighbour chains). Returns a group number per row."""
    n = len(X); D = 1 - X @ X.T; np.fill_diagonal(D, np.inf); size = np.ones(n); alive = np.ones(n, bool); up = np.arange(n); chain = []; left = n
    while left > 1:
        if not chain: chain = [int(alive.argmax())]
        i = chain[-1]; j = int(D[i].argmin())
        if len(chain) > 1 and D[i, chain[-2]] <= D[i, j]: j = chain[-2]
        if len(chain) < 2 or j != chain[-2]: chain.append(j); continue
        del chain[-2:]
        if D[i, j] > far:  # nearest to each other and still too different: neither will ever join a group
            for k in (i, j): D[k] = np.inf; D[:, k] = np.inf; alive[k] = False; left -= 1
            chain = []; continue
        d = (D[i] * size[i] + D[j] * size[j]) / (size[i] + size[j]); D[i] = d; D[:, i] = d; D[i, i] = np.inf
        size[i] += size[j]; D[j] = np.inf; D[:, j] = np.inf; alive[j] = False; up[j] = i; left -= 1
    def root(k):
        while up[k] != k: k = up[k]
        return k
    return np.unique([root(k) for k in range(n)], return_inverse=True)[1]


def separation(A, B):
    """How far two groups lie apart, in spreads. One person's windows split in two: up to 4.0; the most alike pairs of people: from 5.1 (AMI meetings), a little less on groups that are not found perfectly."""
    d = A.mean(0) - B.mean(0); a, b = A @ d, B @ d
    return (a.mean() - b.mean()) / max(np.sqrt((a.var() + b.var()) / 2), 1e-9)


def group(E, far=FAR, least=3.0, most=2500):
    """Fingerprints -> speaker number per window. Voices heard for under `least` seconds go to the nearest other voice.
    In long files more is needed (0.4% of the speech): an hour with two people otherwise gave 12 more voices of a few words each."""
    X = unit(np.asarray(E, dtype=np.float32)); long = 0.004 * len(X) * 0.8 > least; least = max(least, 0.004 * len(X) * 0.8); step = -(-len(X) // most); Y = X[::step]
    lab = tree(Y, far); c = np.bincount(lab); keep = [k for k in range(len(c)) if c[k] * step * 0.8 >= least] or [int(c.argmax())]
    C = unit(np.array([Y[lab == k].mean(0) for k in keep]))
    for _ in range(2):
        l = (X @ C.T).argmax(1); C = unit(np.array([X[l == k].mean(0) if (l == k).any() else C[k] for k in range(len(C))]))
    apart = lambda i, j: min((l == i).sum(), (l == j).sum()) >= LEAST_SPLIT and separation(X[l == i], X[l == j]) > SPLIT
    while len(C) > 1:
        s = C @ C.T - 9 * np.eye(len(C)); i = j = 0
        while s.max() >= 1 - 0.8 * far:
            i, j = np.unravel_index(s.argmax(), s.shape)
            if not apart(i, j): break
            s[i, j] = s[j, i] = -9; i = j = 0  # alike, but clearly two people
        if i == j: break
        C[i] = unit(C[i] * (l == i).sum() + C[j] * (l == j).sum()); C = np.delete(C, j, 0); l = (X @ C.T).argmax(1)
    while long and len(C) > 1:
        n = np.bincount((X @ C.T).argmax(1), minlength=len(C)); k = int(n.argmin())
        if n[k] * 0.8 >= least: break
        C = np.delete(C, k, 0)
    return (X @ C.T).argmax(1)


def at_most(E, count):
    """The same with a highest number of people: the two voices that are hardest to tell apart become one, until it fits. A small distance between big groups says more than one between small groups.
    Never more voices than were found: people who were missed hardly speak, and looking for them tore other voices apart (tested, see NOTES.md)."""
    X = unit(np.asarray(E, dtype=np.float32)); l = np.unique(group(E), return_inverse=True)[1]
    while l.max() + 1 > count:
        n = np.bincount(l); _, i, j = min((separation(X[l == i], X[l == j]) * min(n[i], n[j]) ** 0.5, i, j) for i in range(len(n)) for j in range(i))
        l = np.unique(np.where(l == i, j, l), return_inverse=True)[1]
    return l


def label(words, win, who):
    """Speaker per word: the nearest window, then a sentence that is mostly one voice goes to that voice. Numbered by first appearance."""
    if not words: return []
    mid = np.array([(a + b) / 2 / RATE for a, b in win]); order = mid.argsort(); mid, who = mid[order], np.asarray(who)[order]
    t = np.array([(w[0] + w[1]) / 2 for w in words]); i = np.searchsorted(mid, t).clip(1, max(1, len(mid) - 1)); i = np.minimum(i, len(mid) - 1); j = np.maximum(i - 1, 0)
    lab = [int(x) for x in np.where(np.abs(mid[j] - t) <= np.abs(mid[i] - t), who[j], who[i])]
    a = 0
    for k, w in enumerate(words):
        if k + 1 == len(words) or re.search(r'[.!?…]["”’)]?$', w[2]) or words[k + 1][0] - w[1] > 1.0:
            s = lab[a:k + 1]; top = max(set(s), key=s.count)
            if s.count(top) >= 0.7 * len(s) or len(s) < 4: lab[a:k + 1] = [top] * len(s)
            a = k + 1
    names = {}
    return [names.setdefault(x, len(names) + 1) for x in lab]


class Voices:
    def __init__(self, model, pool, cores):
        import queue, sherpa_onnx as so
        self.pool = pool; self.free = queue.Queue()
        for _ in range(cores): self.free.put(so.SpeakerEmbeddingExtractor(so.SpeakerEmbeddingExtractorConfig(model=model, num_threads=1)))

    def print(self, pcm, a, b):
        if b - a < RATE // 2: m = (a + b) // 2; a, b = max(0, m - RATE // 4), m + RATE // 4
        x = self.free.get()
        try: s = x.create_stream(); s.accept_waveform(RATE, pcm[a:b].astype(np.float32) / 32768); s.input_finished(); return x.compute(s)
        finally: self.free.put(x)

    def label(self, pcm, parts, words, count=0):
        """count = highest number of people, 0 when not known."""
        win = windows(parts)
        if not win or not words or count == 1: return [1] * len(words)
        E = list(self.pool.map(lambda w: self.print(pcm, *w), win)); return label(words, win, at_most(E, count) if count else group(E))
