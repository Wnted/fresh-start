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
        only_new = bool(inp.get('onlyNew')); tell = bool(inp.get('speakers')); max_min = int(inp.get('maxMinutesPerFile') or 0); formats = inp.get('formats', ['segments']) or []; lang = inp.get('language') if inp.get('language') not in (None, '', 'auto') else None
        shows, files = lines(inp.get('podcasts')), lines([*(inp.get('files') or []), *(inp.get('uploads') or [])])
        if not shows and not files: await Actor.fail(status_message='Add at least one podcast or file link.'); return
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
            todo, old = feeds.pick(eps, seen, lines(inp.get('episodeWords')), max(1, int(inp.get('maxEpisodes') or 1)))
            if k in plan: todo = [e for e in eps if e['id'] in plan[k]]
            else: plan[k] = [e['id'] for e in todo]; await Actor.set_value('PLAN', plan)
            await remember(k, old)
            if not eps: await error({'input': s, 'podcast': name}, 'This feed has no episodes with audio')
            jobs += [dict(k=k, id=e['id'], hint=feed_lang, row=dict(input=s, podcast=name, title=e['title'], publishedAt=e['publishedAt'], episodeUrl=e['episodeUrl'], audioUrl=e['audioUrl'])) for e in todo]
        seen = set(await memory.get_value('files') or []) if memory else set()
        for f in files:
            u = feeds.web(f)
            if not u: await error({'input': f}, 'This is not a link'); continue
            if key(u) not in seen: jobs.append(dict(k='files', id=key(u), row=dict(input=f, title=urllib.parse.unquote(os.path.basename(u.split('?')[0])) or None, audioUrl=feeds.shared(u))))

        engine = None; n = minutes = 0; limit = False
        for i, j in enumerate(jobs):
            tag = f"{j['k']}/{j['id']}"
            if tag in done: continue
            fits = Actor.get_charging_manager().calculate_max_event_charge_count_within_limit; can = both(fits(EVENT), fits(SPEAKERS)) if tell else fits(EVENT)
            if can is not None and can < 1: limit = True; break
            name = (j['row']['title'] or 'file')[:60]; at = f'{i + 1} of {len(jobs)}'
            await Actor.set_status_message(f'{at}: loading {name}')
            with tempfile.TemporaryDirectory() as d:
                try:
                    real = await retry(download, j['row']['audioUrl'], f'{d}/in')
                    if j['k'] == 'files' and real: j['row']['title'] = real
                    cap = min([x for x in (max_min, can) if x] or [0]) * 60 or None
                    pcm, full = await asyncio.to_thread(decode, f'{d}/in', f'{d}/raw', cap); os.remove(f'{d}/in')
                    if engine is None: engine = await asyncio.to_thread(Engine, max(1, int(os.environ.get('ACTOR_MEMORY_MBYTES') or 4096) // 4096))
                    await Actor.set_status_message(f'{at}: transcribing {name}')
                    words, spoken = await asyncio.to_thread(engine.words, pcm, lang, j.get('hint'))
                    if tell and words: await asyncio.to_thread(engine.speakers, pcm, words)
                except Exception as e: await error(j['row'], why(e)); continue
                secs = len(pcm) / RATE; del pcm
            if not words: await error(j['row'], 'No speech was found'); continue
            cs = text.cues(words); body = text.paragraphs(cs); count = max(1, math.ceil(secs / 60 - 0.02))
            cut = bool(cap and full and full > secs + 1)
            row = {**j['row'], 'language': spoken, 'text': body, 'wordCount': len(words), 'speakerCount': len({w[3] for w in words}) if tell else None, 'durationSeconds': round(full or secs), 'transcribedSeconds': round(secs), 'complete': not cut,
                   **({'segments': cs} if 'segments' in formats else {}), **({'srt': text.srt(cs)} if 'srt' in formats else {}), **({'vtt': text.vtt(cs)} if 'vtt' in formats else {}),
                   'transcribedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            # Marked as done before charging: if the run stops right here, the buyer is never charged twice.
            await Actor.push_data(row); done.add(tag); await Actor.set_value('DONE', list(done)); await Actor.charge(EVENT, count=count)
            if tell: await Actor.charge(SPEAKERS, count=count)
            await remember(j['k'], [j['id']]); n += 1; minutes += count
        await Actor.set_status_message(f"{n} transcripts, {minutes} minutes of audio{f', {bad} problems' if bad else ''}{'. Stopped at your maximum cost per run' if limit else ''}.", is_terminal=True)


asyncio.run(main())
