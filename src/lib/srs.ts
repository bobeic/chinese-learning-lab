import { DefaultScheduler, Rating, State } from 'ts-fsrs'
import { langOf, PRODUCE_KIND, type Card, type CardKind, type FsrsCard, type ReviewLog, type Settings, type Word } from './types'

export type Grade = 1 | 2 | 3 | 4
export const GRADES: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]

/** Learning cards due within this window stay in today's session. */
export const LEARN_AHEAD_MS = 20 * 60 * 1000

export function makeScheduler(settings: Pick<Settings, 'desiredRetention'>) {
  return DefaultScheduler({
    version: 'FSRS-7',
    desiredRetention: settings.desiredRetention,
    enableShortTerm: true,
    learningSteps: ['1m', '10m'],
    relearningSteps: ['10m'],
    enableFuzz: true,
    maximumInterval: 36_500,
  })
}

export type Scheduler = Awaited<ReturnType<typeof makeScheduler>>

export const cardId = (wordId: string, kind: CardKind) => `${wordId}:${kind}`

/** Start of the study day containing `now` (the day rolls over at `dayStartHour`, local time). */
export function studyDayStart(now: Date, dayStartHour: number): Date {
  const d = new Date(now)
  d.setHours(dayStartHour, 0, 0, 0)
  if (d > now) d.setDate(d.getDate() - 1)
  return d
}

export function studyDayEnd(now: Date, dayStartHour: number): Date {
  const d = studyDayStart(now, dayStartHour)
  d.setDate(d.getDate() + 1)
  return d
}

