/**
 * Builds the word data the app ships with, from the MIT-licensed
 * "Complete HSK Vocabulary" project (https://github.com/drkameleon/complete-hsk-vocabulary).
 *
 *   npm run data            # downloads complete.json and writes public/data/*.json
 *   npm run data -- <path>  # use a local copy of complete.json instead
 *
 * Output (committed, so normal builds need no network):
 *   public/data/hsk.json   HSK 3.0 (2025 revision, "newest") levels 1-4, ~1,950 words
 *   public/data/dict.json  every word in the source (~11k), used by Quick add
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { toWords, type SourceEntry } from '../src/lib/data.ts'

const SOURCE =
  'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json'

async function load(): Promise<SourceEntry[]> {
  const local = process.argv[2]
  if (local) return JSON.parse(await readFile(local, 'utf8'))
  const res = await fetch(SOURCE)
  if (!res.ok) throw new Error(`Download failed: ${res.status}`)
  return (await res.json()) as SourceEntry[]
}

const source = await load()
const hsk = toWords(source, { maxLevel: 4 })
const dict = toWords(source, { maxLevel: 7, includeUnlevelled: true })

await mkdir('public/data', { recursive: true })
await writeFile('public/data/hsk.json', JSON.stringify(hsk))
await writeFile('public/data/dict.json', JSON.stringify(dict))
console.log(`hsk.json: ${hsk.length} words, dict.json: ${dict.length} words`)
