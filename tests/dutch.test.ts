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
