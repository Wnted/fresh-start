#!/usr/bin/env python3
"""Public issues of rivals' Actors, 4 pages at a time. Titles: rival_issues.py user/name ...   Full text: rival_issues.py user/name/issues/slug ..."""
import re, sys, html, urllib.request as u
from concurrent.futures import ThreadPoolExecutor
def get(path):
    try: return u.urlopen(u.Request('https://apify.com/' + path, headers={'User-Agent': 'Mozilla/5.0 (compatible; issue-reader)'}), timeout=20).read().decode()
    except Exception as e: return f'FAILED {e}'
def text(x): return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', x))).strip()
def show(path):
    t = get(path)
    if t.startswith('FAILED'): return f'## {path} {t}'
    if not path.endswith(('/open', '/closed')):
        t = text(re.sub(r'<(script|style).*?</\1>', '', t, flags=re.S))
        i = t.rfind('Create new issue')
        return f'## {path}\n' + (t[i + 16:i + 1000] if i >= 0 else 'NO ISSUE TEXT')
    seen = {}
    for h, x in re.findall(r'<a[^>]+href="([^"]*/issues/[^"/]+)"[^>]*>(.*?)</a>', t, flags=re.S):
        if text(x) and not h.endswith(('/open', '/closed', '/all')): seen.setdefault(h.split('/')[-1], text(x))
    return '\n'.join([f'## {path} {len(seen)}'] + [f'- {x[:130]} | {h}' for h, x in seen.items()])
paths = [q for a in sys.argv[1:] for q in ([a] if '/issues/' in a else [a + '/issues/open', a + '/issues/closed'])]
with ThreadPoolExecutor(4) as p: print('\n'.join(p.map(show, paths)))
