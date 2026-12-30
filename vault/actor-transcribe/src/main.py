import asyncio, hashlib, math, os, sys, tempfile, urllib.error, urllib.parse
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apify import Actor
import feeds, text
from audio import RATE, Bad, Engine, decode, download

EVENT, SPEAKERS = 'audio-minute', 'speaker-minute'
key = lambda s: hashlib.sha256(s.strip().encode()).hexdigest()[:40]
lines = lambda x: list(dict.fromkeys(str(s).strip() for s in x or [] if str(s).strip()))


def why(e):
    if isinstance(e, (Bad, ValueError)): return str(e)
    if isinstance(e, urllib.error.HTTPError): return f'The server answered with error {e.code}'
    if isinstance(e, (urllib.error.URLError, OSError)): return f'The link could not be opened ({getattr(e, "reason", None) or e})'
    return f'Unexpected problem ({type(e).__name__})'


def both(a, b):
    """Minutes that fit in the budget when each one costs two events; a and b = how many of each would fit alone."""
    if a is None or b is None: return b if a is None else a
    return a * b // (a + b) if a + b else 0


def published(j, tell, lang):
    """The transcript the podcast itself publishes -> (words, language, seconds). ValueError when it is missing, stops early, or is not what the buyer asked for."""
    for u, kind in j.get('pub') or []:
        try: cs = feeds.parse_transcript(feeds.fetch(u, 20_000_000), kind)
        except (OSError, ValueError, RecursionError): continue
        end = max(c[1] for c in cs); body = ' '.join(c[2] for c in cs); heard = text.language(body)
        if len(body.split()) < 20 or (j.get('secs') and not 0.8 * j['secs'] <= end <= 1.2 * j['secs'] + 60): continue
        if (lang and heard != lang) or (tell and not all(c[3] for c in cs)): continue
        return [[*w, *([c[3]] if tell else [])] for c in cs for w in text.spread(c[2], c[0], c[1])], heard or j.get('hint'), end
    raise ValueError('No usable published transcript')


async def retry(f, *a):
    for k in range(3):
        try: return await asyncio.to_thread(f, *a)
        except (Bad, ValueError): raise
        except OSError as e:
            if k == 2 or (isinstance(e, urllib.error.HTTPError) and e.code < 500 and e.code != 429): raise
        await asyncio.sleep(3 * 2 ** k)


