"""Audio file -> words with times, on the CPU. Models: NVIDIA Parakeet TDT 0.6B v3, and Canary 180M Flash to repair passages (both CC-BY-4.0), through sherpa-onnx."""
import collections, os, re, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import sherpa_onnx as so
from feeds import UA, filename
from speakers import Voices
from text import foreign, language, rejoin, script, seam, spread, to_words

RATE = 16000
MODEL = os.environ.get('MODEL_DIR', '/model')
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')


class Bad(Exception):
    """A problem with the file that the user should read."""


def download(url, path, limit=3_000_000_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
        if re.match(r'text/html|application/json', r.headers.get('Content-Type') or ''):
            raise Bad('This link opens a web page, not an audio or video file. Use the direct link to the file. A Google Drive or Dropbox file must be shared with anyone who has the link')
        n = 0
        with open(path, 'wb') as f:
            while b := r.read(1 << 20):
                n += len(b)
                if n > limit: raise Bad('The file is larger than 3 GB')
                f.write(b)
        want = r.headers.get('Content-Length')
        if want and n < int(want): raise OSError('the download broke off')
        return filename(r.headers.get('Content-Disposition'))


def decode(path, raw, max_seconds=None):
    """Any audio or video -> 16 kHz mono samples on disk. Returns (samples, seconds of the whole file or None)."""
    cmd = [FFMPEG, '-nostdin', '-hide_banner', '-y', '-protocol_whitelist', 'file,pipe', '-i', path, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', str(RATE), *(['-t', str(max_seconds)] if max_seconds else []), '-f', 's16le', raw]
    p = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
    if p.returncode or not os.path.exists(raw) or os.path.getsize(raw) < RATE // 5:
        raise Bad('The file has no sound track' if 'matches no streams' in p.stderr else 'The file is not a readable audio or video file')
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', p.stderr)
    return np.memmap(raw, dtype=np.int16, mode='r'), (int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])) if m else None


