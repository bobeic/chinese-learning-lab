import { describe, expect, it } from 'vitest'
import { State } from 'ts-fsrs'
import { charactersWritten, levelProgress, streak, summarise } from '../src/lib/stats'
import type { Card, FsrsCard, ReviewLog } from '../src/lib/types'
import { word } from './helpers'

const fsrs = (state: State) => ({ state, dueAt: new Date() }) as unknown as FsrsCard
const card = (wordId: string, kind: 'read' | 'write', state: State | null, introducedAt: string | null = null): Card => ({
  id: `${wordId}:${kind}`,
  wordId,
  kind,
  fsrs: state === null ? null : fsrs(state),
  introducedAt,
  enabled: true,
})
const log = (reviewedAt: Date, kind: 'read' | 'write' = 'read', durationMs = 6000): ReviewLog => ({
  id: String(Math.random()),
  cardId: 'x',
  kind,
  rating: 3,
  reviewedAt: reviewedAt.toISOString(),
  deviceId: 'd',
  durationMs,
})

describe('levelProgress', () => {
  it('counts started, learned and written words per level', () => {
    const cards = new Map(
      [card('一', 'read', State.Review), card('一', 'write', State.Review), card('二', 'read', State.Learning), card('三', 'read', null)].map(
        (c) => [c.id, c],
      ),
    )
    expect(levelProgress([word('一'), word('二'), word('三'), word('四', 2)], cards)).toEqual([
      { level: 1, total: 3, readStarted: 2, readLearned: 1, produceLearned: 1 },
      { level: 2, total: 1, readStarted: 0, readLearned: 0, produceLearned: 0 },
    ])
  })
})

describe('charactersWritten', () => {
  it('counts distinct characters across learned writing cards', () => {
    expect(charactersWritten([card('学校', 'write', State.Review), card('学生', 'write', State.Review), card('上', 'write', State.Learning)])).toBe(3)
  })
})

describe('summarise', () => {
  it('adds up reviews, writing, new words and capped minutes', () => {
    const since = new Date(2026, 11, 19, 4)
    const at = new Date(2026, 11, 19, 9)
    const cards = new Map([card('一', 'read', State.Learning, at.toISOString())].map((c) => [c.id, c]))
    const s = summarise([log(at), log(at, 'write', 54_000), log(at, 'read', 10 * 60_000)], cards, since)
    expect(s).toEqual({ reviews: 3, newWords: 1, produceReviews: 1, minutes: 3 })
  })
})

describe('streak', () => {
  const day = (d: number) => new Date(2026, 11, d, 10)
  it('counts consecutive study days ending today', () => {
    expect(streak([log(day(17)), log(day(18)), log(day(19))], day(19), 4)).toBe(3)
  })
  it("still counts if you haven't studied yet today", () => {
    expect(streak([log(day(17)), log(day(18))], day(19), 4)).toBe(2)
  })
  it('breaks on a missed day', () => {
    expect(streak([log(day(15)), log(day(18))], day(19), 4)).toBe(1)
  })
})
