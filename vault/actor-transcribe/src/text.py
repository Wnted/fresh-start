"""Words with times -> cues, paragraphs, SRT and VTT."""
import re


def to_words(tokens, times, offset, end):
    """Model tokens (a leading space starts a word) -> [start, end, word]"""
    out = []
    for t, s in zip(tokens, times):
        if not t: continue
        if t[0] in ' \u2581' or not out: out.append([offset + s, offset + s, t.strip(' \u2581')])
        else: out[-1][2] += t
        out[-1][1] = offset + s
    out = [w for w in out if w[2]]
    # Where the sound is cut after a comma the model adds a full stop ("parecer,."): the comma is right.
    if out: out[-1][2] = re.sub(r'(\w[,;:])\.$', r'\1', out[-1][2])
    for i, w in enumerate(out):
        w[1] = min(w[1] + 0.4, out[i + 1][0] if i + 1 < len(out) else end)
        w[1] = max(w[1], w[0])
    return out


def rules(lines):
    """['cloud flare = Cloudflare'] -> {('cloud', 'flare'): 'Cloudflare'}. A line without = sets only the capitals ('iPhone')."""
    out = {}
    for s in lines or []:
        a, eq, b = str(s).partition('='); b = ' '.join((b if eq else a).split()); k = tuple(bare(x)[1].lower() for x in a.split())
        if not b or not k or not all(k): raise ValueError(f'"{s}" is not a spelling. Write it as: heard words = right words')
        out[k] = b
    return out


def bare(w): return re.fullmatch(r"([^\w]*)(.*?)([^\w+#]*)", w, re.S).groups()


def correct(words, rule):
    """Writes names the way the user spells them; signs around them, 's, times and speakers stay. Longest rule first, and never across a full stop or comma."""
    if not rule: return words
    out, i, longest = [], 0, max(map(len, rule)); parts = [bare(w[2]) for w in words]
    while i < len(words):
        for n in range(min(longest, len(words) - i), 0, -1):
            p = parts[i:i + n]; k = tuple(x[1].lower() for x in p); own = ''
            if any(x[2] for x in p[:-1]) or any(x[0] for x in p[1:]) or any(w[3:] != words[i][3:] for w in words[i:i + n]): continue
            if k not in rule and (m := re.fullmatch(r"(.+)(['\u2019]s)", p[-1][1], re.S | re.I)): k = (*k[:-1], m[1].lower()); own = m[2]
            if k in rule:
                out += [[*w, *words[i][3:]] for w in spread(p[0][0] + rule[k] + own + p[-1][2], words[i][0], words[i + n - 1][1])]; i += n; break
        else: out.append(words[i]); i += 1
    return out


def timed(words): return [dict(start=round(w[0], 2), end=round(w[1], 2), word=w[2], **({'speaker': w[3]} if len(w) > 3 else {})) for w in words]


def cues(words, max_chars=84, max_secs=6.5, gap=1.2):
    out, cur = [], []
    def flush():
        if cur: out.append(dict(start=round(cur[0][0], 2), end=round(cur[-1][1], 2), text=' '.join(w[2] for w in cur), **({'speaker': cur[0][3]} if len(cur[0]) > 3 else {})))
        cur.clear()
    n = 0
    for w in words:
        if cur and (w[3:] != cur[-1][3:] or w[0] - cur[-1][1] > gap or n + len(w[2]) > max_chars or w[1] - cur[0][0] > max_secs): flush(); n = 0
        cur.append(w); n += len(w[2]) + 1
        if re.search(r'[.!?…]["”’)]?$', w[2]) and n > 25: flush(); n = 0
    flush()
    return out


def paragraphs(cs, gap=2.0, chars=600):
    out, cur, last, who = [], '', None, None
    for c in cs:
        ended = cur[-1:] in ('.', '!', '?')
        if cur and (c.get('speaker') != who or (c['start'] - last > gap and ended) or (len(cur) > chars and ended) or len(cur) > 3 * chars): out.append(cur); cur = ''
        if not cur and c.get('speaker') and c['speaker'] != who: cur = f"{c['speaker']}:"
        cur = f"{cur} {c['text']}".strip(); last = c['end']; who = c.get('speaker')
    if cur: out.append(cur)
    return '\n\n'.join(out)


def stamp(s, sep):
    ms = round(s * 1000)
    return f'{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}{sep}{ms % 1000:03}'


def said(c, last): return f"{c['speaker']}: {c['text']}" if c.get('speaker') and c['speaker'] != last else c['text']
def named(cs): return [{**c, 'text': said(c, cs[i - 1].get('speaker') if i else None)} for i, c in enumerate(cs)]
def srt(cs): return '\n'.join(f"{i}\n{stamp(c['start'], ',')} --> {stamp(c['end'], ',')}\n{c['text']}\n" for i, c in enumerate(named(cs), 1))
def vtt(cs): return 'WEBVTT\n\n' + '\n'.join(f"{stamp(c['start'], '.')} --> {stamp(c['end'], '.')}\n{c['text']}\n" for c in named(cs))


def script(s):
    n = dict(latin=len(re.findall(r'[A-Za-z\u00c0-\u024f]', s)), cyrillic=len(re.findall(r'[\u0400-\u04ff]', s)), greek=len(re.findall(r'[\u0370-\u03ff]', s)))
    k = max(n, key=n.get)
    return k if n[k] else None


