"""Compares delivered leads of product 1 with FMCSA's own SAFER page. usage: safer_check.py <dataset row.json>... (3 at a time, under a minute for 40)"""
import sys, json, re, html, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
def cell(t, label):
    m = re.search(re.escape(label) + r'.*?</TH>\s*<TD[^>]*>(.*?)</TD>', t, re.S | re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<!--.*?-->|<[^>]+>', ' ', m[1], flags=re.S))).strip() if m else None
def one(p):
    r = json.load(open(p)); u = r['source'].replace('http:', 'https:'); t = ''
    for k in range(2):
        try: t = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (compatible; data-check)'}), timeout=12).read().decode('latin-1'); break
        except Exception as e: t = f'ERR {e}'; time.sleep(1)
    time.sleep(.5)
    return [r['signal'], r['usdotNumber'], r['docketNumber'], r['legalName'], r['authorityStatus'], r['powerUnits'], '|', cell(t, 'Legal Name:'), cell(t, 'Operating Authority Status:'), cell(t, 'MC/MX/FF Number(s):'), cell(t, 'Power Units:'), cell(t, 'USDOT Status:')] + ([] if cell(t, 'Legal Name:') else [re.sub(r'<[^>]+>|\s+', ' ', t)[:150]])
with ThreadPoolExecutor(3) as ex:
    for x in ex.map(one, sys.argv[1:]): print(*x, sep='\t', flush=True)
