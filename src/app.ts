import { getDeviceId, getSettings, openLabDB, putCards, saveSettings, setSettingsAt, type DB } from './lib/db'
import type { Lesson, Unit } from './lib/data'
import { getSyncState, supabaseTransport, syncOnce, type SyncResult } from './lib/sync'
import { SYNC_SERVER } from './config'
import { buildQueue, makeScheduler, newPerDay, reconcileCards, type Scheduler, type StudyMode } from './lib/srs'
import { isGrammar, langOf, type Card, type Language, type Settings, type Word } from './lib/types'

type CustomWord = Word & { addedAt: string }

/** Everything the screens share. Loaded once at start-up. */
export interface App {
  db: DB
  settings: Settings
  scheduler: Scheduler
  deviceId: string
  /** Every word in every language. */
  words: Word[]
  wordById: Map<string, Word>
  /** Per language: position of each word in the "introduce new words" order. */
  order: Record<Language, Map<string, number>>
  /** Dutch unit titles, by unit number. */
  units: Map<number, string>
  /** Dutch grammar lessons, in order. */
  lessons: Lesson[]
  cards: Map<string, Card>
}

export const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`

/** The language currently shown. */
export const lang = (app: App) => app.settings.language

/** Vocabulary of the current language, in learning order (grammar exercises left out). */
export const currentWords = (app: App) => app.words.filter((w) => langOf(w) === lang(app) && !isGrammar(w))

export function queueFor(app: App, now: Date, mode: StudyMode = 'both') {
  const l = lang(app)
  return buildQueue(
    [...app.cards.values()],
    app.order[l],
    {
      dayStartHour: app.settings.dayStartHour,
      perDay: newPerDay(app.settings, l),
      grammarPerDay: l === 'nl' ? app.settings.nlGrammarPerDay : 0,
    },
    now,
    mode,
  )
}

/** Words saved before Dutch was added used `hanzi` for the text. */
const upgradeWord = <T extends Word>(w: T): T => {
  const old = w as T & { hanzi?: string }
  return old.text ? w : { ...w, text: old.hanzi ?? w.id }
}

export async function loadApp(): Promise<App> {
  const db = await openLabDB()
  const json = <T>(file: string) => fetch(dataUrl(file)).then((r) => r.json() as Promise<T>)
  const [settings, deviceId, hsk, nl, grammar, custom, cardList] = await Promise.all([
    getSettings(db),
    getDeviceId(db),
    json<Word[]>('hsk.json'),
    json<{ units: Unit[]; words: Word[] }>('nl.json'),
    json<{ lessons: Lesson[]; exercises: Word[] }>('nl-grammar.json'),
    db.getAll('customWords'),
    db.getAll('cards'),
  ])
  const app: App = {
    db,
    settings,
    deviceId,
    scheduler: await makeScheduler(settings),
    words: [],
    wordById: new Map(),
    order: { zh: new Map(), nl: new Map() },
    units: new Map(nl.units.map((u) => [u.level, u.title])),
    lessons: grammar.lessons,
    cards: new Map(cardList.map((c) => [c.id, c])),
  }
  setWords(app, [...hsk, ...nl.words, ...grammar.exercises], custom.map(upgradeWord))
  await reconcile(app)
  return app
}

/** Your own words come first (newest first), then the built-in lists in their order. */
export function setWords(app: App, builtIn: Word[], custom: CustomWord[]): void {
  const mine = [...custom].sort((a, b) => b.addedAt.localeCompare(a.addedAt))
  const ids = new Set(mine.map((w) => w.id))
  app.words = [...mine, ...builtIn.filter((w) => !ids.has(w.id))]
  app.wordById = new Map(app.words.map((w) => [w.id, w]))
  app.order = { zh: new Map(), nl: new Map() }
  for (const w of app.words) {
    const order = app.order[langOf(w)]
    order.set(w.id, order.size)
  }
}

export async function reconcile(app: App): Promise<void> {
  const changed = reconcileCards(app.words, app.cards, app.settings)
  for (const c of changed) app.cards.set(c.id, c)
  await putCards(app.db, changed)
}

export async function updateSettings(app: App, s: Settings): Promise<void> {
  const retentionChanged = s.desiredRetention !== app.settings.desiredRetention
  const { language: _a, ...before } = app.settings
  const { language: _b, ...after } = s
  app.settings = s
  await saveSettings(app.db, s)
  // The language switch is per device; anything else is a real settings change to sync.
  if (JSON.stringify(before) !== JSON.stringify(after)) await setSettingsAt(app.db, new Date().toISOString())
  if (retentionChanged) app.scheduler = await makeScheduler(s)
  await reconcile(app)
}

export async function addCustomWord(app: App, word: Word, produce: boolean): Promise<void> {
  const w: CustomWord = { ...word, custom: true, addedAt: new Date().toISOString() }
  await app.db.put('customWords', w)
  const custom = (await app.db.getAll('customWords')).map(upgradeWord)
  setWords(app, app.words.filter((x) => !x.custom), custom)
  await reconcile(app)
  const card = [...app.cards.values()].find((c) => c.wordId === w.id && c.kind !== 'read')
  if (card && card.enabled !== produce) await setCardEnabled(app, card, produce)
}

export async function setCardEnabled(app: App, card: Card, enabled: boolean): Promise<void> {
  const c = { ...card, enabled, manual: true, manualAt: new Date().toISOString() }
  app.cards.set(c.id, c)
  await putCards(app.db, [c])
}

// ---------------------------------------------------------------- sync

export type SyncStatus = { state: 'off' | 'syncing' | 'ok' | 'error'; message?: string; at?: string }
let syncing: Promise<SyncResult | null> | null = null
let queued: Promise<SyncResult | null> | null = null
let syncTimer: ReturnType<typeof setTimeout> | undefined
export const syncStatus: SyncStatus = { state: 'off' }
const syncWatchers = new Set<(changed: boolean) => void>()

/** Get told when a sync finishes (`changed` = something arrived from another device). */
export function onSync(fn: (changed: boolean) => void): () => void {
  syncWatchers.add(fn)
  return () => syncWatchers.delete(fn)
}

/** Sync now (or join the sync already running). Never throws: errors go in syncStatus. */
export function runSync(app: App): Promise<SyncResult | null> {
  if (!SYNC_SERVER) return Promise.resolve(null)
  // Already syncing: run again once it's done, so nothing changed since it started is missed.
  if (syncing) {
    queued ??= syncing.then(() => {
      queued = null
      return runSync(app)
    })
    return queued
  }
  clearTimeout(syncTimer)
  syncing = (async () => {
    try {
      if (!(await getSyncState(app.db))) {
        syncStatus.state = 'off'
        return null
      }
      syncStatus.state = 'syncing'
      const r = await syncOnce(app.db, app.scheduler, supabaseTransport(SYNC_SERVER!))
      if (r) await applySync(app, r)
      Object.assign(syncStatus, { state: 'ok', message: undefined, at: new Date().toISOString() })
      const changed = !!r && (r.changedCards.length > 0 || r.wordsChanged || r.settings !== null)
      for (const fn of syncWatchers) fn(changed)
      return r
    } catch (err) {
      Object.assign(syncStatus, { state: 'error', message: navigator.onLine === false ? 'Offline: will sync when you are back online.' : String(err) })
      for (const fn of syncWatchers) fn(false)
      return null
    } finally {
      syncing = null
    }
  })()
  return syncing
}

/** Sync a little later (after an answer), so a burst of answers goes up in one go. */
export function syncSoon(app: App, ms = 15_000): void {
  if (!SYNC_SERVER) return
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => void runSync(app), ms)
}

/** Bring the in-memory app up to date with what sync wrote to the database. */
async function applySync(app: App, r: SyncResult): Promise<void> {
  for (const id of r.changedCards) {
    const c = await app.db.get('cards', id)
    if (c) app.cards.set(id, c)
  }
  if (r.settings) {
    const retentionChanged = r.settings.desiredRetention !== app.settings.desiredRetention
    app.settings = r.settings
    if (retentionChanged) app.scheduler = await makeScheduler(r.settings)
  }
  if (r.wordsChanged) {
    const custom = (await app.db.getAll('customWords')).map(upgradeWord)
    setWords(app, app.words.filter((x) => !x.custom), custom)
  }
  if (r.settings || r.wordsChanged) await reconcile(app)
}