# Frequent small words that tell languages apart.
COMMON = {k: set(v.split()) for k, v in dict(
    en='the and of to is that it was for you with this are have be not they we what but from there been would their which',
    es='el los las que y del por una para con como pero más esto está muy cuando también hay porque su al lo se',
    de='der die das und ist nicht ich ein eine zu den mit auch auf es dass sich wir für aber dem von wie noch',
    fr='le les des et est une que qui dans pas pour ce il elle vous nous sur avec mais au du je sont cette',
    it='il che di è non per una sono con della gli anche ma questo più come del nel si le ho',
    pt='o que não uma os para com por mais como mas do da em são você também isso muito foi na no ao',
    nl='het een van en dat is niet ik je zijn op te voor met maar ook aan wat dit deze er naar',
    pl='i w nie na się to że z jest do jak co ale o tak już po czy tym przez',
    sv='och att det som en är på inte jag för med har till den om så men vi var ett',
    da='og at det som en er på ikke jeg for med har til den om så men vi var et af der de også til blev',
    cs='a se že na je to v jsem by ale jako ve pro s si jsou byl bylo co když už tak které který nebo při',
    sk='a sa že na je to v som by ale ako vo pre s si sú bol bolo čo keď už tak ktoré ktorý alebo pri',
    sl='in se da je na v to za so pa ki ne tudi ali kot bi bil bilo sem kaj ker če zelo še',
    hr='i se da je na u to za su a ne što kao ali bi od bio bilo sam koji koje ili kako još već',
    ro='și să o de la nu că este în cu pe un mai ce sunt din pentru dar care au fost fi asta am',
    hu='az és hogy nem is egy van ez meg de azt volt csak el már mert ha én mint vagy nagyon',
    fi='ja on ei se että oli niin mutta kun ne myös hän mitä tämä ovat olla kuin sitten joka jos',
    et='ja on ei see et oli ka ta kui aga siis mis ma nii oma seda või selle kes ning',
    lv='un ir ka uz no tas par ar kas bet tā es arī bija to vai kā nav ļoti lai',
    lt='ir kad yra į tai su iš bet kaip aš jis buvo o ar tik taip dar labai po apie',
    mt='u li ta il fil għal ma hu kien biex dan din minn jew hija huwa mhux aktar',
).items()}


def language(s):
    """Best guess of the language of a Latin text, or None when it is unclear."""
    w = re.findall(r"[^\W\d_]+", s.lower())
    n = sorted(((sum(x in v for x in w), k) for k, v in COMMON.items()), reverse=True)
    return n[0][1] if n[0][0] >= 3 and n[0][0] >= 1.3 * n[1][0] else None


ENGLISH = set('the and that because with this when which they from there their you he is of to was have are'.split())


def foreign(s, lang):
    """Number of small English words in a text that should be in another language."""
    mine = COMMON.get(lang, set()) | dict(nl={'of', 'was', 'he'}, de={'was'}, sv={'the'}, da={'of', 'to', 'er'}, no={'to'}, pl={'to'}, cs={'to'}, sk={'to'}, sl={'to'}, hr={'to'}, ro={'are'}, it={'da'}).get(lang, set())
    return sum(w in ENGLISH - mine for w in re.findall(r"[^\W\d_]+", s.lower()))


# Words after which no sentence ends: a full stop there only comes from the cut between two pieces.
OPEN = dict(es=set('el los las un una de del y e que en por para con al o su sus como pero'.split()), fr=set('le les des du de et que qui un une à au aux ou dans par leur leurs ses mais car se ne'.split()))


def rejoin(a, b, lang):
    """Takes the false full stop and capital away where piece b continues the sentence of piece a. Changes the words in place."""
    if not a or not b or lang not in OPEN: return
    if a[-1][2][-1:] == ',':
        if b[0][2].lower().strip(',') in COMMON[lang] | OPEN[lang]: b[0][2] = b[0][2].lower()
        return
    if not re.search(r'[^\W\d_]\.$', a[-1][2]): return
    if a[-1][2][:-1].lower() not in OPEN[lang] and not b[0][2][:1].islower(): return
    a[-1][2] = a[-1][2][:-1]
    if b[0][2].lower().strip(',') in COMMON[lang] | OPEN[lang]: b[0][2] = b[0][2].lower()


def seam(a, after, b):
    """Two pieces meet: a word heard in both is kept once, and the first word of b gets the capital it had when the sentence was heard in one go."""
    same = lambda x, y: abs(x[0] - y[0]) < 0.5 and re.sub(r'\W', '', x[2]).lower() == re.sub(r'\W', '', y[2]).lower() != ''
    if not b: return
    if a and same(a[-1], b[0]): seen = a.pop()
    elif after and same(after[0], b[0]): seen = after[0]
    else: return
    if seen[2][:1].isalpha() and b[0][2][:1].isalpha(): b[0][2] = seen[2][0] + b[0][2][1:]


def spread(s, a, b):
    """Words without times -> words spread over the time a..b by their length."""
    w = s.split(); total = sum(len(x) + 1 for x in w) or 1; out = []; at = a
    for x in w: e = at + (b - a) * (len(x) + 1) / total; out.append([at, e, x]); at = e
    return out
