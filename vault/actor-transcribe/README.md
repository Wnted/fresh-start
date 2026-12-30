# Podcast & audio transcription: RSS feeds, MP3 and video to text

Turn podcast episodes, audio files and video files into **text with punctuation, timestamps and subtitles**. Paste an RSS feed, an Apple Podcasts link or links to files, upload your own, or choose the dataset of another scraper. No API key needed.

Made for newsletters and media monitoring, show notes, SEO pages, subtitles, research, and for feeding podcasts to an AI.

## What you get
One row per episode or file: `podcast`, `title`, `publishedAt`, `language`, the full `text` in paragraphs, `wordCount`, `durationSeconds`, `segments` with start and end times, and, if you want them, `srt` and `vtt` subtitles and `words` (every word with its own start and end time, for cutting video and karaoke captions).

## Who says what
Turn on **Tell speakers apart** and the text, segments and subtitles say who is talking:

> **Speaker 4:** And joining me to talk about all of this is indicator host Waylon Wong. Hi, Waylon.
> **Speaker 5:** Is it like thumb on the nose?

In our test with the first 10 minutes of 8 talk recordings that were not used for tuning (VoxConverse, 2 to 14 speakers), 4.6% of the speech went to the wrong speaker. In 4 whole meetings of 27 to 49 minutes with 4 people (AMI, also not used for tuning) it was 3.6%. It works best with 2 to 5 clear voices. In files over about 12 minutes, someone who speaks for less than 0.4% of the time (15 seconds in an hour) is counted with the most similar voice. If you know how many people talk, fill in **Maximum number of speakers**, so that nobody is split into extra voices. In large groups similar voices can be joined, and people talking at the same time get one label.

## Names spelled your way
Speech recognition often misspells names and brands. Fill in **Spelling of names and terms** once and every transcript, subtitle and segment uses it, at no extra cost:

```
cloud flare = Cloudflare
jon smith = John Smyth
iPhone
```
Left is what the transcript says now, right is what it should say. It changes exactly these words and does not guess at similar ones. A line without `=` only sets the capitals.

## Price
**$0.006 per started minute of audio.** That is $0.36 for one hour. Telling speakers apart adds $0.002 per minute ($0.12 for one hour), only when you turn it on.

- Files that cannot be read or have no speech are free.
- Set a maximum cost per run and the run stops there. The last file is then transcribed up to your limit and marked `complete: false`.
- **Maximum minutes per run** stops after a number of minutes in total, **Maximum minutes per file** takes only the start of each file.
- Try it with **Maximum minutes per file** set to 5.

## Transcribe what another scraper found
Run a scraper that gives direct links to audio or video files, then choose its dataset under **Dataset of another scraper**. The rows with a file link (`videoUrl`, `audioUrl`, `mediaUrls`, `downloadUrl` and similar fields, or any link that ends in mp3, mp4 and so on) are transcribed, each file once. Every transcript has the `title` and the `sourceUrl` of the post, so you can put the two tables together.

- Rows with only a link to a web page, such as a YouTube watch page, are skipped and cost nothing.
- File links of social networks often expire after some hours, so start this soon after the scraper.
- With **Only new** turned on, a post that was transcribed before is skipped, even when its file link has changed.

## Every new episode, automatically
1. Add your podcasts and turn on **Only new episodes since the last run**.
2. Save it as a task and add a schedule, for example every morning.
3. Connect a webhook, Zapier, Make or Google Sheets.

The first run gives the newest episodes. Later runs only cost something when there is a new episode.

## The podcast's own transcript
Some shows publish a transcript with every episode: at the end of 2026 it was 23 of the top 50 podcasts in Germany, but only 4 in the United States and 1 in Spain. Turn on **Use the podcast's own transcript when there is one** and such an episode takes seconds instead of minutes, at the same price per minute. `transcriptSource` says where each text comes from. Many of these transcripts are made by software too, so they are not always better than ours, and their word times are estimated from the lines. If one is missing, stops early or is in another language than you chose, the audio is transcribed as usual.

