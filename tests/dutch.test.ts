import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseDutch } from '../src/lib/data'
import { answer, buildQueue, makeScheduler, newPerDay, reconcileCards } from '../src/lib/srs'
import { DEFAULT_SETTINGS, type Card, type Word } from '../src/lib/types'
import { word } from './helpers'

describe('parseDutch', () => {
  it('reads units, phrases, meanings and tips in order', () => {
    const deck = parseDutch(`# a comment
# Unit 1: Hello
Hallo! | Hello!
Goedemorgen! | Good morning! | throaty g

# Unit 2: Family
de oma | the grandma`)
    expect(deck.units).toEqual([
      { level: 1, title: 'Hello' },
      { level: 2, title: 'Family' },
    ])
    expect(deck.words.map((w) => [w.id, w.level, w.freq])).toEqual([
      ['nl:Hallo!', 1, 0],
      ['nl:Goedemorgen!', 1, 1],
      ['nl:de oma', 2, 2],
    ])
    expect(deck.words[1]).toMatchObject({ text: 'Goedemorgen!', lang: 'nl', forms: [{ meanings: ['Good morning!'] }], tip: 'throaty g' })
  })

  it('reports bad lines with their line number', () => {
    expect(() => parseDutch('# Unit 1: A\nno english here')).toThrow('line 2')
    expect(() => parseDutch('hallo | hello')).toThrow('before the first')
    expect(() => parseDutch('# Unit 1: A\nja | yes\nja | yes')).toThrow('twice')
  })

  it('parses the real deck', () => {
    const deck = parseDutch(readFileSync('content/nl.txt', 'utf8'))
    expect(deck.units.length).toBeGreaterThan(10)
    expect(deck.words.length).toBeGreaterThan(300)
  })
})

describe('Dutch cards', () => {
  const nl = (text: string, level = 1): Word => ({ ...word(`nl:${text}`, level), text, lang: 'nl' })

  it('gives Dutch words a recognise card and a speaking card, both on', () => {
    const cards = reconcileCards([nl('hallo')], new Map(), { ...DEFAULT_SETTINGS, writingUpToLevel: 0 })
    expect(cards.map((c) => [c.id, c.enabled])).toEqual([
      ['nl:hallo:read', true],
      ['nl:hallo:say', true],
    ])
  })

  it('keeps languages apart and uses each language’s daily limit', async () => {
    const settings = { ...DEFAULT_SETTINGS, newWordsPerDay: 3, nlNewWordsPerDay: 1 }
    const words = [word('一'), word('二'), nl('hallo'), nl('doei')]
    const cards = new Map<string, Card>()
    for (const c of reconcileCards(words, cards, settings)) cards.set(c.id, c)
    const nlOrder = new Map([['nl:hallo', 0], ['nl:doei', 1]])
    const now = new Date(2026, 11, 19, 12)
    const q = buildQueue([...cards.values()], nlOrder, { dayStartHour: 4, perDay: newPerDay(settings, 'nl') }, now)
    expect(q.fresh.map((c) => c.id)).toEqual(['nl:hallo:read'])

    // Next day the speaking card for yesterday's phrase is offered, and Chinese reviews never leak in.
    const s = await makeScheduler(settings)
    const yesterday = new Date(now.getTime() - 86400_000)
    cards.set('nl:hallo:read', answer(s, cards.get('nl:hallo:read')!, 3, yesterday, { deviceId: 'd', durationMs: 1 }).card)
    cards.set('一:read', answer(s, cards.get('一:read')!, 1, now, { deviceId: 'd', durationMs: 1 }).card)
    const next = buildQueue([...cards.values()], nlOrder, { dayStartHour: 4, perDay: 1 }, now, 'produce')
    expect(next.fresh.map((c) => c.id)).toEqual(['nl:hallo:say'])
    expect(next.due).toEqual([])
  })
})

import { checkAnswer, fillGap, parseGrammar } from '../src/lib/data'

describe('grammar course', () => {
  const src = `# comment
## Lesson 1: To be
after: 1
> **ik ben**, jij bent
eg: Ik ben moe. | I'm tired.
ex: Ik ___ Toby. | ben | I am Toby.
ex: ___ je moe? | ben | Are you tired?
## Lesson 2: Modals
ex: ___ je dat herhalen? (kunnen) | kun/kan | Can you repeat that?`

  it('parses lessons, examples and exercises', () => {
    const g = parseGrammar(src)
    expect(g.lessons.map((l) => [l.n, l.title, l.after, l.body.length, l.examples.length])).toEqual([
      [1, 'To be', 1, 1, 1],
      [2, 'Modals', null, 0, 0],
    ])
    expect(g.exercises.map((e) => [e.id, e.grammar])).toEqual([
      ['nl:g1.1', { lesson: 1, answers: ['ben'] }],
      ['nl:g1.2', { lesson: 1, answers: ['ben'] }],
      ['nl:g2.1', { lesson: 2, answers: ['kun', 'kan'] }],
    ])
  })

  it('rejects malformed lines', () => {
    expect(() => parseGrammar('ex: a ___ | b | c')).toThrow('before the first')
    expect(() => parseGrammar('## Lesson 1: A\nex: no gap | b | c')).toThrow('line 2')
    expect(() => parseGrammar('## Lesson 1: A\nwhat is this')).toThrow('line 2')
  })

  it('parses the real course', () => {
    const g = parseGrammar(readFileSync('content/nl-grammar.txt', 'utf8'))
    expect(g.lessons.length).toBeGreaterThanOrEqual(15)
    expect(g.exercises.every((e) => e.text.includes('___'))).toBe(true)
  })

  it('checks answers ignoring case, spaces and punctuation', () => {
    expect(checkAnswer(' Ben ', ['ben'])).toBe(true)
    expect(checkAnswer('kan', ['kun', 'kan'])).toBe(true)
    expect(checkAnswer('auto’s', ["auto's"])).toBe(true)
    expect(checkAnswer('bent', ['ben'])).toBe(false)
    expect(checkAnswer('', ['ben'])).toBe(false)
  })

  it('fills the gap for audio, dropping the hint in brackets', () => {
    expect(fillGap('___ je dat herhalen? (kunnen)', 'kun')).toBe('Kun je dat herhalen?')
    expect(fillGap('Ik ___ Toby.', 'ben')).toBe('Ik ben Toby.')
  })

  it('only offers exercises from lessons you started, up to the daily limit', () => {
    const { exercises } = parseGrammar(src)
    const settings = { ...DEFAULT_SETTINGS, nlLessonsStarted: [1] }
    const cards = new Map<string, Card>()
    for (const c of reconcileCards(exercises, cards, settings)) cards.set(c.id, c)
    expect([...cards.values()].map((c) => [c.id, c.enabled])).toEqual([
      ['nl:g1.1:cloze', true],
      ['nl:g1.2:cloze', true],
      ['nl:g2.1:cloze', false],
    ])
    const order = new Map(exercises.map((e, i) => [e.id, i]))
    const q = buildQueue([...cards.values()], order, { dayStartHour: 4, perDay: 5, grammarPerDay: 1 }, new Date(2026, 11, 21, 12))
    expect(q.fresh.map((c) => c.id)).toEqual(['nl:g1.1:cloze'])
    // Starting lesson 2 switches its card on.
    const changed = reconcileCards(exercises, cards, { ...settings, nlLessonsStarted: [1, 2] })
    expect(changed.map((c) => [c.id, c.enabled])).toEqual([['nl:g2.1:cloze', true]])
  })
})