async def main():
    async with Actor:
        inp = await Actor.get_input() or {}
        only_new = bool(inp.get('onlyNew')); tell = bool(inp.get('speakers')); max_min = int(inp.get('maxMinutesPerFile') or 0); total = int(inp.get('maxTotalMinutes') or 0); people = int(inp.get('maxSpeakers') or 0); formats = inp.get('formats', ['segments']) or []; lang = inp.get('language') if inp.get('language') not in (None, '', 'auto') else None
        shows, files = lines(inp.get('podcasts')), lines([*(inp.get('files') or []), *(inp.get('uploads') or [])])
        source = str(inp.get('dataset') or '').strip()
        if not shows and not files and not source: await Actor.fail(status_message='Add at least one podcast, file link or dataset.'); return
        try: start = feeds.since(inp.get('publishedSince'))
        except ValueError as e: await Actor.fail(status_message=f'Only episodes published since: {e}.'); return
        try: spelling = text.rules(lines(inp.get('spelling')))
        except ValueError as e: await Actor.fail(status_message=f'Spelling of names: {e}.'); return
        memory = await Actor.open_key_value_store(name='transcripts-seen') if only_new else None
        # Finished work of this run, so a run that Apify moves to another server does not do or charge it twice.
        done = set(await Actor.get_value('DONE') or []); jobs = []; bad = 0
        # The episodes chosen at the first start: choosing again after a move would add newer or older ones beyond maxEpisodes.
        plan = await Actor.get_value('PLAN') or {}

        async def error(row, msg):
            nonlocal bad
            bad += 1; Actor.log.warning(f"{row.get('title') or row.get('input')}: {msg}"); await Actor.push_data({**row, 'error': msg})

        async def remember(k, ids):
            if memory and ids: await memory.set_value(k, list(dict.fromkeys([*(await memory.get_value(k) or []), *ids]))[-20000:])

        for s in shows:
            try: name, feed_lang, eps = await retry(feeds.load, s)
            except Exception as e: await error({'input': s}, why(e)); continue
            k = 'show-' + key(s); seen = await memory.get_value(k) if memory else None
            todo, old = feeds.pick(eps, seen, lines(inp.get('episodeWords')), max(1, int(inp.get('maxEpisodes') or 1)), start)
            if k in plan: todo = [e for e in eps if e['id'] in plan[k]]
            else: plan[k] = [e['id'] for e in todo]; await Actor.set_value('PLAN', plan)
            await remember(k, old)
            if not eps: await error({'input': s, 'podcast': name}, 'This feed has no episodes with audio')
            jobs += [dict(k=k, id=e['id'], hint=feed_lang, pub=e['transcripts'] if inp.get('publisherTranscripts') else None, secs=e['feedSeconds'], row=dict(input=s, podcast=name, title=e['title'], publishedAt=e['publishedAt'], episodeUrl=e['episodeUrl'], audioUrl=e['audioUrl'])) for e in todo]
        seen = set(await memory.get_value('files') or []) if memory else set()
        for f in files:
            u = feeds.web(f)
            if not u: await error({'input': f}, 'This is not a link'); continue
            if key(u) not in seen: jobs.append(dict(k='files', id=key(u), row=dict(input=f, title=urllib.parse.unquote(os.path.basename(u.split('?')[0])) or None, audioUrl=feeds.shared(u))))
        if source:
            if 'dataset' not in plan:
                try: rows = [x async for x in (await Actor.open_dataset(id=source)).iterate_items(limit=20000)]
                except Exception as e: Actor.log.warning(f'{type(e).__name__}: {e}'); rows = None; await error({'input': source}, 'This dataset could not be opened. Choose it in the input, so that this Actor may read it')
                if rows is not None:
                    found = feeds.from_rows(rows); Actor.log.info(f'Dataset: {len(rows)} rows, {len(found)} with a different audio or video link')
                    if not found: await error({'input': source}, 'No row of this dataset has a link to an audio or video file' if rows else 'This dataset is empty')
                    plan['dataset'] = [x for x in found if key(x['key']) not in seen]; await Actor.set_value('PLAN', plan)
            jobs += [dict(k='files', id=key(x['key']), row=dict(input=source, title=x['title'], sourceUrl=x['page'], audioUrl=feeds.shared(x['audio']))) for x in plan.get('dataset', [])]

        # After a move to another server the minutes sold before it count too.
        engine = None; n = minutes = 0; limit = ''; before = Actor.get_charging_manager().get_charged_event_count(EVENT) if total else 0
        for i, j in enumerate(jobs):
            tag = f"{j['k']}/{j['id']}"
            if tag in done: continue
            fits = Actor.get_charging_manager().calculate_max_event_charge_count_within_limit; can = both(fits(EVENT), fits(SPEAKERS)) if tell else fits(EVENT)
            if can is not None and can < 1: limit = 'your maximum cost per run'; break
            left = total - before - minutes if total else None
            if left is not None and left < 1: limit = 'your maximum minutes per run'; break
            name = (j['row']['title'] or 'file')[:60]; at = f'{i + 1} of {len(jobs)}'
            await Actor.set_status_message(f'{at}: loading {name}')
            theirs = None; cap = min([x for x in (max_min, can, left) if x] or [0]) * 60 or None
            if j.get('pub'):
                try: theirs = await asyncio.to_thread(published, j, tell, lang)
                except ValueError as e: Actor.log.info(f'{name}: {e}, so the audio is transcribed')
            if theirs:
                words, spoken, full = theirs; secs = min(full, cap or full); words = [w for w in words if w[0] < secs]
            else:
              with tempfile.TemporaryDirectory() as d:
                try:
                    real = await retry(download, j['row']['audioUrl'], f'{d}/in')
                    if j['k'] == 'files' and real and 'sourceUrl' not in j['row']: j['row']['title'] = real
                    pcm, full = await asyncio.to_thread(decode, f'{d}/in', f'{d}/raw', cap); os.remove(f'{d}/in')
                    if engine is None: engine = await asyncio.to_thread(Engine, max(1, int(os.environ.get('ACTOR_MEMORY_MBYTES') or 4096) // 4096))
                    await Actor.set_status_message(f'{at}: transcribing {name}')
                    words, spoken = await asyncio.to_thread(engine.words, pcm, lang, j.get('hint'))
                    if tell and words: await asyncio.to_thread(engine.speakers, pcm, words, people)
                except Exception as e: await error(j['row'], why(e)); continue
                secs = len(pcm) / RATE; del pcm
            if not words: await error(j['row'], 'No speech was found'); continue
            words = text.correct(words, spelling); cs = text.cues(words); body = text.paragraphs(cs); count = max(1, math.ceil(secs / 60 - 0.02))
            cut = bool(cap and full and full > secs + 1)
            row = {**j['row'], 'language': spoken, 'text': body, 'wordCount': len(words), 'speakerCount': len({w[3] for w in words}) if tell else None, 'durationSeconds': round(full or secs), 'transcribedSeconds': round(secs), 'complete': not cut, 'transcriptSource': 'podcast' if theirs else 'speech recognition',
                   **({'segments': cs} if 'segments' in formats else {}), **({'words': text.timed(words)} if 'words' in formats else {}), **({'srt': text.srt(cs)} if 'srt' in formats else {}), **({'vtt': text.vtt(cs)} if 'vtt' in formats else {}),
                   'transcribedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            # Marked as done before charging: if the run stops right here, the buyer is never charged twice.
            await Actor.push_data(row); done.add(tag); await Actor.set_value('DONE', list(done)); await Actor.charge(EVENT, count=count)
            if tell and not theirs: await Actor.charge(SPEAKERS, count=count)
            await remember(j['k'], [j['id']]); n += 1; minutes += count
        await Actor.set_status_message(f"{n} transcripts, {minutes} minutes of audio{f', {bad} problems' if bad else ''}{f'. Stopped at {limit}' if limit else ''}.", is_terminal=True)


asyncio.run(main())
