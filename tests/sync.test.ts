import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { getSettings, openLabDB, putCards, saveAnswer, saveSettings, setSettingsAt, undoAnswer, type DB, type Undone } from '../src/lib/db'
import { answer, makeScheduler, type Grade } from '../src/lib/srs'
import {
  newSyncCode,
  parseCode,
  PULL_PAGE,
  replayCard,
  startSync,
  supabaseTransport,
  syncOnce,
  wordIdOf,
  type RemoteReview,
  type StateRow,
  type Transport,
} from '../src/lib/sync'
import { DEFAULT_SETTINGS, type Card, type ReviewLog } from '../src/lib/types'

let n = 0
const fresh = () => openLabDB(`sync-${n++}`)
const scheduler = await makeScheduler(DEFAULT_SETTINGS)
const CODE = 'abcd-efgh-jkmn-pqrs-tuvw'

/** Behaves like lab_push / lab_pull in supabase/setup.sql. */
function fakeServer(): Transport & { rows: Map<string, RemoteReview> } {
  let seq = 0
  const rows = new Map<string, RemoteReview>()
  const state = new Map<string, StateRow>()
  return {
    rows,
    async push(_code, reviews, undone, st) {
      for (const r of reviews) if (!rows.has(r.id)) rows.set(r.id, { seq: ++seq, id: r.id, cardId: r.cardId, log: structuredClone(r), undone: false })
      for (const u of undone) {
        const have = rows.get(u.id)
        if (!have) rows.set(u.id, { seq: ++seq, id: u.id, cardId: u.cardId, log: {}, undone: true })
        else if (!have.undone) rows.set(u.id, { ...have, undone: true, seq: ++seq })
      }
      for (const s of st) {
        const k = `${s.kind}/${s.key}`
        const have = state.get(k)
        if (!have || have.at < s.at) state.set(k, structuredClone(s))
      }
    },
    async pull(_code, after) {
      const reviews = [...rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, PULL_PAGE)
      return { reviews: structuredClone(reviews), state: structuredClone([...state.values()]) }
    },
  }
}

const read = (wordId: string): Card => ({ id: `${wordId}:read`, wordId, kind: 'read', fsrs: null, introducedAt: null, enabled: true })

/** Answer a card on a device, like the study screen does. */
async function study(db: DB, deviceId: string, card: Card, grade: Grade, at: string): Promise<Card> {
  const current = (await db.get('cards', card.id)) ?? card
  const res = answer(scheduler, current, grade, new Date(at), { deviceId, durationMs: 1000 })
  await saveAnswer(db, res.card, res.log)
  return res.card
}

describe('sync codes', () => {
  it('makes readable random codes and accepts them typed sloppily', () => {
    const code = newSyncCode()
    expect(code).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){4}$/)
    expect(newSyncCode()).not.toBe(code)
    expect(parseCode(code.toUpperCase().replace(/-/g, ' '))).toBe(code)
    expect(parseCode('too-short')).toBeNull()
    expect(parseCode('abcd-efgh-jkmn-pqrs-tuv0')).toBeNull() // 0 isn't used
  })

  it('splits card ids back into word ids', () => {
    expect(wordIdOf('nl:hallo:say')).toBe('nl:hallo')
    expect(wordIdOf('你好:write')).toBe('你好')
  })
})

describe('replayCard', () => {
  it('rebuilds exactly the schedule the answers made', () => {
    let card = read('一')
    const logs: ReviewLog[] = []
    const times = ['2026-12-01T10:00:00Z', '2026-12-01T10:01:30Z', '2026-12-01T10:12:00Z', '2026-12-05T09:00:00Z', '2026-12-20T08:00:00Z']
    const grades: Grade[] = [3, 1, 3, 3, 4]
    times.forEach((t, i) => {
      const res = answer(scheduler, card, grades[i], new Date(t), { deviceId: 'd', durationMs: 1 })
      card = res.card
      logs.push(res.log)
    })
    const rebuilt = replayCard(scheduler, read('一'), [...logs].reverse())
    expect(rebuilt).toEqual(card)
    expect(replayCard(scheduler, card, [])).toMatchObject({ fsrs: null, introducedAt: null })
  })
})

