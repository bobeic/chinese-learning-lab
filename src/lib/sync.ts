import { getSettings, getSettingsAt, saveSettings, setSettingsAt, type DB, type Undone } from './db'
import type { Scheduler } from './srs'
import type { Card, ReviewLog, Settings, Word } from './types'

/**
 * Sync between devices (phone and laptop).
 *
 * The idea: every answer is already saved as a log entry that never changes (the
 * `reviews` store). Each device uploads its entries and downloads everyone else's,
 * so the server ends up with the union and nothing is ever overwritten. A card's
 * schedule is then rebuilt by replaying all its answers in time order, the same way
 * it was built the first time. That's why two devices that both studied offline
 * can merge without losing anything.
 *
 * Small things that aren't answers (settings, your own words, cards you switched on
 * or off by hand) are synced as "newest change wins".
 *
 * Devices are linked by a private sync code: whoever has the code can read and add
 * to that history, so treat it like a password.
 */

export interface SyncServer {
  url: string
  /** Supabase publishable (or legacy anon) key: public, safe to ship in the app. */
  key: string
}

export interface SyncState {
  code: string
  /** Highest server sequence number already downloaded. */
  lastSeq: number
  /** When the last successful upload started (this device's clock). */
  lastPushAt: string | null
  lastSyncAt: string | null
}

export interface RemoteReview {
  seq: number
  id: string
  cardId: string
  log: ReviewLog | Record<string, never>
  undone: boolean
}

export type StateKind = 'settings' | 'word' | 'toggle'
export interface StateRow {
  kind: StateKind
  key: string
  value: unknown
  at: string
}

export interface Transport {
  push(code: string, reviews: ReviewLog[], undone: Undone[], state: StateRow[]): Promise<void>
  pull(code: string, after: number): Promise<{ reviews: RemoteReview[]; state: StateRow[] }>
}

/** The server sends at most this many answers per download. */
export const PULL_PAGE = 1000
const PUSH_PAGE = 1000

// ---------------------------------------------------------------- sync codes

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789' // no 0/o, 1/l/i: easy to type
const CODE_LEN = 20 // about 99 bits: unguessable

/** A new random sync code, shown as five groups of four, e.g. "k7m2-…". */
export function newSyncCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = ''
  while (out.length < CODE_LEN) {
    // Only bytes below 248 (= 31 × 8), so every letter is equally likely.
    for (const b of random(32)) if (b < 248 && out.length < CODE_LEN) out += ALPHABET[b % ALPHABET.length]
  }
  return formatCode(out)
}

export const formatCode = (raw: string) => raw.match(/.{1,4}/g)!.join('-')

/** Cleans up a typed or pasted code. Returns null if it isn't a valid code. */
export function parseCode(input: string): string | null {
  const raw = input.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (raw.length !== CODE_LEN || [...raw].some((c) => !ALPHABET.includes(c))) return null
  return formatCode(raw)
}

// ---------------------------------------------------------------- Supabase

