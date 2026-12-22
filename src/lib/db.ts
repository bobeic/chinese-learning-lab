import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { DEFAULT_SETTINGS, type Card, type ReviewLog, type Settings, type Word } from './types'

/**
 * Everything is stored on the device (IndexedDB), so the app is fast and works
 * with no signal. Sync (lib/sync.ts) copies the `reviews` log between devices.
 */
interface LabDB extends DBSchema {
  cards: { key: string; value: Card; indexes: { byWord: string } }
  reviews: { key: string; value: ReviewLog; indexes: { byTime: string; byCard: string } }
  /** Words you added yourself. HSK words come from public/data/hsk.json. */
  customWords: { key: string; value: Word & { addedAt: string } }
  kv: { key: string; value: unknown }
}

export type DB = IDBPDatabase<LabDB>

// The database keeps its original name so progress saved before the rename to
// Language Learning Lab is still found. Don't change it.
export function openLabDB(name = 'chinese-learning-lab'): Promise<DB> {
  return openDB<LabDB>(name, 1, {
    upgrade(db) {
      const cards = db.createObjectStore('cards', { keyPath: 'id' })
      cards.createIndex('byWord', 'wordId')
      const reviews = db.createObjectStore('reviews', { keyPath: 'id' })
      reviews.createIndex('byTime', 'reviewedAt')
      reviews.createIndex('byCard', 'cardId')
      db.createObjectStore('customWords', { keyPath: 'id' })
      db.createObjectStore('kv')
    },
  })
}

export async function getSettings(db: DB): Promise<Settings> {
  const saved = (await db.get('kv', 'settings')) as Partial<Settings> | undefined
  return { ...DEFAULT_SETTINGS, ...saved }
}

export const saveSettings = (db: DB, s: Settings) => db.put('kv', s, 'settings')

/** When the settings were last changed by hand (not counting the language switch). Sync keeps the newest. */
export const getSettingsAt = async (db: DB) => ((await db.get('kv', 'settingsAt')) as string | undefined) ?? '1970-01-01T00:00:00.000Z'
export const setSettingsAt = (db: DB, at: string) => db.put('kv', at, 'settingsAt')

/** A random id for this device, stored once. Lets sync tell devices apart. */
export async function getDeviceId(db: DB): Promise<string> {
  let id = (await db.get('kv', 'deviceId')) as string | undefined
  if (!id) {
    id = crypto.randomUUID()
    await db.put('kv', id, 'deviceId')
  }
  return id
}

export async function putCards(db: DB, cards: Card[]): Promise<void> {
  if (!cards.length) return
  const tx = db.transaction('cards', 'readwrite')
  await Promise.all([...cards.map((c) => tx.store.put(c)), tx.done])
}

/** Saves an answer: the new card state and its log entry, in one transaction. */
export async function saveAnswer(db: DB, card: Card, log: ReviewLog): Promise<void> {
  const tx = db.transaction(['cards', 'reviews'], 'readwrite')
  await Promise.all([tx.objectStore('cards').put(card), tx.objectStore('reviews').put(log), tx.done])
}

/** Undo: put the card back as it was and drop the log entry. */
export async function undoAnswer(db: DB, previous: Card, logId: string): Promise<void> {
  const tx = db.transaction(['cards', 'reviews', 'kv'], 'readwrite')
  const kv = tx.objectStore('kv')
  // Remember it, so sync can tell your other devices the answer was taken back.
  const undone = ((await kv.get('undone')) as Undone[] | undefined) ?? []
  await Promise.all([
    tx.objectStore('cards').put(previous),
    tx.objectStore('reviews').delete(logId),
    kv.put([...undone, { id: logId, cardId: previous.id }].slice(-500), 'undone'),
    tx.done,
  ])
}

/** An answer that was undone, waiting to be sent to the sync server. */
export interface Undone {
  id: string
  cardId: string
}

export function reviewsSince(db: DB, since: Date): Promise<ReviewLog[]> {
  return db.getAllFromIndex('reviews', 'byTime', IDBKeyRange.lowerBound(since.toISOString()))
}

export interface Backup {
  app: 'chinese-learning-lab'
  version: 1
  exportedAt: string
  cards: Card[]
  reviews: ReviewLog[]
  customWords: (Word & { addedAt: string })[]
  settings: Settings
}

export async function exportBackup(db: DB): Promise<Backup> {
  return {
    app: 'chinese-learning-lab',
    version: 1,
    exportedAt: new Date().toISOString(),
    cards: await db.getAll('cards'),
    reviews: await db.getAll('reviews'),
    customWords: await db.getAll('customWords'),
    settings: await getSettings(db),
  }
}

/** Replaces everything on this device with the backup. */
export async function importBackup(db: DB, b: Backup): Promise<void> {
  if (b.app !== 'chinese-learning-lab' || b.version !== 1) throw new Error('Not a Chinese Learning Lab backup')
  const tx = db.transaction(['cards', 'reviews', 'customWords', 'kv'], 'readwrite')
  const cards = tx.objectStore('cards')
  const reviews = tx.objectStore('reviews')
  const words = tx.objectStore('customWords')
  await Promise.all([cards.clear(), reviews.clear(), words.clear()])
  await Promise.all([
    ...b.cards.map((c) => cards.put(c)),
    ...b.reviews.map((r) => reviews.put(r)),
    ...b.customWords.map((w) => words.put(w)),
    tx.objectStore('kv').put(b.settings, 'settings'),
  ])
  await tx.done
}
