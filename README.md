# Chinese Learning Lab

A personal Anki-style flashcard app for **simplified Chinese**, built for practising both
**reading** and **handwriting** on an iPhone and a laptop.

- **Reading cards:** see the characters, recall the sound and meaning, grade yourself.
- **Writing cards:** see the pinyin and meaning (and hear it), write each character with your
  finger. Every stroke is checked for shape, order and direction, and the app suggests a grade
  from your mistakes.
- **FSRS scheduling** (the algorithm modern Anki uses), via [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs).
- **HSK 3.0 word lists** (2025 revision, levels 1–4, 1,950 words) plus your own words.
- **Study modes:** both, reading only, or writing only.
- **Works offline** once installed to the home screen.

Live app: https://bobeic.github.io/chinese-learning-lab/ (Safari → Share → Add to Home Screen).

## Commands

```
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run typecheck
npm run build      # static site in dist/
npm run data       # rebuild public/data/*.json from the HSK source (needs network)
```

## Data and credits

- Word lists and dictionary: [Complete HSK Vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT).
- Stroke order and quizzes: [Hanzi Writer](https://hanziwriter.org/) (MIT) with
  [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data), from
  [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (Arphic Public License).
- Scheduling: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (MIT).
