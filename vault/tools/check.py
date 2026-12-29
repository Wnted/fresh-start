#!/usr/bin/env python3
"""Are our products in the Apify Store? Run: python3 vault/tools/check.py"""
import glob, json, os, urllib.request
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for f in sorted(glob.glob(root + '/actor-*/.actor/actor.json')):
    name = json.load(open(f))['name']
    try:
        r = urllib.request.urlopen(f'https://api.apify.com/v2/store?search={name}&limit=20', timeout=30)
        hits = [i for i in json.load(r)['data']['items'] if i['name'] == name]
    except Exception as e:
        print(name, 'CHECK FAILED', e); continue
    print(name, [(i['username'], i.get('stats')) for i in hits] or 'NOT PUBLISHED')
