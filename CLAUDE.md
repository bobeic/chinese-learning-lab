# CLAUDE.md

Briefing for Claude sessions working in this repo. The Chinese plan lives in Toby's Notion
("Plan: our own Chinese flashcard app", under the Chinese reading & writing plan page).

## What this is

Language Learning Lab (renamed from Chinese Learning Lab, Dec 2026): a personal Anki clone, installable
PWA for iPhone + laptop, FSRS scheduling, one language shown at a time (switch at the top).
- **Chinese** (simplified): reading cards + handwriting cards (stroke-order checked with Hanzi Writer). HSK 3.0 L1-4.
- **Dutch** (Netherlands, from scratch, goal: talk with grandparents in ~a year): recognise cards
  (hear/read → meaning) and "say it" cards (English → say Dutch aloud, check with TTS). Deck in `content/nl.txt`.
  Grammar: lessons in `content/nl-grammar.txt` (Grammar tab); each exercise is a `cloze` card
  (type the missing word), on only for lessons he has started (`nlLessonsStarted`), 4 new a day.
- Budget: ~15 min/day per language. Just for Toby: no accounts, no deck import/export for now.

## Stack

- TypeScript, Vite, vanilla DOM (no framework), Node 22. PWA via vite-plugin-pwa.
- `ts-fsrs` v6 (FSRS-7) for scheduling, `hanzi-writer` for stroke quizzes, `idb` for IndexedDB.
- Hosted free on GitHub Pages (`pages.yml` deploys on every push to main).
- Tests: Vitest (`fake-indexeddb` for the DB layer).

## Layout

```
src/lib/     DOM-free logic (unit tested): srs.ts (queue + FSRS), data.ts, db.ts, stats.ts, pinyin.ts, sync.ts
src/ui/      screens: study.ts, words.ts, grammar.ts, add.ts, progress.ts; lang.ts (switch, labels, audio)
src/app.ts   shared state, loading, settings, per-language queues, runSync/syncSoon
src/config.ts  Supabase URL + publishable key (public)
supabase/    setup.sql: tables + lab_push/lab_pull functions (run once in the SQL Editor)
content/     nl.txt: the Dutch deck, hand-edited ("Dutch | English | tip" under "# Unit N: Title")
             nl-grammar.txt: grammar lessons + fill-the-gap exercises (ids nl:g<lesson>.<n>)
scripts/     build-data.ts (HSK lists -> public/data), build-nl.ts (nl.txt -> nl.json, nl-grammar.txt -> nl-grammar.json), copy-strokes.ts
public/data  hsk.json, dict.json (Chinese quick add), nl.json; committed
```

## Rules

- Keep logic in `src/lib/` and test it. Small PRs; explain *why* in PR descriptions (Toby is learning).
- The review log (`reviews` store) is append-only: it is the source of truth for future sync.
  Never rewrite or merge logs; card state can always be rebuilt from them.
- Keep it free to run. Never commit secrets. Sync will use Supabase with only the public anon key in the app.
- Every word gets a reading card plus one "produce" card: `write` for Chinese, `say` for Dutch
  (`PRODUCE_KIND`). Chinese writing is on for HSK levels up to a setting (default 2), your own words,
  and any word switched on by hand (`manual` flag). Dutch speaking cards are always on by default.
- Dutch word ids are prefixed `nl:`; Chinese ids are the characters. Words without `lang` are Chinese.
- The IndexedDB name stays `chinese-learning-lab` so existing progress is kept.
- Sync (`src/lib/sync.ts`): devices share a private sync code. Answers are a union (server ignores
  duplicates); cards touched by remote answers are rebuilt by replaying their logs (`replayCard`).
  Undo sends a tombstone. Settings (minus `language`), own words and hand switches: newest wins.
  Tables have RLS on with no policies; the app only calls the two security-definer functions.

## Next up

1. Daily summary row to the Notion study log (needs a small server function; not from the browser).
2. Speaking practice, sentence cards, leech list.
