"""wer_fleurs.py output files -> the accuracy table in product 5's README, between the two marks. usage: wer_table.py FILE..."""
import os, re, sys
N = dict(en='English', es='Spanish', de='German', fr='French', it='Italian', pt='Portuguese', nl='Dutch', pl='Polish', uk='Ukrainian', ru='Russian', cs='Czech', sk='Slovak', sl='Slovenian', hr='Croatian', bg='Bulgarian', ro='Romanian', hu='Hungarian', da='Danish', sv='Swedish', fi='Finnish', et='Estonian', lv='Latvian', lt='Lithuanian', mt='Maltese')
r = {}
for f in sys.argv[1:]:
    for m in re.finditer(r'^(\w\w)_\w+ +heard \S+ WER +([\d.]+)%', open(f).read(), re.M): r[m[1]] = float(m[2])
g = [(0, 5), (5, 8), (8, 12), (12, 18), (18, 101)]
t = '| Words wrong, missing or extra | Languages |\n|---|---|\n' + '\n'.join(f"| {['under 5%', '5 to 8%', '8 to 12%', '12 to 18%', 'over 18%'][i]} | {', '.join(f'{N[k]} {v:.1f}%' for k, v in sorted(r.items(), key=lambda x: x[1]) if a <= v < b)} |" for i, (a, b) in enumerate(g) if any(a <= v < b for v in r.values()))
p = os.path.dirname(os.path.abspath(__file__)) + '/../actor-transcribe/README.md'; s = open(p).read()
open(p, 'w').write(re.sub(r'(<!-- wer -->\n).*?(\n<!-- /wer -->)', lambda m: m[1] + t + m[2], s, flags=re.S)); print(t, '\nmissing:', set(N) - set(r))
