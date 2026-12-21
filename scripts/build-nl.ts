/**
 * Turns the hand-written Dutch deck (content/nl.txt) and grammar course
 * (content/nl-grammar.txt) into public/data/nl.json and nl-grammar.json.
 * Runs before dev and build, so editing nl.txt is all you need to do.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { parseDutch, parseGrammar } from '../src/lib/data.ts'

const deck = parseDutch(await readFile('content/nl.txt', 'utf8'))
await mkdir('public/data', { recursive: true })
await writeFile('public/data/nl.json', JSON.stringify(deck))
console.log(`nl.json: ${deck.words.length} phrases and words in ${deck.units.length} units`)

const grammar = parseGrammar(await readFile('content/nl-grammar.txt', 'utf8'))
await writeFile('public/data/nl-grammar.json', JSON.stringify(grammar))
console.log(`nl-grammar.json: ${grammar.lessons.length} lessons, ${grammar.exercises.length} exercises`)
