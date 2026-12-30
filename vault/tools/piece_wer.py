"""Word errors on cached FLEURS with another piece length: piece_wer.py LONGEST SHORT es_419 [...]  (same set-up as wer_fleurs.py)"""
import os, sys
L, S = int(sys.argv[1]), int(sys.argv[2]); here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here + '/../actor-transcribe/src'); os.environ.setdefault('MODEL_DIR', os.environ['TMPDIR'] + '/asr/m')
import audio
c, s = audio.chunks, audio.shorten
audio.chunks = lambda parts, total: c(parts, total, longest=L, short=S)
audio.shorten = lambda pcm, parts, longest=L: s(pcm, parts, longest)
print('length', L, S, flush=True); sys.argv = ['x', 'run', *sys.argv[3:]]
exec(compile(open(here + '/wer_fleurs.py').read(), here + '/wer_fleurs.py', 'exec'))
