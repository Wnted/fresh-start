# Podcast & audio transcription: RSS feeds, MP3 and video to text

Turn podcast episodes, audio files and video files into **text with punctuation, timestamps and subtitles**. Paste an RSS feed, an Apple Podcasts link or direct links to files. No API key needed.

Made for newsletters and media monitoring, show notes, SEO pages, subtitles, research, and for feeding podcasts to an AI.

## What you get
One row per episode or file: `podcast`, `title`, `publishedAt`, `language`, the full `text` in paragraphs, `wordCount`, `durationSeconds`, `segments` with start and end times, and, if you want them, `srt` and `vtt` subtitles.

## Price
**$0.004 per started minute of audio.** That is about $0.24 for one hour.

- Files that cannot be read or have no speech are free.
- Set a maximum cost per run and the run stops there. The last file is then transcribed up to your limit and marked `complete: false`.
- Try it with **Maximum minutes per file** set to 5.

## Every new episode, automatically
1. Add your podcasts and turn on **Only new episodes since the last run**.
2. Save it as a task and add a schedule, for example every morning.
3. Connect a webhook, Zapier, Make or Google Sheets.

The first run gives the newest episodes. Later runs only cost something when there is a new episode.

## Languages
English, Spanish, German, French, Italian, Portuguese, Dutch, Polish, Ukrainian, Russian, Czech, Slovak, Slovenian, Croatian, Bulgarian, Romanian, Hungarian, Greek, Danish, Swedish, Finnish, Estonian, Latvian, Lithuanian and Maltese. The language is recognised automatically.

Other languages, such as Chinese, Japanese, Arabic or Hindi, do not work.

## Good to know
- One language per file works best. In a file with several languages, short passages can be written in the wrong one.
- If a transcript slides into another language, choose English, Spanish, German or French under **Language**.
- Accuracy differs by language. Expect more mistakes in smaller languages such as Danish and Swedish: try a short file first.
- Speakers are not told apart, and song lyrics are not reliable.
- Names and rare words can be misspelled, as with every speech recognition.
- For repaired passages in Spanish, German and French the word times are estimated, so subtitles can be off by a few seconds there.
- One hour of audio takes about 5 minutes with 4 GB of memory. 8 GB is about twice as fast.
- Files need a direct link (mp3, m4a, wav, ogg, flac, mp4, mov, webm and more). Links to web pages such as YouTube, Instagram or Spotify do not work.
- Only use audio that you may transcribe. The rights to an episode stay with its makers.

## Speech models
NVIDIA Parakeet TDT 0.6B v3 and Canary 180M Flash (both CC-BY-4.0), run with sherpa-onnx. The audio is processed inside your run and not sent to another AI service.

## Problems or wishes
Open an issue on the **Issues** tab.
