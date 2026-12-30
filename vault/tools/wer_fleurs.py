"""Word error rate of product 5 on Google FLEURS (test set, CC-BY-4.0): N read sentences per language joined into one file, language recognised by itself.
get:  wer_fleurs.py get es_419 [N]     (streams only the start of the archive; run several side by side)
run:  wer_fleurs.py run es_419 [...]   (one line per language; at most 3 processes at once, 2.5 GB each)
Needs the $TMPDIR/asr set-up from STATE.md; files go to $TMPDIR/asr/fleurs."""
import csv, io, os, re, subprocess, sys, tarfile, time, unicodedata, urllib.request as u
import numpy as np
T = os.environ['TMPDIR'] + '/asr'; D = T + '/fleurs'; os.makedirs(D, exist_ok=True)
os.environ.setdefault('MODEL_DIR', T + '/m')
import imageio_ffmpeg; FF = imageio_ffmpeg.get_ffmpeg_exe(); os.environ.setdefault('FFMPEG', FF)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + '/../actor-transcribe/src')
B = 'https://huggingface.co/datasets/google/fleurs/resolve/main/data/'


def get(l, n):
    rows = {r[1]: r for r in csv.reader(io.TextIOWrapper(u.urlopen(f'{B}{l}/test.tsv', timeout=30), 'utf8'), delimiter='\t', quoting=csv.QUOTE_NONE)}
    seen, ref, pcm = set(), [], []
    with u.urlopen(f'{B}{l}/audio/test.tar.gz', timeout=30) as r, tarfile.open(fileobj=r, mode='r|gz') as t:
        for m in t:
            k = rows.get(os.path.basename(m.name))
            if not m.isfile() or not k or k[0] in seen: continue
            seen.add(k[0]); ref.append(k[2])
            raw = subprocess.run([FF, '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'], input=t.extractfile(m).read(), capture_output=True).stdout
            pcm += [np.frombuffer(raw, np.int16), np.zeros(9600, np.int16)]
            if len(ref) == n: break
    np.save(f'{D}/{l}.npy', np.concatenate(pcm)); open(f'{D}/{l}.txt', 'w').write('\n'.join(ref)); print(l, len(ref), f'{sum(map(len, pcm)) / 960000:.1f} min')


def norm(s): return re.sub(r'[^\w\s]|_', ' ', re.sub(r"['’`´]", '', unicodedata.normalize('NFKC', s).lower())).split()


def run(ls):
    import audio, jiwer
    E = audio.Engine(1); real = E.forced; k = [0]
    def forced(*a): k[0] += 1; return real(*a)
    E.forced = forced
    for l in ls:
        p = np.load(f'{D}/{l}.npy'); ref = norm(open(f'{D}/{l}.txt').read()); k[0] = 0; t = time.time(); w, g = E.words(p); t = time.time() - t
        hyp = ' '.join(x[2] for x in w); open(f'{D}/{l}.hyp', 'w').write(hyp)
        print(f"{l:12} heard {g} WER {100 * jiwer.wer(' '.join(ref), ' '.join(norm(hyp))):5.1f}%  {len(ref)} words {len(p) / 960000:.1f} min {len(p) / 16000 / t:.1f}x repairs {k[0]}", flush=True)


if sys.argv[1] == 'get': get(sys.argv[2], int((sys.argv[3:] or [40])[0]))
else: run(sys.argv[2:])
