import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { exportBackup, getDeviceId, getSettings, importBackup, openLabDB, putCards, reviewsSince, saveAnswer, undoAnswer } from '../src/lib/db'
import { DEFAULT_SETTINGS, type Card, type ReviewLog } from '../src/lib/types'

let n = 0
const fresh = () => openLabDB(`test-${n++}`)
const card: Card = { id: '一:read', wordId: '一', kind: 'read', fsrs: null, introducedAt: null, enabled: true }
const log: ReviewLog = { id: 'r1', cardId: '一:read', kind: 'read', rating: 3, reviewedAt: '2026-12-19T10:00:00.000Z', deviceId: 'd', durationMs: 1 }

describe('db', () => {
  it('gives defaults and a stable device id', async () => {
    const db = await fresh()
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS)
    expect(await getDeviceId(db)).toBe(await getDeviceId(db))
  })

  it('saves an answer and undoes it', async () => {
    const db = await fresh()
    await putCards(db, [card])
    await saveAnswer(db, { ...card, introducedAt: log.reviewedAt }, log)
    expect((await db.get('cards', card.id))!.introducedAt).toBe(log.reviewedAt)
    expect(await reviewsSince(db, new Date('2026-12-19T00:00:00Z'))).toHaveLength(1)
    await undoAnswer(db, card, log.id)
    expect((await db.get('cards', card.id))!.introducedAt).toBeNull()
    expect(await db.getAll('reviews')).toEqual([])
  })

  it('round-trips a backup', async () => {
    const a = await fresh()
    await saveAnswer(a, card, log)
    const backup = await exportBackup(a)
    const b = await fresh()
    await importBackup(b, backup)
    expect(await b.getAll('cards')).toEqual([card])
    expect(await b.getAll('reviews')).toEqual([log])
    await expect(importBackup(b, { ...backup, app: 'other' } as never)).rejects.toThrow()
  })
})
