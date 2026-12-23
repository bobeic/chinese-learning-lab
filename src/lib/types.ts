import type { DefaultSchedulerCard } from 'ts-fsrs'

/** FSRS memory state and due date, as the scheduler returns it. */
export type FsrsCard = DefaultSchedulerCard<'FSRS-7'>

export type Language = 'zh' | 'nl'

export const LANGUAGES: { id: Language; name: string; flag: string; speech: string }[] = [
  { id: 'zh', name: 'Chinese', flag: '🇨🇳', speech: 'zh-CN' },
  { id: 'nl', name: 'Dutch', flag: '🇳🇱', speech: 'nl-NL' },
]

export interface WordForm {
  /** Chinese only. */
  pinyin?: string
  meanings: string[]
  /** Chinese, rarer readings only: a common word that uses this reading (会 kuài: 会计 kuàijì). */
  example?: { text: string; pinyin: string }
}

export interface Word {
  /** Unique across languages: Chinese words use the characters, Dutch words are prefixed "nl:". */
  id: string
  /** What you're learning: Chinese characters or Dutch text. */
  text: string
  /** Missing on Chinese words saved before Dutch was added. */
  lang?: Language
  forms: WordForm[]
  /** Chinese: HSK 3.0 level 1-7. Dutch: unit number. Null for words you added by hand. */
  level: number | null
  /** Frequency rank, lower = more common. */
  freq: number
  /** Set on words you added yourself with Quick add. */
  custom?: boolean
  /** A usage or pronunciation tip, shown with the answer. */
  tip?: string
  /** Set on grammar exercises: which lesson, and the accepted answers for the gap. */
  grammar?: { lesson: number; answers: string[] }
}

export const isGrammar = (w: Word) => !!w.grammar

export const langOf = (w: Pick<Word, 'lang'>): Language => w.lang ?? 'zh'

/**
 * cloze = grammar exercise: fill in the gap
 * read  = recognise it (Chinese: read the characters; Dutch: hear and read the phrase)
 * write = Chinese only: write the characters by hand
 * say   = Dutch only: see the English, say the Dutch out loud
 */
export type CardKind = 'read' | 'write' | 'say' | 'cloze'

/** The "produce it yourself" card for each language. */
export const PRODUCE_KIND: Record<Language, CardKind> = { zh: 'write', nl: 'say' }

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
  /** When you last switched it by hand (ISO). Sync keeps the newest switch. */
  manualAt?: string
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
  /** Which language the app is showing. */
  language: Language
  /** Chinese new words a day. */
  newWordsPerDay: number
  /** Dutch new phrases/words a day. */
  nlNewWordsPerDay: number
  /** Dutch new grammar exercises a day (from lessons you've started). */
  nlGrammarPerDay: number
  /** Dutch grammar lessons you've read and started practising. */
  nlLessonsStarted: number[]
  /** Writing cards are on by default for HSK words up to this level (0 = off). */
  writingUpToLevel: number
  /** Show hints on writing cards after this many wrong tries at one stroke. */
  hintAfterMisses: number
  desiredRetention: number
  /** Hour the study day starts (like Anki's "next day starts at"). */
  dayStartHour: number
}

// Defaults fit about 15 minutes a day per language once reviews build up.
export const DEFAULT_SETTINGS: Settings = {
  language: 'zh',
  newWordsPerDay: 7,
  nlNewWordsPerDay: 6,
  nlGrammarPerDay: 4,
  nlLessonsStarted: [],
  writingUpToLevel: 2,
  hintAfterMisses: 3,
  desiredRetention: 0.9,
  dayStartHour: 4,
}
