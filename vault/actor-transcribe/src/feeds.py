"""Podcast feeds and Apple Podcasts links -> episodes. Only the standard library."""
import json, os, re, urllib.parse, urllib.request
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


def parse_feed(data):
    root = ET.fromstring(data.lstrip() if isinstance(data, bytes) else data)
    ch = root.find('channel')
    if ch is None: raise ValueError('This is not a podcast RSS feed')
    get = lambda e, k: (e.findtext(k) or '').strip() or None
    out = []
    for it in ch.iter('item'):
        enc = next((e for e in it.findall('enclosure') if web(e.get('url')) and not re.match(r'image|text|application/pdf', e.get('type') or '')), None)
        if enc is None: continue
        url = web(enc.get('url'))
        out.append(dict(id=get(it, 'guid') or url, title=get(it, 'title') or get(it, IT + 'title'), publishedAt=date(get(it, 'pubDate')), audioUrl=url,
                        episodeUrl=web(get(it, 'link')), feedSeconds=seconds(get(it, IT + 'duration'))))
    # Newest first when all dates are known; otherwise the order of the feed.
    if out and all(e['publishedAt'] for e in out): out.sort(key=lambda e: e['publishedAt'], reverse=True)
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


def pick(episodes, seen, words, limit):
    """seen = None on the first run. Returns (episodes to do, ids to remember right away)."""
    fit = [e for e in episodes if not words or any(w.lower() in (e['title'] or '').lower() for w in words)]
    todo = [e for e in fit if seen is None or e['id'] not in seen][:limit]
    ids = {e['id'] for e in todo}
    # First run: everything older counts as known, so later runs bring only really new episodes.
    return todo, ([e['id'] for e in episodes if e['id'] not in ids] if seen is None else [])
