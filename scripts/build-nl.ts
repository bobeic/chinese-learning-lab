/**
 * Turns the hand-written Dutch deck (content/nl.txt) into public/data/nl.json.
 * Runs before dev and build, so editing nl.txt is all you need to do.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { parseDutch } from '../src/lib/data.ts'

const deck = parseDutch(await readFile('content/nl.txt', 'utf8'))
await mkdir('public/data', { recursive: true })
await writeFile('public/data/nl.json', JSON.stringify(deck))
console.log(`nl.json: ${deck.words.length} phrases and words in ${deck.units.length} units`)
