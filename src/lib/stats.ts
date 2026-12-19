import { State } from 'ts-fsrs'
import { langOf, PRODUCE_KIND, type Card, type ReviewLog, type Word } from './types'
import { hanziOf } from './data'
import { dayKey, studyDayStart } from './srs'

export interface LevelProgress {
  level: number
  total: number
  /** Started (seen at least once). */
  readStarted: number
  /** Reading card has graduated to review. */
  readLearned: number
  /** Writing (Chinese) or speaking (Dutch) card has graduated to review. */
  produceLearned: number
}

const learned = (c: Card | undefined) => !!c?.fsrs && c.fsrs.state === State.Review

export function levelProgress(words: Word[], cards: Map<string, Card>): LevelProgress[] {
  const rows = new Map<number, LevelProgress>()
  for (const w of words) {
    if (w.level === null) continue
    const row = rows.get(w.level) ?? { level: w.level, total: 0, readStarted: 0, readLearned: 0, produceLearned: 0 }
    row.total++
    const read = cards.get(`${w.id}:read`)
    if (read?.fsrs) row.readStarted++
    if (learned(read)) row.readLearned++
    if (learned(cards.get(`${w.id}:${PRODUCE_KIND[langOf(w)]}`))) row.produceLearned++
    rows.set(w.level, row)
  }
  return [...rows.values()].sort((a, b) => a.level - b.level)
}

/** Distinct characters you can write (writing card has graduated). */
export function charactersWritten(cards: Card[]): number {
  const chars = new Set<string>()
  for (const c of cards) if (c.kind === 'write' && learned(c)) for (const ch of hanziOf(c.wordId)) chars.add(ch)
  return chars.size
}

export interface DaySummary {
  reviews: number
  newWords: number
  /** Writing (Chinese) or speaking (Dutch) answers. */
  produceReviews: number
  minutes: number
}

export function summarise(logs: ReviewLog[], cards: Map<string, Card>, since: Date): DaySummary {
  let ms = 0
  let writing = 0
  for (const l of logs) {
    ms += Math.min(l.durationMs, 120_000) // cap idle time on one card at 2 min
    if (l.kind !== 'read') writing++
  }
  let newWords = 0
  for (const c of cards.values())
    if (c.kind === 'read' && c.introducedAt && new Date(c.introducedAt) >= since) newWords++
  return { reviews: logs.length, newWords, produceReviews: writing, minutes: Math.round(ms / 60000) }
}

/** Study days in a row (ending today, or yesterday if you haven't studied yet today). */
export function streak(logs: ReviewLog[], now: Date, dayStartHour: number): number {
  const days = new Set(logs.map((l) => dayKey(new Date(l.reviewedAt), dayStartHour)))
  const d = studyDayStart(now, dayStartHour)
  if (!days.has(dayKey(d, dayStartHour))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(dayKey(d, dayStartHour))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}