/** Talks to the two database functions in supabase/setup.sql. */
export function supabaseTransport(server: SyncServer, fetchFn: typeof fetch = (...a) => fetch(...a)): Transport {
  const call = async (fn: string, body: unknown) => {
    const headers: Record<string, string> = { apikey: server.key, 'Content-Type': 'application/json' }
    // Legacy anon keys are JWTs and also go in Authorization; new publishable keys don't.
    if (server.key.startsWith('eyJ')) headers.Authorization = `Bearer ${server.key}`
    const res = await fetchFn(`${server.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Sync server said ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const text = await res.text()
    return text ? JSON.parse(text) : null
  }
  return {
    push: async (code, reviews, undone, state) => {
      await call('lab_push', { p_space: code, p_reviews: reviews, p_undone: undone, p_state: state })
    },
    pull: (code, after) => call('lab_pull', { p_space: code, p_after: after }),
  }
}

// ---------------------------------------------------------------- replay

const byTime = (a: ReviewLog, b: ReviewLog) => a.reviewedAt.localeCompare(b.reviewedAt) || a.id.localeCompare(b.id)

/** Rebuilds a card's schedule from all its answers, oldest first. */
export function replayCard(scheduler: Scheduler, card: Card, logs: ReviewLog[]): Card {
  const sorted = [...logs].sort(byTime)
  if (!sorted.length) return { ...card, fsrs: null, introducedAt: null }
  let fsrs = scheduler.newCard({ now: new Date(sorted[0].reviewedAt), cardId: card.id })
  for (const log of sorted) fsrs = scheduler.review({ card: fsrs, grade: log.rating, now: new Date(log.reviewedAt) }).card
  return { ...card, fsrs, introducedAt: sorted[0].reviewedAt }
}

/** "nl:hallo:say" -> "nl:hallo" (word ids can contain ':'). */
export const wordIdOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf(':'))
const kindOf = (cardId: string) => cardId.slice(cardId.lastIndexOf(':') + 1) as Card['kind']
const skeleton = (id: string): Card => ({ id, wordId: wordIdOf(id), kind: kindOf(id), fsrs: null, introducedAt: null, enabled: true })

// ---------------------------------------------------------------- one sync

export const getSyncState = async (db: DB) => (await db.get('kv', 'sync')) as SyncState | undefined
export const setSyncState = (db: DB, s: SyncState | undefined) => (s ? db.put('kv', s, 'sync') : db.delete('kv', 'sync'))

/** Link this device to a sync code. Forgets old undo notes from before sync. */
export async function startSync(db: DB, code: string): Promise<void> {
  await db.delete('kv', 'undone')
  await setSyncState(db, { code, lastSeq: 0, lastPushAt: null, lastSyncAt: null })
}

export interface SyncResult {
  pushed: number
  pulled: number
  /** Cards whose schedule changed because of answers from another device. */
  changedCards: string[]
  /** New settings from another device, if they were newer than ours. */
  settings: Settings | null
  wordsChanged: boolean
}

type CustomWord = Word & { addedAt: string }

/**
 * Upload what's new here, download what's new elsewhere, merge. Safe to run any
 * time and as often as you like: running it twice changes nothing the second time.
 */
export async function syncOnce(db: DB, scheduler: Scheduler, transport: Transport, now = new Date()): Promise<SyncResult | null> {
  const state = await getSyncState(db)
  if (!state) return null
  const result: SyncResult = { pushed: 0, pulled: 0, changedCards: [], settings: null, wordsChanged: false }

  // 1. Upload. Everything the first time; afterwards answers since the last upload
  //    (with an hour's overlap; the server ignores ones it already has).
  const pushStart = now.toISOString()
  const all = await db.getAll('reviews')
  const since = state.lastPushAt ? new Date(+new Date(state.lastPushAt) - 3600_000).toISOString() : ''
  const reviews = all.filter((r) => r.reviewedAt >= since)
  const undone = ((await db.get('kv', 'undone')) as Undone[] | undefined) ?? []
  const localSettings = await getSettings(db)
  const settingsAt = await getSettingsAt(db)
  const { language: _l, ...shared } = localSettings
  const words = (await db.getAll('customWords')) as CustomWord[]
  const cards = await db.getAll('cards')
  const stateRows: StateRow[] = [
    { kind: 'settings', key: 'settings', value: shared, at: settingsAt },
    ...words.map((w): StateRow => ({ kind: 'word', key: w.id, value: w, at: w.addedAt })),
    ...cards
      .filter((c) => c.manual)
      .map((c): StateRow => ({ kind: 'toggle', key: c.id, value: { enabled: c.enabled }, at: c.manualAt ?? '1970-01-01T00:00:00.000Z' })),
  ]
  for (let i = 0; i === 0 || i < reviews.length; i += PUSH_PAGE) {
    const first = i === 0
    await transport.push(state.code, reviews.slice(i, i + PUSH_PAGE), first ? undone : [], first ? stateRows : [])
  }
  result.pushed = reviews.length

  // 2. Download answers page by page and merge them into the log.
  const changed = new Set<string>()
  let seq = state.lastSeq
  let remoteState: StateRow[] = []
  for (;;) {
    const page = await transport.pull(state.code, seq)
    remoteState = page.state
    const tx = db.transaction('reviews', 'readwrite')
    for (const r of page.reviews) {
      seq = Math.max(seq, r.seq)
      const have = await tx.store.get(r.id)
      if (r.undone) {
        if (have) {
          await tx.store.delete(r.id)
          changed.add(r.cardId)
        }
      } else if (!have) {
        await tx.store.put(r.log as ReviewLog)
        changed.add(r.cardId)
        result.pulled++
      }
    }
    await tx.done
    if (page.reviews.length < PULL_PAGE) break
  }

  // 3. Settings, your own words and hand switches: newest wins.
  const cardMap = new Map(cards.map((c) => [c.id, c]))
  const cardUpdates = new Map<string, Card>()
  for (const row of remoteState) {
    if (row.kind === 'settings' && row.at > settingsAt) {
      const s = { ...localSettings, ...(row.value as Partial<Settings>), language: localSettings.language }
      await saveSettings(db, s)
      await setSettingsAt(db, row.at)
      result.settings = s
    } else if (row.kind === 'word' && !words.some((w) => w.id === row.key)) {
      await db.put('customWords', row.value as CustomWord)
      result.wordsChanged = true
    } else if (row.kind === 'toggle') {
      const c = cardMap.get(row.key) ?? skeleton(row.key)
      if (!c.manual || (c.manualAt ?? '') < row.at) {
        const enabled = (row.value as { enabled: boolean }).enabled
        if (c.enabled !== enabled || !c.manual) cardUpdates.set(c.id, { ...c, enabled, manual: true, manualAt: row.at })
      }
    }
  }

  // 4. Rebuild the schedule of every card that got answers from elsewhere.
  for (const id of changed) {
    const base = cardUpdates.get(id) ?? cardMap.get(id) ?? skeleton(id)
    const logs = await db.getAllFromIndex('reviews', 'byCard', id)
    cardUpdates.set(id, replayCard(scheduler, base, logs))
  }
  if (cardUpdates.size) {
    const tx = db.transaction('cards', 'readwrite')
    await Promise.all([...[...cardUpdates.values()].map((c) => tx.store.put(c)), tx.done])
  }
  result.changedCards = [...cardUpdates.keys()]

  // 5. Remember where we got to. Undo notes that were sent can go.
  const pushedUndo = new Set(undone.map((u) => u.id))
  const stillUndone = (((await db.get('kv', 'undone')) as Undone[] | undefined) ?? []).filter((u) => !pushedUndo.has(u.id))
  await db.put('kv', stillUndone, 'undone')
  await setSyncState(db, { ...state, lastSeq: seq, lastPushAt: pushStart, lastSyncAt: new Date().toISOString() })
  return result
}
