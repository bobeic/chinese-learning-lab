# Language Learning Lab

A personal Anki-style flashcard app for **Chinese** (simplified, reading + handwriting) and
**Dutch** (Netherlands, speaking), for an iPhone and a laptop. Switch language at the top of any tab;
each language has its own words, schedule and daily limit.

**Chinese**
- **Reading cards:** see the characters, recall the sound and meaning.
- **Writing cards:** see the pinyin and meaning, write each character with your finger. Every
  stroke is checked for shape, order and direction, and the app suggests a grade.
- HSK 3.0 word lists (2025 revision, levels 1–4, 1,950 words) plus your own words.

**Dutch**
- **Recognise cards:** hear and read the Dutch, recall what it means.
- **Say it cards:** see the English, say the Dutch out loud, then check against the audio.
- A starter deck of 420 phrases and words in 17 units, written for talking with family
  (greetings, family, food, weather, asking about their lives), in `content/nl.txt`.
- **Grammar tab:** 16 short lessons (zijn/hebben, word order, de/het, plurals, niet/geen, past tense,
  separable verbs…). Read one, tap "Start practising", and its fill-the-gap cards join your daily
  study (4 new a day, scheduled like any other card). Lessons are in `content/nl-grammar.txt`.

**Both**
- FSRS scheduling (the algorithm modern Anki uses), via [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
- Study modes: both card types, recognising only, or writing/speaking only.
- Works offline once installed to the home screen.
- **Sync** between phone and laptop (Progress → Sync): link devices with a private sync code. Every
  answer is copied to the other device and merged, so nothing studied on either one is lost.

Live app: https://bobeic.github.io/language-learning-lab/ (Safari → Share → Add to Home Screen).

## Commands

```
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run typecheck
npm run build      # static site in dist/
npm run data       # rebuild public/data/hsk.json + dict.json from the HSK source (needs network)
npm run data:nl    # rebuild nl.json + nl-grammar.json from content/ (also runs on dev/build)
```

## Editing the Dutch deck

`content/nl.txt` is plain text: `Dutch | English | optional tip`, grouped under
`# Unit N: Title` headings, in the order you'll learn them. Add or fix lines and push.

`content/nl-grammar.txt` holds the grammar lessons: `## Lesson N: Title`, `after: <unit>`,
`> explanation` paragraphs (`**bold**` works), `eg: Dutch | English` examples and
`ex: Ik ___ moe. (zijn) | ben | I am tired.` exercises (several answers: `ben/is`).

## Sync setup (once)

1. In Supabase: SQL Editor → New query → paste `supabase/setup.sql` → Run.
2. Put the Project URL and the **publishable** (or legacy anon) key in `src/config.ts`. Both are public
   by design; never use the secret / service_role key.
3. In the app: Progress → Sync → "Turn on sync" on one device, then type the code (or open the link) on the other.

## Data and credits

- Chinese word lists and dictionary: [Complete HSK Vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT).
- Stroke order and quizzes: [Hanzi Writer](https://hanziwriter.org/) (MIT) with
  [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data), from
  [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (Arphic Public License).
- Dutch deck and grammar lessons: written for this app by Claude. Worth checking unusual phrases with a native speaker.
- Audio: the device's built-in text-to-speech (zh-CN and nl-NL voices).
- Scheduling: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT).
