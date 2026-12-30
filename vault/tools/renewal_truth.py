"""How often is a liability policy really replaced around its anniversary? FMCSA deletes replaced policies, so this compares two moments.
usage: renewal_truth.py save (once) | renewal_truth.py compare (from 2027-01-25). `due`: anniversary 5 to 14 January; `other`: 5 to 14 July (control)."""
import json, os, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renewal-base.json')
def q(s):
    for k in range(9):
        try:
            r = urllib.request.urlopen('https://data.transportation.gov/resource/c5y8-a4uz.json?$query=' + urllib.parse.quote(s), timeout=30)
            if r.headers.get('X-SODA2-Data-Out-Of-Date') != 'true': return json.load(r)
        except Exception as e: err = e
        time.sleep(1 + k / 2)
    sys.exit('US DOT data service does not answer')
W = "ins_form_code in('BMC-91','BMC-91X') AND ins_class_code!='E'"
def pick(mm):
    days = ' OR '.join(f"effective_date like '{y}{mm}{d:02d}%'" for y in (2024, 2025, 2026) for d in range(5, 15))
    r = q(f"SELECT usdot_number,effective_date WHERE {W} AND ({days}) ORDER BY policy_no LIMIT 1000")
    return {x['usdot_number']: x['effective_date'][:8] for x in r}
def now(ids):
    return q(f"SELECT usdot_number,effective_date WHERE {W} AND usdot_number in({','.join(repr(i) for i in ids)}) LIMIT 5000")
def newest(ids):
    cur = {}
    with ThreadPoolExecutor(2) as e:
        for rows in e.map(now, [ids[i:i + 250] for i in range(0, len(ids), 250)]):
            for x in rows: cur[x['usdot_number']] = max(cur.get(x['usdot_number'], ''), x['effective_date'][:8])
    return cur
if sys.argv[1] == 'save':
    if os.path.exists(P): sys.exit('already saved')
    with ThreadPoolExecutor(2) as e: g = dict(zip(('due', 'other'), e.map(pick, ('01', '07'))))
    for k, v in g.items():  # carriers that already have a newer policy do not count
        cur = newest(list(v)); g[k] = {i: x for i, x in v.items() if cur.get(i) == x}; print(k, len(v), 'kept', len(g[k]))
    json.dump({'saved': time.strftime('%Y-%m-%d'), **g}, open(P, 'w'), separators=(',', ':'))
else:
    b = json.load(open(P))
    for g in ('due', 'other'):
        ids = list(b[g]); cur = newest(ids)
        new = sum(cur.get(i, '') > b[g][i] for i in ids); gone = sum(i not in cur for i in ids)
        print(g, len(ids), f'new policy {new / len(ids):.1%}', f'no policy left {gone / len(ids):.1%}')
