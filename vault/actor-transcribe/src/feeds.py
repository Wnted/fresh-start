"""Podcast feeds and Apple Podcasts links -> episodes. Only the standard library."""
import collections, html, html.entities, json, os, re, urllib.parse, urllib.request
from datetime import date as day, timedelta
import xml.etree.ElementTree as ET
from email.message import Message
from email.utils import parsedate_to_datetime

UA = {'User-Agent': 'Mozilla/5.0 (compatible; PodcastTranscriber/1.0)'}
IT = '{http://www.itunes.com/dtds/podcast-1.0.dtd}'


def fetch(url, limit=60_000_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        data = r.read(limit + 1)
    if len(data) > limit:
        raise ValueError('The feed is too large')
    return data


def web(url):
    """Only http(s) links; adds https:// when it is missing."""
    url = str(url or '').strip()
    if re.match(r'(?i)feed://', url): url = 'https://' + url[7:]
    if not re.match(r'(?i)[a-z][a-z0-9+.-]*:', url) and '.' in url.split('/')[0]: url = 'https://' + url
    return url if re.match(r'(?i)https?://[^/\s]+', url) else None


def shared(url):
    """Share links of Dropbox and Google Drive open a page; this gives the link of the file itself. Other links stay the same."""
    p = urllib.parse.urlsplit(url); host = (p.hostname or '').lower(); q = dict(urllib.parse.parse_qsl(p.query))
    if host in ('dropbox.com', 'www.dropbox.com') and re.match(r'/(s|scl/fi)/', p.path):
        return urllib.parse.urlunsplit(p._replace(query=urllib.parse.urlencode({**q, 'dl': '1'})))
    if host in ('drive.google.com', 'docs.google.com'):
        m = re.match(r'/file/(?:u/\d+/)?d/([\w-]{10,})', p.path); i = m[1] if m else q.get('id') if p.path in ('/open', '/uc') else None
        if i and re.fullmatch(r'[\w-]{10,}', i):
            key = {'resourcekey': q['resourcekey']} if q.get('resourcekey') else {}
            return 'https://drive.usercontent.google.com/download?' + urllib.parse.urlencode({'id': i, 'export': 'download', 'confirm': 't', **key})
    return url


def filename(header):
    """The name in a Content-Disposition header, or None."""
    header = header or ''
    try: header = header.encode('latin-1').decode()  # many servers send plain UTF-8, which Python reads as Latin-1
    except UnicodeError: pass
    m = Message(); m['Content-Disposition'] = header
    try: return os.path.basename(m.get_filename() or '') or None
    except (ValueError, LookupError): return None


def apple_id(url):
    m = re.search(r'(?:podcasts|itunes)\.apple\.com/.*?/?id(\d+)', url)
    return m[1] if m else None


def seconds(s):
    """'1:02:03', '62:03' or '3723' -> 3723"""
    try:
        n = 0
        for p in str(s).strip().split(':'): n = n * 60 + float(p)
        return int(n) or None
    except ValueError:
        return None


def date(s):
    try: return parsedate_to_datetime(s.strip()).date().isoformat()
    except (ValueError, TypeError, AttributeError, IndexError): return None


def stamp(s):
    """Exact time, because some shows publish twice a day."""
    try: return parsedate_to_datetime(s.strip()).timestamp()
    except (ValueError, TypeError, AttributeError, IndexError, OverflowError): return None


def tidy(data):
    """Repairs what often breaks real feeds: HTML entities, a bare & and control characters."""
    m = re.match(rb'[^>]{0,200}?encoding=["\']([\w-]+)', data)
    try: t = data.decode(m[1].decode() if m else 'utf-8-sig', 'replace')
    except LookupError: t = data.decode('utf-8', 'replace')
    t = re.sub(r'^\s*\ufeff?\s*<\?xml[^>]*\?>', '', t); t = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '', t)
    def fix(m):
        if m[0].startswith('<'): return m[0]  # CDATA is taken as it is
        if m[1] and (m[1][0] == '#' or m[1] in ('amp', 'lt', 'gt', 'quot', 'apos')): return m[0]
        return html.escape(html.entities.html5.get(m[1] + ';', '')) or '&amp;' + m[0][1:] if m[1] else '&amp;'
    return re.sub(r'<!\[CDATA\[.*?\]\]>|&(?:(#\d+|#x[0-9a-fA-F]+|\w+);)?', fix, t, flags=re.S)


def published(item):
    """Links of the transcripts the makers publish with an episode, as [link, kind], best first. Plain text and web pages have no times: left out."""
    out = []
    for e in item:
        if not isinstance(e.tag, str) or e.tag.rsplit('}', 1)[-1] != 'transcript' or not web(e.get('url')): continue
        t = (e.get('type') or '').lower() + ' ' + urllib.parse.urlsplit(e.get('url')).path.lower()
        k = 'vtt' if 'vtt' in t else 'srt' if re.search(r'srt|subrip', t) else 'json' if 'json' in t else None
        if k: out.append([web(e.get('url')), k])
    return sorted(out, key=lambda x: ('json', 'vtt', 'srt').index(x[1]))


