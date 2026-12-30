"""Fingerprints of one long AMI meeting (4 people, real reference labels, CC-BY-4.0) for speakers_eval.py.
usage: MODEL_DIR=... FFMPEG=... speakers_cache.py NUMBER FILE.pq ROW   (parquet files: huggingface.co/datasets/diarizers-community/ami, ihm/)
writes v<NUMBER>.npz/.rttm to $TMPDIR/asr/dl/data"""
import os, sys, time, numpy as np, pyarrow.parquet as pq
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../actor-transcribe/src'))
import audio, speakers as S
n, f, row = sys.argv[1], sys.argv[2], int(sys.argv[3]); D = os.environ['TMPDIR'] + '/asr/dl/data/'; w = f'{D}v{n}.wav'
at = 0
for b in pq.ParquetFile(f).iter_batches(batch_size=1):
    if at == row: r = b.to_pylist()[0]; break
    at += 1
else: sys.exit('no such row')
open(w, 'wb').write(r['audio']['bytes'])
open(f'{D}v{n}.rttm', 'w').writelines(f'SPEAKER {n} 1 {a:.3f} {b - a:.3f} <NA> <NA> {k} <NA> <NA>\n' for a, b, k in zip(r['timestamps_start'], r['timestamps_end'], r['speakers']))
pcm, _ = audio.decode(w, w + '.raw'); t = time.time(); sp = audio.speech(pcm); win = S.windows(sp); t1 = time.time() - t
V = S.Voices(f'{audio.MODEL}/speaker.onnx', None, 1); E = np.array([V.print(pcm, *x) for x in win])
np.savez(f'{D}v{n}.npz', win=np.array(win), sp=np.array(sp), E=E, L=len(pcm) / 16000)
print(n, r['audio']['path'], f'{len(pcm)/960000:.0f} min, {len(win)} windows, speech {t1:.0f}s, voices {time.time()-t-t1:.0f}s')