describe('syncOnce', () => {
  it('does nothing until sync is switched on', async () => {
    expect(await syncOnce(await fresh(), scheduler, fakeServer())).toBeNull()
  })

  it('merges two devices that both studied, without losing either', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const laptop = await fresh()
    const a = read('一')
    const b = read('二')
    await putCards(phone, [a, b])
    await putCards(laptop, [a, b])

    // Both studied before sync existed, including the same card.
    await study(phone, 'phone', a, 3, '2026-12-10T08:00:00Z')
    await study(phone, 'phone', a, 3, '2026-12-10T08:10:00Z')
    await study(laptop, 'laptop', a, 1, '2026-12-11T20:00:00Z')
    await study(laptop, 'laptop', b, 3, '2026-12-11T20:01:00Z')

    for (const db of [phone, laptop]) await startSync(db, CODE)
    await syncOnce(phone, scheduler, server)
    const r = await syncOnce(laptop, scheduler, server)
    await syncOnce(phone, scheduler, server)

    expect(r!.pulled).toBe(2)
    expect(server.rows.size).toBe(4)
    for (const db of [phone, laptop]) expect(await db.count('reviews')).toBe(4)
    // Same schedule on both, rebuilt from all three answers to card a.
    const pa = await phone.get('cards', a.id)
    expect(pa).toEqual(await laptop.get('cards', a.id))
    expect(pa!.fsrs!.reps).toBe(3)
    expect(pa!.introducedAt).toBe('2026-12-10T08:00:00.000Z')
    expect(await phone.get('cards', b.id)).toEqual(await laptop.get('cards', b.id))

    // Running again changes nothing.
    const again = await syncOnce(phone, scheduler, server)
    expect(again).toMatchObject({ pulled: 0, changedCards: [] })
  })

  it('sends undos to the other device', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const laptop = await fresh()
    const a = read('一')
    for (const db of [phone, laptop]) {
      await putCards(db, [a])
      await startSync(db, CODE)
    }
    await study(phone, 'phone', a, 3, '2026-12-10T08:00:00Z')
    await syncOnce(phone, scheduler, server)
    await syncOnce(laptop, scheduler, server)
    expect(await laptop.count('reviews')).toBe(1)

    const [log] = await phone.getAll('reviews')
    await undoAnswer(phone, a, log.id)
    await syncOnce(phone, scheduler, server)
    expect((await phone.get('kv', 'undone')) as Undone[]).toEqual([])
    await syncOnce(laptop, scheduler, server)
    expect(await laptop.count('reviews')).toBe(0)
    expect((await laptop.get('cards', a.id))!.fsrs).toBeNull()
  })

  it('keeps the newest settings, but each device keeps its own language', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const laptop = await fresh()
    for (const db of [phone, laptop]) await startSync(db, CODE)
    await saveSettings(phone, { ...DEFAULT_SETTINGS, language: 'nl', nlLessonsStarted: [1, 2] })
    await setSettingsAt(phone, '2026-12-20T10:00:00.000Z')
    await saveSettings(laptop, { ...DEFAULT_SETTINGS, language: 'zh', newWordsPerDay: 3 })
    await setSettingsAt(laptop, '2026-12-19T10:00:00.000Z')

    await syncOnce(laptop, scheduler, server)
    expect((await syncOnce(phone, scheduler, server))!.settings).toBeNull()
    const r = await syncOnce(laptop, scheduler, server)
    expect(r!.settings).toMatchObject({ nlLessonsStarted: [1, 2], newWordsPerDay: 7, language: 'zh' })
    expect((await getSettings(laptop)).language).toBe('zh')
  })

  it('copies your own words and hand switches', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const laptop = await fresh()
    for (const db of [phone, laptop]) await startSync(db, CODE)
    await phone.put('customWords', { id: '猫', text: '猫', forms: [], level: null, freq: 0, custom: true, addedAt: '2026-12-20T10:00:00.000Z' })
    const w: Card = { ...read('三'), id: '三:write', kind: 'write', enabled: false, manual: true, manualAt: '2026-12-20T11:00:00.000Z' }
    await putCards(phone, [w])
    await putCards(laptop, [{ ...w, enabled: true, manual: false, manualAt: undefined }])

    await syncOnce(phone, scheduler, server)
    const r = await syncOnce(laptop, scheduler, server)
    expect(r!.wordsChanged).toBe(true)
    expect(await laptop.get('customWords', '猫')).toBeTruthy()
    expect(await laptop.get('cards', '三:write')).toMatchObject({ enabled: false, manual: true })
  })

  it('uploads and downloads big histories in pages', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const laptop = await fresh()
    const logs: ReviewLog[] = Array.from({ length: 2500 }, (_, i) => ({
      id: `r${i}`,
      cardId: `w${i % 50}:read`,
      kind: 'read',
      rating: 3,
      reviewedAt: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString(),
      deviceId: 'phone',
      durationMs: 1,
    }))
    const tx = phone.transaction('reviews', 'readwrite')
    await Promise.all([...logs.map((l) => tx.store.put(l)), tx.done])
    for (const db of [phone, laptop]) await startSync(db, CODE)
    const push = vi.spyOn(server, 'push')
    await syncOnce(phone, scheduler, server)
    expect(push).toHaveBeenCalledTimes(3)
    const r = await syncOnce(laptop, scheduler, server)
    expect(r!.pulled).toBe(2500)
    expect(r!.changedCards).toHaveLength(50)
    expect((await laptop.get('cards', 'w0:read'))!.fsrs!.reps).toBe(50)
  })

  it('later uploads send only recent answers', async () => {
    const server = fakeServer()
    const phone = await fresh()
    const a = read('一')
    await putCards(phone, [a])
    await startSync(phone, CODE)
    await study(phone, 'phone', a, 3, '2026-12-01T07:30:00Z')
    await syncOnce(phone, scheduler, server, new Date('2026-12-01T09:00:00Z'))
    await study(phone, 'phone', a, 3, '2026-12-03T08:00:00Z')
    const r = await syncOnce(phone, scheduler, server, new Date('2026-12-03T09:00:00Z'))
    expect(r!.pushed).toBe(1)
  })
})

describe('supabaseTransport', () => {
  it('calls the database functions with the right headers', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ reviews: [], state: [] }), { status: 200 }))
    const t = supabaseTransport({ url: 'https://x.supabase.co/', key: 'sb_publishable_abc' }, fetchFn as unknown as typeof fetch)
    await t.pull(CODE, 7)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/lab_pull')
    expect(init.headers).toEqual({ apikey: 'sb_publishable_abc', 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({ p_space: CODE, p_after: 7 })

    const legacy = supabaseTransport({ url: 'https://x.supabase.co', key: 'eyJabc' }, fetchFn as unknown as typeof fetch)
    await legacy.push(CODE, [], [], [])
    expect((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].headers).toMatchObject({ Authorization: 'Bearer eyJabc' })
  })

  it('reports server errors', async () => {
    const fetchFn = vi.fn(async () => new Response('bad sync code', { status: 400 }))
    const t = supabaseTransport({ url: 'https://x.supabase.co', key: 'k' }, fetchFn as unknown as typeof fetch)
    await expect(t.pull(CODE, 0)).rejects.toThrow('400')
  })
})