## Languages
English, Spanish, German, French, Italian, Portuguese, Dutch, Polish, Ukrainian, Russian, Czech, Slovak, Slovenian, Croatian, Bulgarian, Romanian, Hungarian, Danish, Swedish, Finnish, Estonian, Latvian, Lithuanian and Maltese. The language is recognised automatically.

Other languages, such as Greek, Chinese, Japanese, Arabic or Hindi, do not work.

## How accurate is it?
We measured it with 40 read sentences per language from Google's public FLEURS test set (6 to 10 minutes each), with the language recognised automatically:

<!-- wer -->
| Words wrong, missing or extra | Languages |
|---|---|
| under 5% | Italian 2.9%, Spanish 3.7%, Portuguese 3.9%, German 4.6% |
| 5 to 8% | English 5.8%, Russian 6.7%, Ukrainian 6.9%, French 7.7% |
| 8 to 12% | Polish 8.5%, Dutch 8.6%, Bulgarian 11.4%, Croatian 11.6% |
| 12 to 18% | Slovak 12.1%, Czech 13.0%, Finnish 14.6%, Romanian 15.9%, Swedish 16.9% |
| over 18% | Estonian 18.8%, Hungarian 19.6%, Danish 24.5%, Lithuanian 25.4%, Maltese 25.9%, Slovenian 29.0%, Latvian 31.9% |
<!-- /wer -->

Different spellings of the same word ("twelve" and "12", "colour" and "color") count as mistakes here. In the last row expect to correct the text by hand: try a short file first. With 40 sentences the numbers are a rough guide. Real podcasts with music, noise or people talking at once can be worse.

## Good to know
- English advertisements around an episode in another language are recognised as such. In other files with several languages, short passages can be written in the wrong one.
- If a transcript slides into another language, choose English, Spanish, German or French under **Language**.
- Very quiet speakers next to a loud one are listened to again, amplified, so far fewer of their sentences are missed.
- Song lyrics are not reliable.
- Names and rare words can be misspelled, as with every speech recognition. Correct the ones that come back with **Spelling of names and terms**.
- For repaired passages in Spanish, German and French the word times are estimated, so subtitles can be off by a few seconds there.
- One hour of audio takes about 5 to 15 minutes with 4 GB of memory, longer when many passages need repair. 8 GB is about twice as fast.
- Upload files (mp3, m4a, wav, ogg, flac, mp4, mov, webm and more) or paste direct links. Dropbox and Google Drive share links work when anyone with the link can open the file. Links to web pages such as YouTube, Instagram or Spotify do not work.
- Only use audio that you may transcribe. The rights to an episode stay with its makers.

## Speech models
NVIDIA Parakeet TDT 0.6B v3 and Canary 180M Flash (both CC-BY-4.0), and 3D-Speaker CAM++ (Apache-2.0) for the voices, run with sherpa-onnx. The audio is processed inside your run and not sent to another AI service.

<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{ACTOR~}}/run-sync-get-dataset-items" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"files": ["https://example.com/interview.mp3"], "maxMinutesPerFile": 0, "formats": ["segments", "srt"]}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{ACTOR}}`.

## Questions
**How do I turn an MP3 into text?** Upload it, or paste its link under **Audio or video files**, and start. Dropbox and Google Drive share links work too. MP4, M4A, WAV and other formats work the same way.

**How do I transcribe a whole podcast?** Paste its RSS feed or Apple Podcasts link and raise **Episodes per podcast**. **Only episodes published since** takes a date or a time such as 7 days.

**Can I make subtitles?** Yes. Choose `srt` or `vtt` as an output format.

**Can I get a time for every word?** Yes. Choose `words` as an output format: each word comes with its start and end time and, with speaker labels on, its speaker.

**Do I need an OpenAI key?** No. The speech models run inside the Actor.
<!-- /api -->

## Problems or wishes
Open an issue on the **Issues** tab.
