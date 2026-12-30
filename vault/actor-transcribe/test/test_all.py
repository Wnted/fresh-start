import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
import feeds, text
X = '''<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title> Show </title><language>es-ES</language>
<item><title>Old</title><guid>a</guid><pubDate>Mon, 01 Dec 2025 10:00:00 GMT</pubDate><enclosure url="https://x.com/a.mp3" type="audio/mpeg"/><itunes:duration>1:02:03</itunes:duration></item>
<item><title>New</title><pubDate>Mon, 08 Dec 2025 10:00:00 +0000</pubDate><enclosure url="https://x.com/b.mp3?x=1&amp;y=2" type="audio/mpeg"/></item>
<item><title>Text only</title></item><item><title>Bad</title><enclosure url="file:///etc/passwd"/></item></channel></rss>'''
class T(unittest.TestCase):
    def test_feed(self):
        n, l, e = feeds.parse_feed(X); self.assertEqual((n, l), ('Show', 'es')); self.assertEqual([x['title'] for x in e], ['New', 'Old'])
        self.assertEqual(e[0]['id'], 'https://x.com/b.mp3?x=1&y=2'); self.assertEqual(e[1]['feedSeconds'], 3723); self.assertEqual(e[1]['publishedAt'], '2025-12-01')
        with self.assertRaises(ValueError): feeds.parse_feed('<html></html>')
    def test_odd_feeds(self):
        it = lambda g, d='', t='T', u=None: f'<item><guid>{g}</guid><title>{t}</title><pubDate>{d}</pubDate><enclosure url="http://x.org/{u or g}.mp3"/></item>'
        ep = lambda *i, h='': feeds.parse_feed((h + '<rss><channel>' + ''.join(i) + '</channel></rss>').encode())[2]; ids = lambda *i: [e['id'] for e in ep(*i)]; D = 'Mon, 01 Jun 2026 %s:00:00 GMT'
        self.assertEqual(ids(it('am', D % '08'), it('pm', D % '20')), ['pm', 'am'])
        self.assertEqual(ids(it('old', 'Mon, 01 Jun 2020 08:00:00 GMT'), it('bad', 'soon'), it('new', D % '08')), ['new', 'old', 'bad'])
        self.assertEqual(ids(it('top', 'soon'), it('b', D % '08'), it('c', 'Mon, 01 Jun 2020 08:00:00 GMT')), ['top', 'b', 'c']); self.assertEqual(ids(it('a'), it('b')), ['a', 'b'])
        self.assertEqual(ids(it('x', D % '08'), it('x', D % '09', u='y')), ['http://x.org/y.mp3', 'http://x.org/x.mp3'])
        self.assertEqual([e['title'] for e in ep(it('a', t='Q&nbsp;A & B &amp; C&#33; \x0b&LT;<![CDATA[ & D]]>'), h='<?xml version="1.0" encoding="UTF-8"?>')], ['Q\xa0A & B & C! < & D'])
    def test_published(self):
        x = '<rss xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><item><title>A</title><enclosure url="https://x.org/a.mp3"/><podcast:transcript url="https://x.org/a.srt" type="application/x-subrip"/><podcast:transcript url="https://x.org/a.html" type="text/html"/><podcast:transcript url="https://x.org/a?f=1" type="text/vtt"/><podcast:transcript url="file:///a.vtt" type="text/vtt"/></item></channel></rss>'
        self.assertEqual(feeds.parse_feed(x)[2][0]['transcripts'], [['https://x.org/a?f=1', 'vtt'], ['https://x.org/a.srt', 'srt']]); self.assertEqual(feeds.parse_feed(X)[2][0]['transcripts'], [])
        P = feeds.parse_transcript
        self.assertEqual(P(b'WEBVTT\r\n\r\nNOTE x\r\n\r\n1\r\n00:01.500 --> 00:03.000 align:start\r\n<v.a Ann Lee>Tom &amp; <i>I</i>\r\nwent.</v>\r\n\r\n01:00:00.000 --> 01:00:01.000\r\n5 < 6\r\n', 'vtt'), [(1.5, 3, 'Tom & I went.', 'Ann Lee'), (3600, 3601, '5 < 6', None)])
        self.assertEqual(P('\ufeff1\n00:00:01,5 --> 00:00:02,000\nHi\n\n2\n00:00:02,000 --> 00:00:03,000\n \n'.encode(), 'srt'), [(1.5, 2, 'Hi', None)])
        self.assertEqual(P('{"segments":[{"startTime":1,"endTime":2,"body":"Hi","speaker":"Ann"}]}', 'json'), [(1, 2, 'Hi', 'Ann')]); self.assertEqual(P('[{"start":0,"end":2.5,"text":"Hallo"}]', 'json'), [(0, 2.5, 'Hallo', None)])
        for a, k in (('<html></html>', 'vtt'), ('', 'srt'), ('{}', 'json'), ('[1]', 'json'), ('[{"text":"a"}]', 'json'), ('nope', 'json')): self.assertRaises(ValueError, P, a, k)
    def test_links(self):
        self.assertEqual(feeds.web('feed://x.com/a'), 'https://x.com/a'); self.assertEqual(feeds.web('x.com/a.mp3'), 'https://x.com/a.mp3')
        for s in ('file:///etc/passwd', 'ftp://x.com/a', 'hello', '', None): self.assertIsNone(feeds.web(s), s)
        self.assertEqual(feeds.apple_id('https://podcasts.apple.com/us/podcast/planet-money/id290783428?i=1'), '290783428'); self.assertIsNone(feeds.apple_id('https://x.com/id123'))
    def test_only_new(self):
        E = lambda *a: [dict(id=x, title='Ep ' + x) for x in a]
        todo, old = feeds.pick(E('c', 'b', 'a'), None, [], 1); self.assertEqual([e['id'] for e in todo], ['c']); self.assertEqual(old, ['b', 'a'])
        todo, old = feeds.pick(E('e', 'd', 'c', 'b', 'a'), ['b', 'a', 'c'], [], 1); self.assertEqual([e['id'] for e in todo], ['e']); self.assertEqual(old, [])
        self.assertEqual(feeds.pick(E('c', 'b'), None, ['EP B'], 5)[0][0]['id'], 'b')
    def test_since(self):
        from datetime import date
        d = date(2026, 12, 30); self.assertEqual([feeds.since(x, d) for x in ('', None, '2026-05-01', '2026-05-01T10:00:00Z', '7 days', '1 Week ago', '2 months')], [None, None, '2026-05-01', '2026-05-01', '2026-12-23', '2026-12-23', '2026-10-31'])
        for x in ('soon', '2026-13-01', '9999 years', '7'): self.assertRaises(ValueError, feeds.since, x, d)
        e = [dict(id=i, title=i, publishedAt=p) for i, p in (('c', '2026-12-29'), ('b', None), ('a', '2026-01-01'))]; todo, old = feeds.pick(e, None, [], 9, '2026-12-01'); self.assertEqual(([x['id'] for x in todo], old), (['c'], ['b', 'a']))
    def test_rows(self):
        g = lambda **r: (feeds.from_row(r) or {}).get('audio'); M = 'https://cdn.x.com/v/1.mp4?sig=%s'
        self.assertEqual(feeds.from_row(dict(url='https://www.instagram.com/p/a/', caption='Hi\nyou', displayUrl='https://cdn.x.com/1.jpg', videoUrl=M % 1)), dict(audio=M % 1, page='https://www.instagram.com/p/a/', title='Hi'))
        self.assertEqual(g(webVideoUrl='https://www.tiktok.com/@a/video/1', videoMeta=dict(coverUrl='https://p16.tiktokcdn.com/x', downloadAddr='https://v16-webapp.tiktok.com/abc/?a=1')), 'https://v16-webapp.tiktok.com/abc/?a=1')
        self.assertEqual(g(mediaUrls=['https://api.apify.com/v2/key-value-stores/k/records/video-1']), 'https://api.apify.com/v2/key-value-stores/k/records/video-1')
        self.assertEqual(g(audio=dict(url='https://y.com/play?id=3', size=4)), 'https://y.com/play?id=3'); self.assertEqual(g(note='https://x.com/a.MP3'), 'https://x.com/a.MP3'); self.assertEqual(g(videoUrl=M % 1, audioUrl='https://x.com/a.mp3'), 'https://x.com/a.mp3')
        for r in (dict(videoUrl='https://www.youtube.com/watch?v=1', url='https://youtu.be/1'), dict(videoUrl='https://x.com/a.m3u8'), dict(mediaUrls=['https://x.com/a.jpg']), dict(url='https://x.com/page', image='https://x.com/a.png'), dict(text='see https://x.com/a.mp3 now'), dict(videoUrl='http://[bad/a.mp4'), {}): self.assertIsNone(g(**r), r)
        self.assertIsNone(feeds.from_row('x')); T = 'https://v16-webapp-prime.tiktok.com/video/tos/'
        self.assertEqual(g(musicMeta=dict(playUrl=T + 'song'), videoMeta=dict(playUrl=T + 'video')), T + 'video'); self.assertIsNone(g(audioPreviewUrl='https://p.scdn.co/mp3-preview/a.mp3', musicMeta=dict(playUrl=T + 'song')))
        self.assertEqual(g(snapshot=dict(videos=[dict(video_hd_url='https://v.fbcdn.net/hd', video_sd_url='https://v.fbcdn.net/sd', video_preview_image_url='https://v.fbcdn.net/i')])), 'https://v.fbcdn.net/sd')
        k = lambda *rows: [x['key'] for x in feeds.from_rows(rows)]; P = 'https://x.com/p'
        self.assertEqual(k(dict(url=P, videoUrl=M % 1), dict(url=P + '2', videoUrl=M % 2), {}), [P, P + '2']); self.assertEqual(k(dict(videoUrl=M % 1), dict(videoUrl=M % 1)), [M % 1])
        self.assertEqual(k(dict(url=P, audioUrl='https://y.com/a.mp3?s=1'), dict(url=P, audioUrl='https://y.com/b.mp3?s=1')), [P + ' /a.mp3', P + ' /b.mp3'])
    def test_maximum_of_speakers(self):
        try: import numpy as np, speakers as S
        except ImportError: self.skipTest('needs the packages')
        r = np.random.default_rng(5); V = S.unit(r.normal(size=(4, 64))); who = [0] * 90 + [1] * 60 + [2] * 40 + [3] * 6; E = V[who] + r.normal(size=(len(who), 64)) * 0.03; n = lambda c: len(set(S.at_most(E, c)))
        self.assertEqual([n(c) for c in (1, 2, 3, 4, 9)], [1, 2, 3, 4, 4]); self.assertEqual(len(set(zip(who[:190], S.at_most(E, 3)))), 3); self.assertEqual(len(set(S.at_most(V[[0] * 9], 3))), 1)
    def test_foreign(self):
        self.assertEqual(text.foreign('because he come to intuir that é um mapa', 'pt'), 4); self.assertEqual(text.foreign('Dat is van de IT-afdeling, hij was er', 'nl'), 0); self.assertEqual(text.foreign('E percebe que está diante do mapa', 'pt'), 0)
    def test_rejoin(self):
        def go(a, b, l): a, b = ([[0, 0, w] for w in x.split()] for x in (a, b)); text.rejoin(a, b, l); return ' '.join(w[2] for w in a + b)
        self.assertEqual(go('dit que.', 'Les gens', 'fr'), 'dit que les gens'); self.assertEqual(go('avec le.', 'Paris', 'fr'), 'avec le Paris'); self.assertEqual(go('d’ailleurs.', 'était', 'fr'), 'd’ailleurs était')
        for x in (('Il est là.', 'Les gens', 'fr'), ('dit que?', 'les', 'fr'), ('the.', 'and', 'en'), ('', 'les', 'fr'), ('1950.', 'les', 'fr')): self.assertEqual(go(*x), f'{x[0]} {x[1]}'.strip())
    def test_cutting(self):
        try: import numpy as np, audio
        except ImportError: self.skipTest('needs the packages')
        R = audio.RATE; x = np.full(70 * R, 3000, dtype=np.int16); x[30 * R:30 * R + R // 2] = 0
        c = audio.shorten(x, [(0, 60 * R), (61 * R, 70 * R)])
        self.assertTrue(all(b - a <= 24 * R for a, b in c)); self.assertEqual((c[0][0], c[-1]), (0, (61 * R, 70 * R)))
        self.assertTrue(all(p[1] == q[0] for p, q in zip(c[:-2], c[1:-1]))); self.assertTrue(any(30 * R <= b <= 30 * R + R // 2 for _, b in c))
    def test_neighbours(self):
        try: import audio
        except ImportError: self.skipTest('needs the packages')
        R = audio.RATE; e = audio.Engine.__new__(audio.Engine); cs = [(0, 10 * R), (int(10.4 * R), 20 * R), (30 * R, 40 * R)]; heard = []
        e.read = lambda pcm, a, b: heard.append((a / R, b / R)) or [[t / 10, t / 10 + 0.1, str(t)] for t in range(400) if a <= t * R / 10 < b]
        got = [e.piece(None, cs, i) for i in range(3)]; self.assertEqual(heard, [(0, 12), (10.4, 20), (30, 40)])
        n = lambda p: [int(w[2]) for w in p]; self.assertEqual([n(p) for p, _ in got], [[*range(102)], [*range(104, 200)], [*range(300, 400)]]); self.assertEqual(n(got[0][1]), [*range(102, 120)])
    def test_seam(self):
        W = lambda *a: [[t, t, w] for t, w in a]
        def go(a, after, b): text.seam(a, after, b); return ' '.join(w[2] for w in a + b)
        self.assertEqual(go(W((1, 'jest'), (1.9, 'tyle')), W((2.3, 'to')), W((2, 'Tyle'), (2.4, 'to'))), 'jest tyle to'); self.assertEqual(go(W((1, 'ręku')), W((2.1, 'ministra')), W((2, 'Ministra,'))), 'ręku ministra,')
        self.assertEqual(go(W((1, 'nie')), [], W((2, 'Nie'))), 'nie Nie'); self.assertEqual(go(W((1, 'a.')), W((2, 'Po')), W((2, 'To'))), 'a. To'); self.assertEqual(go(W((1, 'a')), [], []), 'a')
    def test_two_equal_voices(self):
        try: import numpy as np, speakers
        except ImportError: self.skipTest('needs the packages')
        r = np.random.default_rng(3); a, b = speakers.unit(r.normal(size=(2, 192))); b = speakers.unit(a * 0.6 + b * 0.8); who = [0] * 150 + [1] * 150
        g = speakers.group(speakers.unit(np.array([a, b])[who] + r.normal(size=(300, 192)) * 0.045)); self.assertEqual(len(set(g)), 2)
        g = speakers.group(speakers.unit(a + r.normal(size=(300, 192)) * 0.045)); self.assertEqual(len(set(g)), 1)
    def test_quiet_speaker(self):
        try: import numpy as np, audio
        except ImportError: self.skipTest('needs the packages')
        R = audio.RATE; t = np.arange(20 * R); x = (np.sin(t / 9) * 4000).astype(np.int16); x[10 * R:] //= 100; y = audio.louder(x); loud = lambda z: np.abs(z.astype(int)).max()
        self.assertTrue((y[:7 * R] == x[:7 * R]).all()); self.assertGreater(loud(y[13 * R:]), 1500); self.assertEqual(len(audio.louder(x[:R + 7])), R + 7)
        # A detector that hears only what is loud enough: the second half must be found in the second round, the silence never.
        real = audio.detect; audio.detect = lambda z: [(0, len(z))] if len(z) and loud(z) > 1000 and len(z) < 15 * R else [(0, 10 * R)] if len(z) else []
        try: self.assertEqual(audio.speech(x), [(0, 10 * R), (10 * R, 20 * R)]); x[10 * R:] = 0; self.assertEqual(audio.speech(x), [(0, 10 * R)])
        finally: audio.detect = real
    def test_long_file_speakers(self):
        try: import numpy as np, speakers
        except ImportError: self.skipTest('needs the packages')
        r = np.random.default_rng(1); V = speakers.unit(r.normal(size=(12, 64))); who = ([0] * 10 + [1] * 10) * 230 + [k for k in range(2, 12) for _ in range(8)] + [2] * 60
        g = speakers.group(V[who] + r.normal(size=(len(who), 64)) * 0.03); self.assertEqual(len(set(g)), 3); self.assertEqual(len({(a, b) for a, b in zip(who[:4600], g)}), 2)
        self.assertEqual(len(set(speakers.group(V[[0] * 100 + [1] * 5]))), 2)
    def test_greek(self):
        try: import audio
        except ImportError: self.skipTest('needs the packages')
        with self.assertRaises(audio.Bad): audio.decide(['el'] * 5)
    def test_more_languages(self):
        for l, t in dict(da='Jeg synes, det her er en af de mest interessante emner, og så også fordi det er fyldt med drama, som blev til', sv='Det här är berättelsen om Stockholm och det som hände när jag inte var med',
            cs='Po celých zemích se den po dni přesouvala a výročí se stalo, že který byl předán, když už to bylo', sk='Povedal, že sa to stalo, keď bol doma, a čo ktorý z nich už vie, ako sú na tom', ro='O să facem un episod care o să fie publicat, dar nu este ceva din ce am mai discutat și pe Facebook',
            pl='To jest historia, która się nie wydarzyła, ale jak już wiemy, że to było przez to, co z tym zrobić', hu='Ez az a nap, hogy nem volt egy szó sem, mert azt már csak én tudom', fi='Se on niin että hän oli täällä mutta ei ollut kun ne tulivat',
            es='Se trata de los reyes que por una vez fueron y para el papa', it='Non era una cosa che gli piaceva, ma questo è il più bello della casa', pt='O mapa que não foi dado ao duque, mas uma cópia do mapa que também está em Lisboa').items(): self.assertEqual(text.language(t), l, t)
    def test_decide(self):
        try: from audio import Bad, decide
        except ImportError: self.skipTest('needs the packages')
        self.assertEqual([decide(v) for v in ([], ['es', 'gl', 'es'], ['no', 'da'], ['en', 'ja'], ['ja', 'cy', 'en'], ['ko', 'ja'])], [None, 'es', 'da', 'en', 'en', None])
        with self.assertRaises(Bad): decide(['ja', 'ja', 'en'])
    def test_words(self):
        w = text.to_words([' He', 'llo', ',', ' you', '.'], [0, .1, .2, .5, .7], 10, 12)
        self.assertEqual([x[2] for x in w], ['Hello,', 'you.']); self.assertEqual(w[0][0], 10); self.assertLessEqual(w[0][1], w[1][0]); self.assertLessEqual(w[1][1], 12)
    def test_comma_and_stop(self):
        said = lambda *t: [x[2] for x in text.to_words(list(t), [i / 10 for i in range(len(t))], 0, 3)]
        self.assertEqual(said(' al', ' parecer', ',', '.'), ['al', 'parecer,'])
        self.assertEqual(said(' photos', ' etc', '.', ',', ' de', ' fin', '.'), ['photos', 'etc.,', 'de', 'fin.'])
        self.assertEqual(said(), [])
        a, b = [[0, 1, 'parecer,']], [[1, 2, 'El'], [2, 3, 'perro']]; text.rejoin(a, b, 'es'); self.assertEqual((a[0][2], b[0][2]), ('parecer,', 'el'))
        a, b = [[0, 1, 'parecer,']], [[1, 2, 'Madrid']]; text.rejoin(a, b, 'es'); self.assertEqual(b[0][2], 'Madrid')
    def test_spelling(self):
        W = lambda s, who=None: [[i, i + 1, x, *([who] if who else [])] for i, x in enumerate(s.split())]; R = text.rules(['cloud flare = Cloudflare', 'iPhone', 'jon smith=John van Smyth', 'cloud = Cloud', 'c++ = C++'])
        fix = lambda s: ' '.join(x[2] for x in text.correct(W(s), R))
        self.assertEqual(fix('"Cloud flare, and (cloud Flare\'s) iphone. Cloud. Flare clouds'), '"Cloudflare, and (Cloudflare\'s) iPhone. Cloud. Flare clouds')
        self.assertEqual(fix('Jon Smith\u2019s cloud, flare'), 'John van Smyth\u2019s Cloud, flare'); self.assertEqual(fix(''), ''); self.assertEqual(text.correct(W('a b'), {}), W('a b'))
        self.assertEqual(fix('c++, vitamin c.'), 'C++, vitamin c.')
        x = text.correct(W('hi jon smith.', 'Speaker 1'), R); self.assertEqual([len(w) for w in x], [4] * 4); self.assertEqual((x[1][0], round(x[-1][1], 6)), (1, 3)); self.assertEqual(x[-1][2:], ['Smyth.', 'Speaker 1'])
        y = [[0, 1, 'cloud', 'Speaker 1'], [1, 2, 'flare', 'Speaker 2']]; self.assertEqual([w[2] for w in text.correct(y, R)], ['Cloud', 'flare'])
        for bad in ('= x', 'a =', '...', 'a - b = c'): self.assertRaises(ValueError, text.rules, [bad])
        self.assertEqual(text.timed([[0, 1.234, 'a', 'Speaker 1'], [2, 3, 'b']]), [dict(start=0, end=1.23, word='a', speaker='Speaker 1'), dict(start=2, end=3, word='b')])
    def test_cues(self):
        w = [[i * .5, i * .5 + .4, 'word.' if i % 10 == 9 else 'word'] for i in range(100)]; c = text.cues(w)
        self.assertEqual(sum(len(x['text'].split()) for x in c), 100); self.assertTrue(all(len(x['text']) <= 85 and x['end'] - x['start'] <= 6.6 for x in c))
        self.assertEqual(len(text.paragraphs(c).split()), 100); self.assertEqual(text.cues([]), []); self.assertEqual(text.paragraphs([]), '')
    def test_formats(self):
        c = [dict(start=3661.5, end=3662, text='Hi')]
        self.assertEqual(text.srt(c), '1\n01:01:01,500 --> 01:01:02,000\nHi\n'); self.assertEqual(text.vtt(c), 'WEBVTT\n\n01:01:01.500 --> 01:01:02.000\nHi\n')
        self.assertEqual(text.script('Привет ok'), 'cyrillic'); self.assertIsNone(text.script('123'))
    def test_language(self):
        self.assertEqual(text.language('Se trata de los reyes que por una vez fueron y para el papa'), 'es'); self.assertEqual(text.language('This is the memory that was from the school'), 'en')
        self.assertIsNone(text.language('Tesla Berlin')); w = text.spread('uno dos', 1, 3); self.assertEqual((w[0][0], w[-1][1]), (1, 3))
    def test_speakers(self):
        try: import numpy as np, speakers as S
        except ImportError: self.skipTest('needs numpy')
        r = np.random.default_rng(1); A, B, C = np.eye(3, 64) * 5; who = [0] * 20 + [1] * 15 + [0] * 5 + [2]
        l = S.group([[A, B, C][k] + r.normal(0, .3, 64) for k in who]); self.assertEqual(l.max(), 1); self.assertEqual(len(set(l[:20])), 1); self.assertNotEqual(l[0], l[25]); self.assertEqual(l[0], l[37])
        self.assertEqual(list(S.group([A])), [0]); self.assertEqual(S.group([A] * 6000).max(), 0)
        self.assertEqual(S.windows([(0, 16000), (0, 40000)]), [(0, 16000), (0, 25600), (12800, 38400), (14400, 40000)])
        w = [[k, k + .5, x] for k, x in enumerate('Hi there you all. Yes I do too. Fine.'.split())]; win = [(k * 16000, k * 16000 + 8000) for k in range(9)]
        self.assertEqual(S.label(w, win, [5, 5, 2, 5, 2, 2, 2, 2, 5]), [1, 1, 1, 1, 2, 2, 2, 2, 1]); self.assertEqual(S.label(w[:1], win[:1], [7]), [1]); self.assertEqual(S.label([], win, [1]), [])
    def test_speaker_text(self):
        c = text.cues([[0, 1, 'Hello', 'Speaker 1'], [1, 2, 'there.', 'Speaker 1'], [2, 3, 'Hi.', 'Speaker 2'], [9, 10, 'So.', 'Speaker 2']])
        self.assertEqual([(x['speaker'], x['text']) for x in c], [('Speaker 1', 'Hello there.'), ('Speaker 2', 'Hi.'), ('Speaker 2', 'So.')])
        self.assertEqual(text.paragraphs(c), 'Speaker 1: Hello there.\n\nSpeaker 2: Hi.\n\nSo.'); self.assertIn('\nSpeaker 2: Hi.\n', text.srt(c)); self.assertIn('\nSo.\n', text.vtt(c)); self.assertNotIn('speaker', text.cues([[0, 1, 'a']])[0])
    def test_two_languages(self):
        try: from audio import Engine, RATE
        except ImportError: self.skipTest('needs the packages')
        from concurrent.futures import ThreadPoolExecutor
        def run(langs, hint=None, guess=None):
            e = Engine.__new__(Engine); e.pool = ThreadPoolExecutor(1); e.hear = lambda pcm, c: langs[c[0] // (10 * RATE)]; cs = [(i * 10 * RATE, (i + 1) * 10 * RATE) for i in range(len(langs))]; return e.listen(None, cs, e.votes(None, cs), hint, guess)
        self.assertEqual(run(['en'] * 9), ('en', ['en'] * 9)); self.assertEqual(run(['en'] * 9, 'es'), ('en', ['en'] * 9))
        x = ['en'] * 8 + ['es'] * 4; self.assertEqual(run(x, 'es'), ('es', x)); self.assertEqual(run(x), ('en', x))
        self.assertEqual(run(['es', 'gl', 'es', 'cy', 'es', 'es']), ('es', ['es'] * 6)); self.assertEqual(run([]), (None, [])); self.assertEqual(run(['es', 'en', 'cy', 'es', 'en', 'es'], None, [None, 'en', 'es', 'es', 'en', 'en'])[1], ['es', 'en', 'es', 'es', 'en', 'es'])
    def test_piece_length(self):
        try: import audio
        except ImportError: self.skipTest('needs the packages')
        from concurrent.futures import ThreadPoolExecutor
        import numpy as np
        def longest(heard, lang=None, hint=None):
            e = audio.Engine.__new__(audio.Engine); e.pool = ThreadPoolExecutor(1); e.hear = lambda pcm, c: heard; got = []
            e.read = lambda pcm, a, b: got.append(b - a) or []
            real = audio.speech; audio.speech = lambda pcm: [(i * 5 * audio.RATE, (i * 5 + 4) * audio.RATE) for i in range(24)]
            try: e.words(np.zeros(120 * audio.RATE, np.int16), lang, hint)
            finally: audio.speech = real
            return max(got) / audio.RATE
        self.assertGreater(longest('en'), 20); self.assertGreater(longest('es', 'en'), 20)
        for x in (('es',), ('gl',), ('en', 'es'), ('en', None, 'fr')): self.assertLess(longest(*x), 13)
    def test_shared(self):
        D = 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMn&export=download&confirm=t'
        for a, b in {'https://www.dropbox.com/scl/fi/abc/a.mp3?rlkey=k&dl=0': 'https://www.dropbox.com/scl/fi/abc/a.mp3?rlkey=k&dl=1', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing': D, 'https://drive.google.com/open?id=1AbCdEfGhIjKlMn': D,
                     'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn': None, 'https://x.org/a.mp3?dl=0': None, 'https://notdropbox.com/s/a.mp3?dl=0': None}.items(): self.assertEqual(feeds.shared(a), b or a)
        self.assertEqual([feeds.filename(x) for x in ('attachment; filename="a b.mp3"', "attachment; filename*=UTF-8''%C3%A9.mp3", 'attachment; filename="../../x.mp3"', 'inline', None, 'attachment; filename="été.mp3"'.encode().decode('latin-1'))], ['a b.mp3', 'é.mp3', 'x.mp3', None, None, 'été.mp3'])
unittest.main()
