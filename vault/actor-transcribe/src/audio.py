"""Audio file -> words with times, on the CPU. Models: NVIDIA Parakeet TDT 0.6B v3, and Canary 180M Flash to repair passages (both CC-BY-4.0), through sherpa-onnx."""
import collections, os, re, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import sherpa_onnx as so
from feeds import UA
from speakers import Voices
from text import foreign, language, script, spread, to_words

RATE = 16000
MODEL = os.environ.get('MODEL_DIR', '/model')
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')


class Bad(Exception):
    """A problem with the file that the user should read."""


def download(url, path, limit=3_000_000_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
        if re.match(r'text/html|application/json', r.headers.get('Content-Type') or ''):
            raise Bad('This link opens a web page, not an audio or video file. Use the direct link to the file')
        n = 0
        with open(path, 'wb') as f:
            while b := r.read(1 << 20):
                n += len(b)
                if n > limit: raise Bad('The file is larger than 3 GB')
                f.write(b)
        want = r.headers.get('Content-Length')
        if want and n < int(want): raise OSError('the download broke off')


def decode(path, raw, max_seconds=None):
    """Any audio or video -> 16 kHz mono samples on disk. Returns (samples, seconds of the whole file or None)."""
    cmd = [FFMPEG, '-nostdin', '-hide_banner', '-y', '-protocol_whitelist', 'file,pipe', '-i', path, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', str(RATE), *(['-t', str(max_seconds)] if max_seconds else []), '-f', 's16le', raw]
    p = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
    if p.returncode or not os.path.exists(raw) or os.path.getsize(raw) < RATE // 5:
        raise Bad('The file has no sound track' if 'matches no streams' in p.stderr else 'The file is not a readable audio or video file')
    m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', p.stderr)
    return np.memmap(raw, dtype=np.int16, mode='r'), (int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])) if m else None


def speech(pcm):
    """Speech parts as (start, end) in samples."""
    c = so.VadModelConfig(); c.sample_rate = RATE; c.silero_vad.model = f'{MODEL}/vad.onnx'
    c.silero_vad.threshold = 0.4; c.silero_vad.min_silence_duration = 0.3; c.silero_vad.min_speech_duration = 0.1; c.silero_vad.max_speech_duration = 18
    v = so.VoiceActivityDetector(c, buffer_size_in_seconds=60); out = []
    def take():
        while not v.empty(): out.append((v.front.start, v.front.start + len(v.front.samples))); v.pop()
    for i in range(0, len(pcm), 512):
        v.accept_waveform(pcm[i:i + 512].astype(np.float32) / 32768); take()
    v.flush(); take()
    return out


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


SUPPORTED = set('en es de fr it pt nl pl uk ru cs sk sl hr bg ro hu el da sv fi et lv lt mt'.split())
# Close relatives that the model writes down more or less; every other language would only give nonsense.
NEAR = dict(gl='es', no='da', nn='da', bs='hr', sr='hr', mk='bg', be='ru', ca='es', oc='fr', lb='de', af='nl', la='it')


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

    def listen(self, pcm, cs, hint=None, guess=None, places=7):
        """The language of the file, judged by the sound in up to seven places, and the language per piece. Podcasts often have English
        advertisements around another language, so when places differ, or the feed (hint) names another language, every piece is judged.
        guess = language of the text per piece: the model only slides into English, so clear text in another heard language needs no judging."""
        good = [c for c in cs if c[1] - c[0] >= 6 * RATE] or cs; pick = [good[i * len(good) // min(places, len(good))] for i in range(min(places, len(good)))]
        votes = list(self.pool.map(lambda c: self.hear(pcm, c), pick)); main = decide(votes); heard = {NEAR.get(v, v) for v in votes} & SUPPORTED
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
        r = self.canary[lang]; s = r.create_stream(); s.accept_waveform(RATE, pcm[a:b].astype(np.float32) / 32768); r.decode_stream(s)
        return spread(re.sub(r'\s*<unk>\s*', ' ', s.result.text), a / RATE + 0.25, b / RATE - 0.25)

    def read(self, pcm, a, b):
        s = self.r.create_stream(); s.accept_waveform(RATE, pcm[a:b].astype(np.float32) / 32768); self.r.decode_stream(s)
        return to_words(s.result.tokens, s.result.timestamps, a / RATE, b / RATE)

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

    def speakers(self, pcm, words):
        """Adds 'Speaker 1', 'Speaker 2'... to every word."""
        if self.voices is None: self.voices = Voices(f'{MODEL}/speaker.onnx', self.pool, self.cores)
        for w, k in zip(words, self.voices.label(pcm, self.parts, words)): w.append(f'Speaker {k}')

    def words(self, pcm, lang=None, hint=None):
        """lang = chosen by the user, otherwise it is heard; hint = the language the feed names. Returns (words, language or None)."""
        self.parts = speech(pcm); cs = chunks(shorten(pcm, self.parts), len(pcm)); res = list(self.pool.map(lambda c: self.read(pcm, *c), cs))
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
        lang, each = (lang, [lang] * len(cs)) if lang else self.listen(pcm, cs, hint, guess)
        todo = [i for i, g in enumerate(guess) if each[i] in ('en', 'es', 'de', 'fr') and res[i] and g != each[i] and (g or (each[i] != 'en' and foreign(said(res[i]), each[i])))]
        if todo:
            first = {i: self.forced(pcm, *cs[i], l) for l, i in {each[i]: i for i in todo}.items()} # loads each model once, before the threads use it
            for i, w in zip(todo, self.pool.map(lambda i: first[i] if i in first else self.forced(pcm, *cs[i], each[i]), todo)):
                if len(w) >= 0.4 * len(res[i]): res[i] = w
        if main in (None, 'latin'):
            todo = [i for i, w in enumerate(res) if w and each[i] not in (None, 'en') and foreign(said(w), each[i])]
            for i, w in zip(todo, self.pool.map(lambda i: self.reread(pcm, *cs[i], res[i], each[i]), todo)): res[i] = w
        return [x for w in res for x in w], lang