def parse_transcript(data, kind):
    """VTT, SRT, Podcasting 2.0 JSON or the plain list of Podigee -> [(start, end, text, speaker or None)]. ValueError when it is something else."""
    s = data.decode('utf-8-sig', 'replace') if isinstance(data, bytes) else data; out = []
    if kind == 'json':
        x = json.loads(s); x = x.get('segments') if isinstance(x, dict) else x
        for c in x if isinstance(x, list) else []:
            try: a = float(c['startTime'] if 'startTime' in c else c['start']); out.append((a, float(c.get('endTime') or c.get('end') or a), str(c['body'] if 'body' in c else c['text']), str(c.get('speaker') or '').strip() or None))
            except (KeyError, TypeError, ValueError, AttributeError): raise ValueError('This transcript has no times') from None
    else:
        T = r'(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})'; sec = lambda h, m, q, f: int(h or 0) * 3600 + int(m) * 60 + int(q) + float('0.' + f)
        for block in re.split(r'\n[ \t]*\n', s.replace('\r\n', '\n').replace('\r', '\n')):
            m = re.search(rf'^[ \t]*{T}[ \t]*-->[ \t]*{T}[^\n]*(?:\n|$)', block, re.M)
            if not m: continue
            t = block[m.end():]; who = re.search(r'<v(?:\.[^\s>]*)?\s+([^>]+)>', t)
            out.append((sec(*m.groups()[:4]), sec(*m.groups()[4:]), t, who[1].strip() if who else None))
    clean = [(a, max(a, b), ' '.join(html.unescape(re.sub(r'</?[a-zA-Z][^>\n]*>|<\d[\d:.]*>', '', t)).split()), html.unescape(w) if w else None) for a, b, t, w in out]
    clean = sorted((c for c in clean if c[2]), key=lambda c: c[0])
    if not clean: raise ValueError('This transcript has no times')
    return clean


def parse_feed(data):
    try: root = ET.fromstring(data.lstrip() if isinstance(data, bytes) else data)
    except ET.ParseError: root = ET.fromstring(tidy(data if isinstance(data, bytes) else data.encode()))
    ch = root.find('channel')
    if ch is None: raise ValueError('This is not a podcast RSS feed')
    get = lambda e, k: (e.findtext(k) or '').strip() or None
    out = []
    for it in ch.iter('item'):
        enc = next((e for e in it.findall('enclosure') if web(e.get('url')) and not re.match(r'image|text|application/pdf', e.get('type') or '')), None)
        if enc is None: continue
        url = web(enc.get('url'))
        out.append(dict(id=get(it, 'guid') or url, title=get(it, 'title') or get(it, IT + 'title'), publishedAt=date(get(it, 'pubDate')), audioUrl=url,
                        episodeUrl=web(get(it, 'link')), at=stamp(get(it, 'pubDate')), feedSeconds=seconds(get(it, IT + 'duration')), transcripts=published(it)))
    # Some feeds give several episodes the same id: then the link tells them apart.
    n = collections.Counter(e['id'] for e in out)
    for e in out:
        if n[e['id']] > 1: e['id'] = e['audioUrl']
    # Newest first. An episode without a readable date stays beside its neighbour in the feed.
    last = next((e['at'] for e in out if e['at'] is not None), 0)
    for e in out: last = e['at'] = last if e['at'] is None else e['at']
    out.sort(key=lambda e: e['at'], reverse=True)
    return get(ch, 'title'), (get(ch, 'language') or '')[:2].lower() or None, out


def load(link):
    url = web(link)
    if not url: raise ValueError('This is not a link')
    a = apple_id(url)
    if a:
        r = json.loads(fetch(f'https://itunes.apple.com/lookup?id={a}&entity=podcast'))['results']
        url = next((x['feedUrl'] for x in r if x.get('feedUrl')), None)
        if not url: raise ValueError('Apple Podcasts gives no public feed for this show')
    try: return parse_feed(fetch(url))
    except ET.ParseError: raise ValueError('This link is not a podcast RSS feed. Paste the RSS feed or the Apple Podcasts link of the show') from None


def since(s, today=None):
    """'2026-05-01' or '7 days' -> the first date that counts (YYYY-MM-DD), None when empty."""
    s = str(s or '').strip().lower()
    if not s: return None
    m = re.fullmatch(r'(\d{1,4})\s*(day|week|month|year)s?(\s+ago)?', s)
    try: return ((today or day.today()) - timedelta(int(m[1]) * dict(day=1, week=7, month=30, year=365)[m[2]]) if m else day.fromisoformat(s[:10])).isoformat()
    except (ValueError, OverflowError): raise ValueError('Write the date as 2026-05-01 or as a time such as 7 days') from None


