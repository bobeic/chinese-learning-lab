import type { DefaultSchedulerCard } from 'ts-fsrs'

/** FSRS memory state and due date, as the scheduler returns it. */
export type FsrsCard = DefaultSchedulerCard<'FSRS-7'>

export interface WordForm {
  pinyin: string
  meanings: string[]
}

export interface Word {
  /** The simplified characters; unique. */
  id: string
  hanzi: string
  forms: WordForm[]
  /** HSK 3.0 level 1-7, or null for words added by hand that aren't on a list. */
  level: number | null
  /** Frequency rank, lower = more common. */
  freq: number
  /** Set on words you added yourself with Quick add. */
  custom?: boolean
}

export type CardKind = 'read' | 'write'

export interface Card {
  /** `${wordId}:${kind}` */
  id: string
  wordId: string
  kind: CardKind
  /** FSRS memory state and due date. Null until the card has been introduced. */
  fsrs: FsrsCard | null
  /** First time this card was shown (ISO). Used for the daily new-card limit. */
  introducedAt: string | null
  /** Off = never shown (e.g. writing turned off for this word). */
  enabled: boolean
  /** True once you switched this card on or off yourself; settings then leave it alone. */
  manual?: boolean
}

/**
 * Append-only record of every answer. It's the source of truth for future sync:
 * each device uploads its own reviews, so two devices can never overwrite each other.
 */
export interface ReviewLog {
  id: string
  cardId: string
  kind: CardKind
  /** 1 Again, 2 Hard, 3 Good, 4 Easy */
  rating: 1 | 2 | 3 | 4
  reviewedAt: string
  deviceId: string
  /** Time spent on the card, ms. */
  durationMs: number
  /** Writing cards only: wrong strokes. */
  mistakes?: number
  /** Writing cards only: suggested grade, to see how often it's overridden. */
  suggested?: number
}

export interface Settings {
  newWordsPerDay: number
  /** Writing cards are on by default for HSK words up to this level (0 = off). */
  writingUpToLevel: number
  /** Show hints on writing cards after this many wrong tries at one stroke. */
  hintAfterMisses: number
  desiredRetention: number
  /** Hour the study day starts (like Anki's "next day starts at"). */
  dayStartHour: number
}

export const DEFAULT_SETTINGS: Settings = {
  newWordsPerDay: 10,
  writingUpToLevel: 2,
  hintAfterMisses: 3,
  desiredRetention: 0.9,
  dayStartHour: 4,
}
