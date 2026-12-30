"""Fingerprints of recordings with real reference labels for speakers_eval.py (AMI: 4 people, CC-BY-4.0; VoxConverse).
usage: MODEL_DIR=... FFMPEG=... speakers_cache.py MINUTES FIRST_NUMBER FILE.pq ROW,ROW,...   (parquet files: huggingface.co/datasets/diarizers-community/ami, ihm/, and voxconverse, data/)
MINUTES 0 = whole recording. One process per row, 4 at once. Writes v<NUMBER>.npz/.rttm to $TMPDIR/asr/dl/data"""
import multiprocessing as mp, os, sys, time, numpy as np, pyarrow.parquet as pq
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src'))
D = os.environ['TMPDIR'] + '/asr/dl/data/'


def one(a):
    import audio, speakers as S
    n, f, row, most = a; w = f'{D}v{n}.wav'
    for at, b in enumerate(pq.ParquetFile(f).iter_batches(batch_size=1)):
        if at == row: r = b.to_pylist()[0]; break
    else: return f'{n}: no row {row}'
    open(w, 'wb').write(r['audio']['bytes'])
    open(f'{D}v{n}.rttm', 'w').writelines(f'SPEAKER {n} 1 {a:.3f} {b - a:.3f} <NA> <NA> {k} <NA> <NA>\n' for a, b, k in zip(r['timestamps_start'], r['timestamps_end'], r['speakers']))
    pcm, _ = audio.decode(w, w + '.raw', most * 60 or None); t = time.time(); sp = audio.speech(pcm); win = S.windows(sp)
    V = S.Voices(f'{audio.MODEL}/speaker.onnx', None, 1); E = np.array([V.print(pcm, *x) for x in win])
    np.savez(f'{D}v{n}.npz', win=np.array(win), sp=np.array(sp), E=E, L=len(pcm) / 16000); s = len(pcm) / 960000; del pcm; os.remove(w); os.remove(w + '.raw')
    return f"v{n} {r['audio']['path']} {s:.0f} min, {len(win)} windows, {time.time() - t:.0f}s"


if __name__ == '__main__':
    os.makedirs(D, exist_ok=True); most, first, f = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    with mp.get_context('spawn').Pool(4) as p:
        for x in p.imap_unordered(one, [(first + i, f, int(r), most) for i, r in enumerate(sys.argv[4].split(','))]): print(x, flush=True)