SOUND = r'(?i)\.(mp3|m4a|m4b|aac|wav|ogg|oga|opus|flac|wma|aiff?|amr|mp4|m4v|mov|webm|mkv|avi|mpe?g|3gp)$'
OTHER = r'(?i)\.(jpe?g|png|gif|webp|avif|heic|svg|pdf|html?|php|json|xml|txt|srt|vtt|m3u8|mpd|zip)$'
# The names popular scrapers use (looked up in 116 Store pages, 2026-12-30), best first.
MEDIA = ['audiourl', 'audiodownloadurl', 'audiosrc', 'audio', 'enclosureurl', 'enclosure', 'recordingurl', 'videourl', 'videourls', 'videodownloadurl', 'videoplayurl', 'videosdurl', 'videohdurl', 'downloadaddr', 'originaldownloadaddr', 'playaddr', 'playurl', 'sourcevideourl', 'videosrc', 'video', 'mediaurls', 'mediaurl', 'downloadurl', 'downloadurlhd', 'downloadlink', 'fileurl']
PAGE = ['webvideourl', 'videoweburl', 'episodeurl', 'posturl', 'pageurl', 'permalink', 'sourceurl', 'url', 'link', 'inputurl']
# Pages of sites with a player: scrapers often call them videoUrl, but there is no file behind them.
SITES = r'(?:(?:www|m|music|mobile)\.)?(?:youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|vimeo\.com|x\.com|twitter\.com|linkedin\.com|reddit\.com|twitch\.tv)|(?:open|podcasters)\.spotify\.com|podcasts\.apple\.com|v[mt]\.tiktok\.com'


def links(x, key='', depth=0):
    """Every link in a row as (field name, link), also inside lists and nested fields."""
    if isinstance(x, str):
        if re.match(r'https?://[^/\s]+\S*$', x.strip()): yield key, x.strip()
    elif depth < 5:
        for k, v in x.items() if isinstance(x, dict) else [(key, v) for v in x] if isinstance(x, list) else []:
            # {"audio": {"url": ...}} counts as the field audio
            k = re.sub(r'[^a-z]', '', str(k).lower())
            if k.startswith('music') or 'preview' in k: continue  # the song under a TikTok video and 30-second samples
            yield from links(v, key if key in MEDIA and k in ('url', 'src', 'href') else k, depth + 1)


def from_row(row):
    """A row of another scraper's dataset -> dict(audio, page, title), or None without a link to a sound or video file."""
    if not isinstance(row, dict): return None
    path = lambda u: urllib.parse.urlsplit(u).path; found = []
    for k, u in links(row):
        try: p, host = path(u), urllib.parse.urlsplit(u).hostname or ''
        except ValueError: continue
        ok = re.search(SOUND, p)
        if not ok and (k not in MEDIA or re.search(OTHER, p) or re.fullmatch(SITES, host)): continue
        found.append((MEDIA.index(k) if k in MEDIA else len(MEDIA), u))
    if not found: return None
    audio = min(found, key=lambda x: x[0])[1]
    low = {re.sub(r'[^a-z]', '', str(k).lower()): v for k, v in row.items()}; text = lambda ks: next((str(low[k]).strip() for k in ks if isinstance(low.get(k), str) and low[k].strip()), None)
    page = next((low[k].strip() for k in PAGE if isinstance(low.get(k), str) and re.match(r'https?://', low[k].strip()) and low[k].strip() != audio), None)
    title = text(['title', 'name', 'episodetitle', 'caption', 'text', 'description'])
    return dict(audio=audio, page=page, title=title and title.splitlines()[0][:200])


def from_rows(rows):
    """All usable rows, each file once, with the key that says whether it was transcribed before: the page of the row, because the
    links of the files are often signed and new on every scrape. Rows that share one page are told apart by the path of the file."""
    out = {}
    for x in filter(None, map(from_row, rows)): out.setdefault(x['audio'], x)
    n = collections.Counter(x['page'] for x in out.values())
    for x in out.values(): x['key'] = x['audio'] if not x['page'] else x['page'] if n[x['page']] == 1 else x['page'] + ' ' + urllib.parse.urlsplit(x['audio']).path
    return list(out.values())


def pick(episodes, seen, words, limit, start=None):
    """seen = None on the first run, start = first date that counts. Returns (episodes to do, ids to remember right away)."""
    fit = [e for e in episodes if (not words or any(w.lower() in (e['title'] or '').lower() for w in words)) and (not start or (e['publishedAt'] or '') >= start)]
    todo = [e for e in fit if seen is None or e['id'] not in seen][:limit]
    ids = {e['id'] for e in todo}
    # First run: everything older counts as known, so later runs bring only really new episodes.
    return todo, ([e['id'] for e in episodes if e['id'] not in ids] if seen is None else [])
