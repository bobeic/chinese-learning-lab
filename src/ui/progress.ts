import { updateSettings, type App } from '../app'
import { exportBackup, importBackup, type Backup } from '../lib/db'
import { charactersWritten, levelProgress } from '../lib/stats'
import type { Settings } from '../lib/types'
import { h } from './dom'
import { renderToday } from './today'

/** Progress by HSK level, settings, and backup. */
export function renderProgress(app: App, root: HTMLElement): void {
  const rows = levelProgress(app.words, app.cards)
  const bar = (n: number, total: number, cls: string) =>
    h('div.bar', h('div', { class: `fill ${cls}`, style: `width:${total ? (100 * n) / total : 0}%` }))
  const levels = h(
    'div.levels',
    ...rows.map((r) =>
      h(
        'div.level',
        h('div.level-head', h('b', `HSK ${r.level}`), h('span', `${r.readLearned} read · ${r.writeLearned} written · ${r.total} words`)),
        bar(r.readLearned, r.total, 'read'),
        bar(r.writeLearned, r.total, 'write'),
      ),
    ),
  )

  const s = { ...app.settings }
  const num = (key: keyof Settings, label: string, min: number, max: number, step = 1) =>
    h(
      'label.setting',
      h('span', label),
      h('input', {
        type: 'number',
        min,
        max,
        step,
        value: String(s[key]),
        onchange: async (e: Event) => {
          const v = Number((e.target as HTMLInputElement).value)
          if (Number.isFinite(v) && v >= min && v <= max) {
            ;(s[key] as number) = v
            await updateSettings(app, { ...s })
          }
        },
      }),
    )

  const status = h('p.note')
  const download = async () => {
    const backup = await exportBackup(app.db)
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
    const a = h('a', { href: URL.createObjectURL(blob), download: `chinese-lab-backup-${backup.exportedAt.slice(0, 10)}.json` })
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const restore = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file || !confirm('Replace everything on this device with this backup?')) return
      try {
        await importBackup(app.db, JSON.parse(await file.text()) as Backup)
        location.reload()
      } catch (err) {
        status.textContent = String(err)
      }
    },
  })

  void navigator.storage?.persisted?.().then((p) => {
    status.textContent = p ? 'Storage: kept safe on this device.' : 'Storage: the browser may clear it if unused for weeks. Add the app to your home screen and keep a backup.'
  })

  root.replaceChildren(
    h('h1', 'Progress'),
    renderToday(app),
    h('p.big-stat', h('b', String(charactersWritten([...app.cards.values()]))), ' characters you can write'),
    h('p.legend', h('span.c-read', '■ reading'), '  ', h('span.c-write', '■ writing'), ' (learned = past the learning steps)'),
    levels,
    h('h2', 'Settings'),
    num('newWordsPerDay', 'New words a day', 0, 50),
    num('writingUpToLevel', 'Writing cards on for HSK levels up to', 0, 4),
    num('hintAfterMisses', 'Show stroke hint after this many misses', 1, 9),
    num('desiredRetention', 'Target recall (0.80 to 0.97)', 0.8, 0.97, 0.01),
    num('dayStartHour', 'New day starts at (hour)', 0, 12),
    h('h2', 'Backup'),
    h('p.meta', 'Everything is saved on this device. Sync between phone and laptop is coming next; until then, a backup file is your safety net.'),
    h('div.row', h('button', { onclick: download }, 'Download backup'), h('button', { onclick: () => restore.click() }, 'Restore backup')),
    restore,
    status,
  )
}
