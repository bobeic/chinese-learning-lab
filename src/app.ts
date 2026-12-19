import { getDeviceId, getSettings, openLabDB, putCards, saveSettings, type DB } from './lib/db'
import { makeScheduler, reconcileCards, type Scheduler } from './lib/srs'
import type { Card, Settings, Word } from './lib/types'

/** Everything the screens share. Loaded once at start-up. */
export interface App {
  db: DB
  settings: Settings
  scheduler: Scheduler
  deviceId: string
  words: Word[]
  wordById: Map<string, Word>
  /** Position of each word in the "introduce new words" order. */
  wordOrder: Map<string, number>
  cards: Map<string, Card>
}

export const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`

export async function loadApp(): Promise<App> {
  const db = await openLabDB()
  const [settings, deviceId, hsk, custom, cardList] = await Promise.all([
    getSettings(db),
    getDeviceId(db),
    fetch(dataUrl('hsk.json')).then((r) => r.json() as Promise<Word[]>),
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
    wordOrder: new Map(),
    cards: new Map(cardList.map((c) => [c.id, c])),
  }
  setWords(app, hsk, custom)
  await reconcile(app)
  return app
}

/** Your own words come first (newest first), then HSK in level and frequency order. */
export function setWords(app: App, hsk: Word[], custom: (Word & { addedAt: string })[]): void {
  const mine = [...custom].sort((a, b) => b.addedAt.localeCompare(a.addedAt))
  const hskOnly = hsk.filter((w) => !custom.some((c) => c.id === w.id))
  app.words = [...mine, ...hskOnly]
  app.wordById = new Map(app.words.map((w) => [w.id, w]))
  app.wordOrder = new Map(app.words.map((w, i) => [w.id, i]))
}

export async function reconcile(app: App): Promise<void> {
  const changed = reconcileCards(app.words, app.cards, app.settings)
  for (const c of changed) app.cards.set(c.id, c)
  await putCards(app.db, changed)
}

export async function updateSettings(app: App, s: Settings): Promise<void> {
  const retentionChanged = s.desiredRetention !== app.settings.desiredRetention
  app.settings = s
  await saveSettings(app.db, s)
  if (retentionChanged) app.scheduler = await makeScheduler(s)
  await reconcile(app)
}

export async function addCustomWord(app: App, word: Word, writing: boolean): Promise<void> {
  const w = { ...word, custom: true, addedAt: new Date().toISOString() }
  await app.db.put('customWords', w)
  const custom = await app.db.getAll('customWords')
  const hsk = app.words.filter((x) => !x.custom)
  setWords(app, hsk, custom)
  await reconcile(app)
  const write = app.cards.get(`${w.id}:write`)
  if (write && write.enabled !== writing) await setCardEnabled(app, write, writing)
}

export async function setCardEnabled(app: App, card: Card, enabled: boolean): Promise<void> {
  const c = { ...card, enabled, manual: true }
  app.cards.set(c.id, c)
  await putCards(app.db, [c])
}
