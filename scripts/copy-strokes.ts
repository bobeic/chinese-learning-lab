/**
 * Copies stroke data for every character in the HSK 1-4 list from the
 * hanzi-writer-data package into public/strokes/, so it ships with the app
 * and works offline. Runs before `dev` and `build`; the output is gitignored.
 */
import { readFile, mkdir, copyFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { hanziOf } from '../src/lib/data.ts'
import type { Word } from '../src/lib/types.ts'

const require = createRequire(import.meta.url)
const dataDir = dirname(require.resolve('hanzi-writer-data/package.json'))
const words: Word[] = JSON.parse(await readFile('public/data/hsk.json', 'utf8'))
const chars = new Set(words.flatMap((w) => hanziOf(w.hanzi)))

await mkdir('public/strokes', { recursive: true })
let missing = 0
for (const ch of chars) {
  await copyFile(join(dataDir, `${ch}.json`), join('public/strokes', `${ch}.json`)).catch(() => missing++)
}
console.log(`strokes: copied ${chars.size - missing} characters${missing ? `, ${missing} missing` : ''}`)
