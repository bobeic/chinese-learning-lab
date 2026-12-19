import { setCardEnabled, type App } from '../app'
import { speak } from '../lib/audio'
import { hanziOf } from '../lib/data'
import { plainPinyin } from '../lib/pinyin'
import { formatInterval } from '../lib/srs'
import type { Card, Word } from '../lib/types'
import { h, pinyinEl } from './dom'
import { gridSvg, makeWriter } from './strokes'

const PAGE = 100

function status(card: Card | undefined): string {
  if (!card?.enabled) return 'off'
  if (!card.fsrs) return 'new'
  const due = new Date(card.fsrs.dueAt)
  return due <= new Date() ? 'due' : `in ${formatInterval(new Date(), due)}`
}

export function matches(w: Word, q: string): boolean {
  if (!q) return true
  if (w.hanzi.includes(q)) return true
  const plain = plainPinyin(q)
  return w.forms.some(
    (f) => (plain && plainPinyin(f.pinyin).startsWith(plain)) || f.meanings.some((m) => m.toLowerCase().includes(q.toLowerCase())),
  )
}

/** Browse every word, see its status, and switch writing practice on or off. */
export function renderWords(app: App, root: HTMLElement): void {
  let level = 0
  let query = ''
  let shown = PAGE
  const list = h('div.list')
  const more = h('button.link', { onclick: () => ((shown += PAGE), draw()) }, 'Show more')
  const levels = [0, 1, 2, 3, 4, -1]
  const levelName = (l: number) => (l === 0 ? 'All' : l === -1 ? 'Mine' : `HSK ${l}`)
  const chips = h('div.chips')
  const drawChips = () =>
    chips.replaceChildren(
      ...levels.map((l) =>
        h('button.chip', { class: l === level ? 'on' : '', onclick: () => ((level = l), (shown = PAGE), drawChips(), draw()) }, levelName(l)),
      ),
    )

  const draw = () => {
    const rows = app.words.filter(
      (w) => (level === 0 || (level === -1 ? w.custom : w.level === level)) && matches(w, query.trim()),
    )
    list.replaceChildren(
      ...rows.slice(0, shown).map((w) => {
        const read = app.cards.get(`${w.id}:read`)
        const write = app.cards.get(`${w.id}:write`)
        return h(
          'div.row-word',
          { onclick: () => openWord(app, w, draw) },
          h('span.w-hanzi', w.hanzi),
          h('span.w-info', pinyinEl(w.forms[0].pinyin), h('span.def', w.forms[0].meanings[0] ?? '')),
          h('span.w-status', h('span', `📖 ${status(read)}`), h('span', `✍️ ${status(write)}`)),
        )
      }),
    )
    more.hidden = rows.length <= shown
  }

  const search = h('input.search', {
    type: 'search',
    placeholder: 'Search 汉字, pinyin or English',
    oninput: (e: Event) => ((query = (e.target as HTMLInputElement).value), (shown = PAGE), draw()),
  })
  drawChips()
  draw()
  root.replaceChildren(h('h1', 'Words'), search, chips, list, more)
}

/** Word detail sheet: meanings, stroke order animation, writing on/off. */
export function openWord(app: App, w: Word, onChange: () => void): void {
  const write = app.cards.get(`${w.id}:write`)
  const strokes = h('div.stroke-row')
  for (const ch of hanziOf(w.hanzi)) {
    const box = h('div.stroke-box', gridSvg(110))
    const target = h('div.writer')
    box.append(target)
    strokes.append(box)
    const writer = makeWriter(target, ch, 110)
    box.addEventListener('click', () => void writer.animateCharacter())
  }
  const toggle = h('input', {
    type: 'checkbox',
    checked: !!write?.enabled,
    onchange: async (e: Event) => {
      if (write) await setCardEnabled(app, write, (e.target as HTMLInputElement).checked)
      onChange()
    },
  })
  const dialog = h(
    'dialog.sheet',
    h('div.sheet-head', h('span.hanzi.small', w.hanzi), h('button.icon', { onclick: () => speak(w.hanzi) }, '🔊')),
    ...w.forms.map((f) => h('div.form', pinyinEl(f.pinyin), h('span.def', f.meanings.join('; ')))),
    h('p.meta', w.level ? `HSK ${w.level}` : 'Added by you', ' · tap a character to see its strokes'),
    strokes,
    h('label.switch', toggle, ' Practise writing this word'),
    h('button.primary.wide', { onclick: () => dialog.close() }, 'Done'),
  )
  dialog.addEventListener('close', () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
}