/** Local date (YYYY-MM-DD) of the study day a moment belongs to. */
export function dayKey(at: Date, dayStartHour: number): string {
  const d = studyDayStart(at, dayStartHour)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Is the "produce it" card (writing for Chinese, saying for Dutch) on by default? */
export function produceOnByDefault(word: Word, settings: Settings): boolean {
  if (word.custom || langOf(word) === 'nl') return true
  return word.level !== null && word.level <= settings.writingUpToLevel
}

/**
 * Makes sure every word has a reading card and a "produce" card (writing for Chinese,
 * saying for Dutch), and that Chinese writing cards follow the "writing up to level N"
 * setting unless you switched them by hand. Returns only the cards that need saving.
 */
export function reconcileCards(words: Word[], existing: Map<string, Card>, settings: Settings): Card[] {
  const out: Card[] = []
  for (const w of words) {
    if (w.grammar) {
      // One fill-the-gap card, switched on once you start its lesson.
      const id = cardId(w.id, 'cloze')
      const enabled = settings.nlLessonsStarted.includes(w.grammar.lesson)
      const card = existing.get(id)
      if (!card) out.push({ id, wordId: w.id, kind: 'cloze', fsrs: null, introducedAt: null, enabled })
      else if (card.enabled !== enabled) out.push({ ...card, enabled })
      continue
    }
    for (const kind of ['read', PRODUCE_KIND[langOf(w)]] as CardKind[]) {
      const id = cardId(w.id, kind)
      const enabled = kind === 'read' || produceOnByDefault(w, settings)
      const card = existing.get(id)
      if (!card) {
        out.push({ id, wordId: w.id, kind, fsrs: null, introducedAt: null, enabled })
      } else if (kind !== 'read' && !card.manual && card.enabled !== enabled) {
        out.push({ ...card, enabled })
      }
    }
  }
  return out
}

/** New words a day for a language. */
export const newPerDay = (settings: Settings, lang: 'zh' | 'nl') =>
  lang === 'nl' ? settings.nlNewWordsPerDay : settings.newWordsPerDay

/** How many new words to add today. Backs off when reviews pile up. */
export function newWordLimit(perDay: number, introducedToday: number, dueCount: number): number {
  let limit = perDay
  if (dueCount > 200) limit = 0
  else if (dueCount > 100) limit = Math.floor(limit / 2)
  return Math.max(0, limit - introducedToday)
}

/** Practise both card types, or only one: recognising, or producing (writing / saying). */
export type StudyMode = 'both' | 'read' | 'produce'

export interface Queue {
  /** Cards already in learning or review that are due now / today. */
  due: Card[]
  /** New cards to show today, reading before writing. */
  fresh: Card[]
  counts: { new: number; learning: number; review: number }
}

const isLearning = (c: FsrsCard) => c.state === State.Learning || c.state === State.Relearning

/**
 * Builds today's study queue for one language. `wordOrder` holds that language's
 * words only; cards for other words are ignored.
 * - Review cards due before the study day ends.
 * - Learning cards due within the next 20 minutes.
 * - New reading cards in word order (your own words first, then HSK level / unit order).
 * - New writing (Chinese) or saying (Dutch) cards for words whose reading card you
 *   started on an earlier day, so you recognise a word before you have to produce it.
 */
export function buildQueue(
  cards: Card[],
  wordOrder: Map<string, number>,
  settings: Pick<Settings, 'dayStartHour'> & { perDay: number; grammarPerDay?: number },
  now: Date,
  mode: StudyMode = 'both',
): Queue {
  const dayStart = studyDayStart(now, settings.dayStartHour)
  const dayEnd = studyDayEnd(now, settings.dayStartHour)
  const learnAhead = new Date(now.getTime() + LEARN_AHEAD_MS)
  const byId = new Map(cards.map((c) => [c.id, c]))

  const due: Card[] = []
  let introducedToday = 0
  let grammarToday = 0
  const newGrammar: Card[] = []
  const newRead: Card[] = []
  const newProduce: Card[] = []
  for (const c of cards) {
    if (!wordOrder.has(c.wordId)) continue
    const today = !!c.introducedAt && new Date(c.introducedAt) >= dayStart
    if (today && c.kind === 'read') introducedToday++
    if (today && c.kind === 'cloze') grammarToday++
    if (!c.enabled) continue
    if (mode === 'read' && c.kind !== 'read') continue
    if (mode === 'produce' && c.kind === 'read') continue
    if (c.fsrs) {
      const dueAt = new Date(c.fsrs.dueAt)
      if (dueAt <= (isLearning(c.fsrs) ? learnAhead : dayEnd)) due.push(c)
    } else {
      if (c.kind === 'cloze') newGrammar.push(c)
      else if (c.kind === 'read') newRead.push(c)
      else {
        const read = byId.get(cardId(c.wordId, 'read'))
        if (read?.introducedAt && new Date(read.introducedAt) < dayStart) newProduce.push(c)
      }
    }
  }
  due.sort((a, b) => +new Date(a.fsrs!.dueAt) - +new Date(b.fsrs!.dueAt))
  const order = (a: Card, b: Card) => wordOrder.get(a.wordId)! - wordOrder.get(b.wordId)!
  newRead.sort(order)
  newGrammar.sort(order)
  newProduce.sort(order)

  const limit = newWordLimit(settings.perDay, introducedToday, due.length)
  const grammarLimit = Math.max(0, Math.min(settings.grammarPerDay ?? 0, limit === 0 ? 0 : Infinity) - grammarToday)
  const fresh = [
    ...newRead.slice(0, limit),
    ...newGrammar.slice(0, grammarLimit),
    ...newProduce.slice(0, settings.perDay),
  ]
  const learning = due.filter((c) => isLearning(c.fsrs!)).length
  return { due, fresh, counts: { new: fresh.length, learning, review: due.length - learning } }
}

/** Grades a card. Returns the updated card (input untouched) and a log entry. */
export function answer(
  scheduler: Scheduler,
  card: Card,
  grade: Grade,
  now: Date,
  extra: { deviceId: string; durationMs: number; mistakes?: number; suggested?: Grade },
): { card: Card; log: ReviewLog } {
  const fsrs = card.fsrs ?? scheduler.newCard({ now, cardId: card.id })
  const result = scheduler.review({ card: fsrs, grade, now })
  const log: ReviewLog = {
    id: crypto.randomUUID(),
    cardId: card.id,
    kind: card.kind,
    rating: grade,
    reviewedAt: now.toISOString(),
    deviceId: extra.deviceId,
    durationMs: Math.round(extra.durationMs),
  }
  if (extra.mistakes !== undefined) log.mistakes = extra.mistakes
  if (extra.suggested !== undefined) log.suggested = extra.suggested
  return {
    card: { ...card, fsrs: result.card, introducedAt: card.introducedAt ?? now.toISOString() },
    log,
  }
}

/** The due date each grade would give, for the labels under the buttons. */
export function previewDue(scheduler: Scheduler, card: Card, now: Date): Map<Grade, Date> {
  const fsrs = card.fsrs ?? scheduler.newCard({ now, cardId: card.id })
  const out = new Map<Grade, Date>()
  for (const p of scheduler.preview({ card: fsrs, now })) out.set(p.grade as Grade, new Date(p.card.dueAt))
  return out
}

/** "1m", "10m", "3h", "4d", "2mo", "1.5y" */
export function formatInterval(from: Date, to: Date): string {
  const mins = Math.max(1, Math.round((+to - +from) / 60000))
  if (mins < 60) return `${mins}m`
  const hours = mins / 60
  if (hours < 24) return `${Math.round(hours)}h`
  const days = hours / 24
  if (days < 30) return `${Math.round(days)}d`
  if (days < 365) return `${Math.round(days / 30)}mo`
  return `${Math.round((days / 365) * 10) / 10}y`
}

/**
 * Suggested grade for a writing card from wrong strokes:
 * none → Good, up to 2 per character → Hard, more (or revealed) → Again.
 * You can always pick a different grade.
 */
export function suggestWritingGrade(mistakes: number, characters: number, revealed: boolean): Grade {
  if (revealed) return 1
  if (mistakes === 0) return 3
  if (mistakes <= 2 * Math.max(1, characters)) return 2
  return 1
}

/** Where a re-shown learning card goes back into the session queue. */
export function shouldRequeue(card: Card, now: Date): boolean {
  return !!card.fsrs && isLearning(card.fsrs) && new Date(card.fsrs.dueAt).getTime() <= now.getTime() + LEARN_AHEAD_MS
}
