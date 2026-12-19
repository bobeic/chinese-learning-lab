import { describe, expect, it } from 'vitest'
import {
  answer,
  buildQueue,
  dayKey,
  formatInterval,
  makeScheduler,
  newWordLimit,
  reconcileCards,
  shouldRequeue,
  studyDayStart,
  suggestWritingGrade,
} from '../src/lib/srs'
import { DEFAULT_SETTINGS, type Card } from '../src/lib/types'
import { word } from './helpers'

const settings = { ...DEFAULT_SETTINGS, newWordsPerDay: 2, writingUpToLevel: 1 }
const NOW = new Date(2026, 11, 19, 12, 0) // local noon
const extra = { deviceId: 'test', durationMs: 1000 }

function setup(words = [word('一'), word('二'), word('三'), word('四', 2)]) {
  const cards = new Map<string, Card>()
  for (const c of reconcileCards(words, cards, settings)) cards.set(c.id, c)
  const order = new Map(words.map((w, i) => [w.id, i]))
  return { cards, order }
}

describe('study day', () => {
  it('rolls over at the day start hour, not midnight', () => {
    const at2am = new Date(2026, 11, 20, 2, 0)
    expect(studyDayStart(at2am, 4)).toEqual(new Date(2026, 11, 19, 4, 0))
    expect(dayKey(at2am, 4)).toBe('2026-12-19')
    expect(dayKey(new Date(2026, 11, 20, 5, 0), 4)).toBe('2026-12-20')
  })
})

describe('reconcileCards', () => {
  it('creates a reading card for every word and writing cards on for low levels', () => {
    const { cards } = setup()
    expect(cards.size).toBe(8)
    expect(cards.get('一:write')!.enabled).toBe(true)
    expect(cards.get('四:write')!.enabled).toBe(false)
    expect(cards.get('四:read')!.enabled).toBe(true)
  })

  it('follows a settings change but leaves cards you switched by hand', () => {
    const { cards } = setup()
    cards.set('一:write', { ...cards.get('一:write')!, enabled: false, manual: true })
    const changed = reconcileCards([word('一'), word('四', 2)], cards, { ...settings, writingUpToLevel: 2 })
    expect(changed.map((c) => [c.id, c.enabled])).toEqual([['四:write', true]])
  })

  it('always turns writing on for your own words', () => {
    const changed = reconcileCards([word('奶奶', null, { custom: true })], new Map(), { ...settings, writingUpToLevel: 0 })
    expect(changed.find((c) => c.kind === 'write')!.enabled).toBe(true)
  })
})

describe('newWordLimit', () => {
  it('subtracts words already introduced today', () => {
    expect(newWordLimit({ ...settings, newWordsPerDay: 10 }, 4, 0)).toBe(6)
    expect(newWordLimit({ ...settings, newWordsPerDay: 10 }, 12, 0)).toBe(0)
  })
  it('backs off when reviews pile up', () => {
    expect(newWordLimit({ ...settings, newWordsPerDay: 10 }, 0, 150)).toBe(5)
    expect(newWordLimit({ ...settings, newWordsPerDay: 10 }, 0, 250)).toBe(0)
  })
})