def louder(pcm, target=1500, most=60, step=RATE // 10, reach=20):
    """The sound with quiet passages amplified, by the loudest moments within two seconds. Loud parts stay as they are."""
    k = -(-len(pcm) // step); level = np.array([np.sqrt((pcm[i * step:(i + 1) * step].astype(np.float32) ** 2).mean()) for i in range(k)])
    near = np.lib.stride_tricks.sliding_window_view(np.pad(level, reach), 2 * reach + 1)
    g = np.clip(target / np.maximum(np.partition(near, -4, axis=1)[:, -4], 1), 1, most)
    return np.clip(pcm * np.interp(np.arange(len(pcm)), (np.arange(k) + 0.5) * step, g), -32768, 32767).astype(np.int16)


def detect(pcm):
    c = so.VadModelConfig(); c.sample_rate = RATE; c.silero_vad.model = f'{MODEL}/vad.onnx'
    c.silero_vad.threshold = 0.4; c.silero_vad.min_silence_duration = 0.3; c.silero_vad.min_speech_duration = 0.1; c.silero_vad.max_speech_duration = 18
    v = so.VoiceActivityDetector(c, buffer_size_in_seconds=60); out = []
    def take():
        while not v.empty(): out.append((v.front.start, v.front.start + len(v.front.samples))); v.pop()
    for i in range(0, len(pcm), 512):
        v.accept_waveform(pcm[i:i + 512].astype(np.float32) / 32768); take()
    v.flush(); take()
    return out


def speech(pcm, longest=300):
    """Speech parts as (start, end) in samples. The detector misses speakers who are far quieter than the one before, so the gaps are listened to again, amplified."""
    parts = detect(pcm); out = list(parts); at = 0
    for a, b in [*parts, (len(pcm), len(pcm))]:
        while a - at > RATE:
            end = min(a, at + longest * RATE); x = pcm[at:end]
            if np.abs(x[::7].astype(np.int32)).max() > 8: out += [(at + p, min(at + q, end)) for p, q in detect(louder(x)) if q - p > 0.8 * RATE]
            at = end
        at = max(at, b)
    return sorted(out)


def quiet(pcm, a, b):
    """The quietest moment between two samples: the best place to cut."""
    n = RATE // 5; k = (b - a) // n
    if k < 2: return (a + b) // 2
    x = np.abs(pcm[a:a + k * n].astype(np.int32)).reshape(k, n).mean(1)
    return a + int(x.argmin()) * n + n // 2


def shorten(pcm, parts, longest=24):
    """Cut speech without pauses: the voice detector sometimes returns parts of 50 seconds, and the model slides into English more on those."""
    out = []; todo = [tuple(p) for p in reversed(parts)]
    while todo:
        a, b = todo.pop()
        if b - a <= longest * RATE: out.append((a, b)); continue
        m = quiet(pcm, a + (b - a) * 3 // 10, b - (b - a) * 3 // 10); todo += [(m, b), (a, m)]
    return out


def chunks(parts, total, longest=24, gap=3.0, short=8, pad=0.25):
    """Join speech parts into pieces of up to `longest` seconds: the model picks the language per piece and guesses wrong on very short ones."""
    out = []
    for a, b in parts:
        if out and b - out[-1][0] <= longest * RATE and (a - out[-1][1] <= gap * RATE or out[-1][1] - out[-1][0] < short * RATE): out[-1][1] = b
        else: out.append([a, b])
    p = int(pad * RATE)
    return [(max(0, a - p, (out[i - 1][1] + a) // 2 if i else 0), min(total, b + p, (b + out[i + 1][0]) // 2 if i + 1 < len(out) else total)) for i, (a, b) in enumerate(out)]


# Greek is left out on purpose: the model has no letter ς and got 39% of the words wrong.
SUPPORTED = set('en es de fr it pt nl pl uk ru cs sk sl hr bg ro hu da sv fi et lv lt mt'.split())
# Close relatives that the model writes down more or less; every other language would only give nonsense.
NEAR = dict(gl='es', no='da', nn='da', bs='hr', sr='hr', mk='bg', be='ru', ca='es', oc='fr', lb='de', af='nl', la='it')


# Languages that are read in shorter pieces (seconds): on 24 the model slides into English in most French and Spanish talk, and Polish has more errors. The others are a little better on 24.
SHORT = dict(es=12, pl=12, fr=9)
# Hearing the neighbours of a piece makes the model slide more in these (French 2 -> 8 of 20 pieces), so they are read without and only their full stops are checked (`mend`).
ALONE = {'es', 'fr'}


def decide(votes):
    """Languages heard in several places of the file -> the language of the file. Raises Bad when the model cannot write it."""
    if not votes: return None
    count = collections.Counter(NEAR.get(v, v) for v in votes)
    top, n = count.most_common(1)[0]
    if top in SUPPORTED: return top
    if n > 0.6 * len(votes): raise Bad(f'The spoken language ({top}) is not supported')
    return next((k for k, _ in count.most_common() if k in SUPPORTED), None)


class Engine:
    def __init__(self, cores):
        self.r = so.OfflineRecognizer.from_transducer(encoder=f'{MODEL}/encoder.int8.onnx', decoder=f'{MODEL}/decoder.int8.onnx', joiner=f'{MODEL}/joiner.int8.onnx', tokens=f'{MODEL}/tokens.txt', num_threads=1, model_type='nemo_transducer')
        self.pool = ThreadPoolExecutor(cores); self.cores = cores; self.canary = {}; self.voices = None
        w = so.SpokenLanguageIdentificationWhisperConfig(encoder=f'{MODEL}/lid-encoder.int8.onnx', decoder=f'{MODEL}/lid-decoder.int8.onnx')
        self.lid = so.SpokenLanguageIdentification(so.SpokenLanguageIdentificationConfig(whisper=w, num_threads=1))

    def hear(self, pcm, c):
        s = self.lid.create_stream(); s.accept_waveform(RATE, pcm[c[0]:c[1]].astype(np.float32) / 32768); return self.lid.compute(s)

    def votes(self, pcm, cs, places=7):
        """The languages heard in up to seven places of the file."""
        good = [c for c in cs if c[1] - c[0] >= 6 * RATE] or cs; pick = [good[i * len(good) // min(places, len(good))] for i in range(min(places, len(good)))]
        return list(self.pool.map(lambda c: self.hear(pcm, c), pick))

    def listen(self, pcm, cs, votes, hint=None, guess=None):
        """The language of the file, judged by the sound in up to seven places, and the language per piece. Podcasts often have English
        advertisements around another language, so when places differ, or the feed (hint) names another language, every piece is judged.
        guess = language of the text per piece: the model only slides into English, so clear text in another heard language needs no judging."""
        main = decide(votes); heard = {NEAR.get(v, v) for v in votes} & SUPPORTED
        if hint in SUPPORTED and hint != main: heard.add(hint)
        if len(heard) < 2: return main, [main] * len(cs)
        guess = guess or [None] * len(cs); each = [NEAR.get(v, v) for v in self.pool.map(lambda x: x[1] if x[1] in heard - {'en'} else self.hear(pcm, x[0]), zip(cs, guess))]; n = collections.Counter(each)
        real = {k for k in heard if n[k] >= max(2, 0.03 * len(cs))} or {main}
        if hint in real: main = hint
        elif main not in real: main = max(real, key=lambda k: n[k])
        return main, [k if k in real else main for k in each]

    def forced(self, pcm, a, b, lang):
        """Canary is told the language, Parakeet guesses it. Slower and without times, so only for repairs."""
        if lang not in self.canary:
            self.canary[lang] = so.OfflineRecognizer.from_nemo_canary(encoder=f'{MODEL}/canary-encoder.int8.onnx', decoder=f'{MODEL}/canary-decoder.int8.onnx', tokens=f'{MODEL}/canary-tokens.txt', num_threads=1, src_lang=lang, tgt_lang=lang)
        r = self.canary[lang]; out = []
        # Up to 12 seconds at a time: longer pieces take 1.4 to 2.4 times as long, and in French twice as many words were wrong.
        for x, y in shorten(pcm, [(a, b)], 12):
            s = r.create_stream(); s.accept_waveform(RATE, pcm[x:y].astype(np.float32) / 32768); r.decode_stream(s)
            out += spread(re.sub(r'\s*<unk>\s*', ' ', s.result.text), x / RATE + 0.25 * (x == a), y / RATE - 0.25 * (y == b))
        return out

    def read(self, pcm, a, b):
        s = self.r.create_stream(); s.accept_waveform(RATE, pcm[a:b].astype(np.float32) / 32768); self.r.decode_stream(s)
        return to_words(s.result.tokens, s.result.timestamps, a / RATE, b / RATE)

    def piece(self, pcm, cs, i, tail=2.0):
        """Reads piece i and `tail` seconds of the next one: otherwise the model ends the sentence at every cut. Returns (its words, the words
        heard after it). Not the seconds before it: with those the model lost first words ("nie wiem" became "wiem")."""
        a, b = cs[i]
        if i + 1 == len(cs) or cs[i + 1][0] - b >= RATE: return self.read(pcm, a, b), []
        w = self.read(pcm, a, min(cs[i + 1][1], b + int(tail * RATE))); end = (b + cs[i + 1][0]) / 2 / RATE
        return [x for x in w if x[0] < end], [x for x in w if x[0] >= end]

    def doubt(self, cs, res, i):
        """Does piece i end with a full stop although the speech goes on? The model ends the sentence at most cuts."""
        return bool(res[i] and res[i + 1] and re.search(r'[^\W_]\.$', res[i][-1][2]) and cs[i + 1][0] - cs[i][1] < RATE)

    def mend(self, pcm, cs, res, i, before=3.0, after=2.0):
        """Hears the cut after piece i in one go and takes over only its full stop and capital, no words: for the languages in ALONE."""
        x, y = res[i][-1], res[i + 1][0]; m = (cs[i][1] + cs[i + 1][0]) // 2; same = lambda p, q: abs(p[0] - q[0]) < 0.6 and re.sub(r'\W', '', p[2]).lower() == re.sub(r'\W', '', q[2]).lower() != ''
        w = self.read(pcm, max(0, m - int(before * RATE)), min(len(pcm), m + int(after * RATE)))
        for p, q in zip(w, w[1:]):
            if not same(p, x): continue
            if not re.search(r'[.!?…]\W*$', p[2]):
                x[2] = p[2]
                if same(q, y) and q[2][:1].isalpha() and y[2][:1].isalpha(): y[2] = q[2][0] + y[2][1:]
            return

    def reread(self, pcm, a, b, words, lang):
        """A piece with English words in another language is cut or read with its surroundings; kept only when clearly better."""
        said = lambda w: ' '.join(x[2] for x in w)
        best, low = words, foreign(said(words), lang); goal = low // 2
        third = (b - a) // 3; m = quiet(pcm, a + third, b - third); x, y = quiet(pcm, a + third * 2 // 3, a + third * 4 // 3), quiet(pcm, b - third * 4 // 3, b - third * 2 // 3)
        for cut in ([(a, m), (m, b)], [(max(0, a - 6 * RATE), b)], [(a, min(len(pcm), b + 6 * RATE))], [(a, x), (x, y), (y, b)]):
            w = [z for c in cut for z in self.read(pcm, *c) if a / RATE - 0.05 <= z[0] < b / RATE]; n = foreign(said(w), lang)
            if n <= goal and n < low and len(w) >= 0.8 * len(words): best, low = w, n
            if not low: break
        return best

    def speakers(self, pcm, words, count=0):
        """Adds 'Speaker 1', 'Speaker 2'... to every word."""
        if self.voices is None: self.voices = Voices(f'{MODEL}/speaker.onnx', self.pool, self.cores)
        for w, k in zip(words, self.voices.label(pcm, self.parts, words, count)): w.append(f'Speaker {k}')

    def words(self, pcm, lang=None, hint=None):
        """lang = chosen by the user, otherwise it is heard; hint = the language the feed names. Returns (words, language or None)."""
        self.parts = speech(pcm); cs = chunks(shorten(pcm, self.parts), len(pcm)); votes = [] if lang else self.votes(pcm, cs)
        size = min(SHORT.get(k, 24) for k in (lang, hint, *(NEAR.get(v, v) for v in votes)))
        if size < 24: cs = chunks(shorten(pcm, self.parts, size), len(pcm), size, short=min(8, size * 2 // 3))
        if ALONE & {lang, hint, *(NEAR.get(v, v) for v in votes)}:
            res = list(self.pool.map(lambda c: self.read(pcm, *c), cs))
            list(self.pool.map(lambda i: self.mend(pcm, cs, res, i), [i for i in range(len(cs) - 1) if self.doubt(cs, res, i)]))
        else:
            both = list(self.pool.map(lambda i: self.piece(pcm, cs, i), range(len(cs)))); res = [x for x, _ in both]
            for (x, after), y in zip(both, res[1:]): seam(x, after, y)
        said = lambda w: ' '.join(x[2] for x in w)
        # A piece in another alphabet than the rest is nearly always a wrong guess of the language: read it again together with its neighbour.
        kinds = [script(said(w)) for w in res]; count = collections.Counter(k for k in kinds if k); main = None
        if count and count.most_common(1)[0][1] >= 0.8 * sum(count.values()):
            main = count.most_common(1)[0][0]
            for i, k in enumerate(kinds):
                if k in (None, main): continue
                a, b = cs[i]
                for x, y in ((max(0, a - 12 * RATE), b), (a, min(len(pcm), b + 12 * RATE)), (max(0, a - 20 * RATE), min(len(pcm), b + 10 * RATE))):
                    w = self.read(pcm, x, y); inside = [z for z in w if a / RATE - 0.05 <= z[0] < b / RATE]
                    if inside and script(said(w)) == main and script(said(inside)) == main: res[i] = inside; break
        # Within the Latin alphabet the model sometimes slides into English. Such pieces are read again with the language fixed.
        guess = [language(said(w)) for w in res]
        lang, each = (lang, [lang] * len(cs)) if lang else self.listen(pcm, cs, votes, hint, guess)
        # The sound of Maltese is taken for Italian; its text is unmistakable.
        if guess.count('mt') > len(cs) / 2: lang, each = 'mt', ['mt'] * len(cs)
        todo = [i for i, g in enumerate(guess) if each[i] in ('en', 'es', 'de', 'fr') and res[i] and g != each[i] and (g or (each[i] != 'en' and foreign(said(res[i]), each[i])))]
        fixed = set()
        if todo:
            first = {i: self.forced(pcm, *cs[i], l) for l, i in {each[i]: i for i in todo}.items()} # loads each model once, before the threads use it
            for i, w in zip(todo, self.pool.map(lambda i: first[i] if i in first else self.forced(pcm, *cs[i], each[i]), todo)):
                if len(w) >= 0.4 * len(res[i]): res[i] = w; fixed.add(i)
        # Canary cannot slide: English words left in its text are names and titles.
        if main in (None, 'latin'):
            todo = [i for i, w in enumerate(res) if w and i not in fixed and each[i] not in (None, 'en') and foreign(said(w), each[i])]
            for i, w in zip(todo, self.pool.map(lambda i: self.reread(pcm, *cs[i], res[i], each[i]), todo)): res[i] = w
        for a, b, x, y in zip(res, res[1:], each, each[1:]):
            if x == y: rejoin(a, b, x)
        return [x for w in res for x in w], lang
