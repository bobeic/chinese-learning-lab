import { currentWords, lang, updateSettings, type App } from '../app'
import { exportBackup, importBackup, type Backup } from '../lib/db'
import { charactersWritten, levelProgress } from '../lib/stats'
import type { Settings } from '../lib/types'
import { h } from './dom'
import { speak, voicesFor } from '../lib/audio'
import { LANGUAGES } from '../lib/types'
import { langSwitch, levelName } from './lang'
import { renderToday } from './today'
import { renderSyncSection } from './sync'

/** Progress by HSK level or Dutch unit, settings, and backup. */
export function renderProgress(app: App, root: HTMLElement): void {
  const l = lang(app)
  const rows = levelProgress(currentWords(app), app.cards)
  const [readWord, produceWord, itemWord] = l === 'zh' ? ['read', 'written', 'words'] : ['recognised', 'spoken', 'phrases']
  const bar = (n: number, total: number, cls: string) =>
    h('div.bar', h('div', { class: `fill ${cls}`, style: `width:${total ? (100 * n) / total : 0}%` }))
  const levels = h(
    'div.levels',
    ...rows.map((r) =>
      h(
        'div.level',
        h('div.level-head', h('b', levelName(app, l, r.level)), h('span', `${r.readLearned} ${readWord} · ${r.produceLearned} ${produceWord} · ${r.total} ${itemWord}`)),
        bar(r.readLearned, r.total, 'read'),
        bar(r.produceLearned, r.total, 'write'),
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

  const syncBox = h('div.sync')
  renderSyncSection(app, syncBox, () => {
    if (syncBox.isConnected) renderProgress(app, root)
  })

  const sayable = rows.reduce((n, r) => n + r.produceLearned, 0)
  root.replaceChildren(
    langSwitch(app, () => renderProgress(app, root)),
    h('h1', 'Progress'),
    h(
      'div.jump',
      ...(['Sync', 'Settings', 'Audio', 'Backup'] as const).map((name) =>
        h('button.small', { onclick: () => root.querySelector(`#sec-${name.toLowerCase()}`)?.scrollIntoView({ behavior: 'smooth' }) }, `${name} ↓`),
      ),
    ),
    renderToday(app),
    l === 'zh'
      ? h('p.big-stat', h('b', String(charactersWritten([...app.cards.values()]))), ' characters you can write')
      : h('p.big-stat', h('b', String(sayable)), sayable === 1 ? ' phrase you can say' : ' phrases and words you can say'),
    h('p.legend', h('span.c-read', `■ ${l === 'zh' ? 'reading' : 'recognising'}`), '  ', h('span.c-write', `■ ${l === 'zh' ? 'writing' : 'speaking'}`), ' (learned = past the learning steps)'),
    levels,
    l === 'nl' ? grammarSummary(app) : '',
    h('h2', { id: 'sec-sync' }, 'Sync'),
    syncBox,
    h('h2', { id: 'sec-settings' }, 'Settings'),
    ...(l === 'zh'
      ? [
          num('newWordsPerDay', 'New Chinese words a day', 0, 50),
          num('writingUpToLevel', 'Writing cards on for HSK levels up to', 0, 4),
          num('hintAfterMisses', 'Show stroke hint after this many misses', 1, 9),
        ]
      : [num('nlNewWordsPerDay', 'New Dutch phrases a day', 0, 50), num('nlGrammarPerDay', 'New grammar exercises a day', 0, 20)]),
    h('p.meta', 'These apply to both languages:'),
    num('desiredRetention', 'Target recall (0.80 to 0.97)', 0.8, 0.97, 0.01),
    num('dayStartHour', 'New day starts at (hour)', 0, 12),
    h('h2', { id: 'sec-audio' }, 'Audio'),
    h('p.meta', 'Uses the voices built into your phone. If one says "none found", add it in iPhone Settings → Accessibility → Spoken Content → Voices.'),
    ...LANGUAGES.map((lg) => {
      const found = voicesFor(lg.speech)
      return h(
        'div.setting',
        h('span', `${lg.flag} ${lg.name}: ${found.length ? found[0].name : 'none found'}`),
        h('button.small', { onclick: () => speak(lg.id === 'zh' ? '你好，很高兴认识你' : 'Hallo, leuk je te zien', lg.speech) }, 'Test'),
      )
    }),
    h('h2', { id: 'sec-backup' }, 'Backup'),
    h('p.meta', 'Everything is saved on this device (and copied to your other devices if sync is on). A backup file is an extra safety net.'),
    h('div.row', h('button', { onclick: download }, 'Download backup'), h('button', { onclick: () => restore.click() }, 'Restore backup')),
    restore,
    status,
    h('p.meta.version', `App version: ${new Date(__BUILD_TIME__).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`),
  )
}

function grammarSummary(app: App): HTMLElement {
  const started = app.settings.nlLessonsStarted.length
  let learned = 0
  let total = 0
  for (const w of app.words) {
    if (!w.grammar) continue
    total++
    const c = app.cards.get(`${w.id}:cloze`)
    if (c?.fsrs && c.fsrs.state === 2) learned++
  }
  return h(
    'div.level',
    h('div.level-head', h('b', 'Grammar'), h('span', `${started}/${app.lessons.length} lessons started · ${learned}/${total} exercises learned`)),
    h('div.bar', h('div', { class: 'fill read', style: `width:${total ? (100 * learned) / total : 0}%` })),
  )
}