describe('buildQueue', () => {
  it('introduces new reading cards in word order, up to the daily limit', () => {
    const { cards, order } = setup()
    const q = buildQueue([...cards.values()], order, settings, NOW)
    expect(q.fresh.map((c) => c.id)).toEqual(['一:read', '二:read'])
    expect(q.due).toEqual([])
    expect(q.counts).toEqual({ new: 2, learning: 0, review: 0 })
  })

  it('only offers a writing card the day after you started reading the word', async () => {
    const s = await makeScheduler(settings)
    const { cards, order } = setup()
    const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000)
    const read = answer(s, cards.get('一:read')!, 4, yesterday, extra).card
    cards.set(read.id, read)
    const todayRead = answer(s, cards.get('二:read')!, 4, NOW, extra).card
    cards.set(todayRead.id, todayRead)
    const q = buildQueue([...cards.values()], order, settings, NOW)
    expect(q.fresh.map((c) => c.id)).toContain('一:write')
    expect(q.fresh.map((c) => c.id)).not.toContain('二:write')
  })

  it('counts words introduced today against the limit', async () => {
    const s = await makeScheduler(settings)
    const { cards, order } = setup()
    const r = answer(s, cards.get('一:read')!, 3, NOW, extra).card
    cards.set(r.id, r)
    const q = buildQueue([...cards.values()], order, settings, NOW)
    expect(q.fresh.map((c) => c.id)).toEqual(['二:read'])
  })

  it('reading only / writing only modes filter by card type', async () => {
    const s = await makeScheduler(settings)
    const { cards, order } = setup()
    const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000)
    cards.set('一:read', answer(s, cards.get('一:read')!, 4, yesterday, extra).card)
    const write = buildQueue([...cards.values()], order, settings, NOW, 'write')
    expect(write.fresh.map((c) => c.kind)).toEqual(['write'])
    const read = buildQueue([...cards.values()], order, settings, NOW, 'read')
    expect(read.fresh.every((c) => c.kind === 'read')).toBe(true)
    // 一 was started yesterday, so today's 2 new words are 二 and 三.
    expect(read.fresh.map((c) => c.id)).toEqual(['二:read', '三:read'])
  })

  it('includes learning cards only when due within 20 minutes', async () => {
    const s = await makeScheduler(settings)
    const { cards, order } = setup()
    const again = answer(s, cards.get('一:read')!, 1, NOW, extra).card // 1 minute step
    cards.set(again.id, again)
    expect(buildQueue([...cards.values()], order, settings, NOW).due.map((c) => c.id)).toEqual(['一:read'])
    expect(shouldRequeue(again, NOW)).toBe(true)
  })

  it('skips disabled cards', () => {
    const { cards, order } = setup()
    for (const c of cards.values()) cards.set(c.id, { ...c, enabled: false })
    expect(buildQueue([...cards.values()], order, settings, NOW).fresh).toEqual([])
  })
})

describe('answer', () => {
  it('returns a new card and a log without changing the input', async () => {
    const s = await makeScheduler(settings)
    const { cards } = setup()
    const before = cards.get('一:write')!
    const { card, log } = answer(s, before, 3, NOW, { ...extra, mistakes: 1, suggested: 2 })
    expect(before.fsrs).toBeNull()
    expect(card.fsrs!.reps).toBe(1)
    expect(card.introducedAt).toBe(NOW.toISOString())
    expect(log).toMatchObject({ cardId: '一:write', kind: 'write', rating: 3, mistakes: 1, suggested: 2, deviceId: 'test' })
  })

  it('schedules Easy further out than Again', async () => {
    const s = await makeScheduler(settings)
    const { cards } = setup()
    const easy = answer(s, cards.get('一:read')!, 4, NOW, extra).card
    const again = answer(s, cards.get('一:read')!, 1, NOW, extra).card
    expect(+new Date(easy.fsrs!.dueAt)).toBeGreaterThan(+new Date(again.fsrs!.dueAt))
  })
})

describe('suggestWritingGrade', () => {
  it('maps mistakes to a grade, scaled by the number of characters', () => {
    expect(suggestWritingGrade(0, 1, false)).toBe(3)
    expect(suggestWritingGrade(2, 1, false)).toBe(2)
    expect(suggestWritingGrade(3, 1, false)).toBe(1)
    expect(suggestWritingGrade(3, 2, false)).toBe(2)
    expect(suggestWritingGrade(0, 1, true)).toBe(1)
  })
})

describe('formatInterval', () => {
  const from = new Date(0)
  const at = (ms: number) => formatInterval(from, new Date(ms))
  it('formats minutes, hours, days, months and years', () => {
    expect(at(60_000)).toBe('1m')
    expect(at(3 * 3600_000)).toBe('3h')
    expect(at(4 * 86400_000)).toBe('4d')
    expect(at(60 * 86400_000)).toBe('2mo')
    expect(at(548 * 86400_000)).toBe('1.5y')
  })
})
