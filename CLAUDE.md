# CLAUDE.md

Briefing for Claude sessions working in this repo. The plan lives in Toby's Notion
("Plan: our own Chinese flashcard app", under the Chinese reading & writing plan page).

## What this is

A personal Anki clone for simplified Chinese: reading cards and handwriting cards
(stroke-order checked with Hanzi Writer), FSRS scheduling, installable PWA for iPhone + laptop.
Just for Toby, so no accounts, no deck import/export for now. Speaking practice may come later.

## Stack

- TypeScript, Vite, vanilla DOM (no framework), Node 22. PWA via vite-plugin-pwa.
- `ts-fsrs` v6 (FSRS-7) for scheduling, `hanzi-writer` for stroke quizzes, `idb` for IndexedDB.
- Hosted free on GitHub Pages (`pages.yml` deploys on every push to main).
- Tests: Vitest (`fake-indexeddb` for the DB layer).

## Layout

```
src/lib/     DOM-free logic (unit tested): srs.ts (queue + FSRS), data.ts, db.ts, stats.ts, pinyin.ts
src/ui/      screens: study.ts, words.ts, add.ts, progress.ts
src/app.ts   shared state, loading, settings
scripts/     build-data.ts (HSK lists -> public/data), copy-strokes.ts (stroke JSON -> public/strokes)
public/data  hsk.json (HSK 1-4) and dict.json (quick add), committed
```

## Rules

- Keep logic in `src/lib/` and test it. Small PRs; explain *why* in PR descriptions (Toby is learning).
- The review log (`reviews` store) is append-only: it is the source of truth for future sync.
  Never rewrite or merge logs; card state can always be rebuilt from them.
- Keep it free to run. Never commit secrets. Sync will use Supabase with only the public anon key in the app.
- Every word gets a reading card. Writing cards are on for HSK levels up to a setting (default 2),
  your own words, and any word switched on by hand (`manual` flag).

## Next up

1. Sync between devices via Supabase (append-only review log + device id).
2. Daily summary row to the Notion study log (needs a small server function; not from the browser).
3. Speaking practice, sentence cards, leech list.
