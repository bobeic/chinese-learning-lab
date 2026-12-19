import { currentWords, lang, setCardEnabled, type App } from '../app'
import { hanziOf } from '../lib/data'
import { plainPinyin } from '../lib/pinyin'
import { formatInterval } from '../lib/srs'
import { langOf, PRODUCE_KIND, type Card, type Word } from '../lib/types'
import { h, pinyinEl } from './dom'
import { langSwitch, levelName, sayWord } from './lang'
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
  const lower = q.toLowerCase()
  if (w.text.toLowerCase().includes(lower)) return true
  const plain = plainPinyin(q)
  return w.forms.some(
    (f) =>
      (plain && f.pinyin && plainPinyin(f.pinyin).startsWith(plain)) ||
      f.meanings.some((m) => m.toLowerCase().includes(lower)),
  )
}

/** Browse every word, see its status, and switch writing practice on or off. */
export function renderWords(app: App, root: HTMLElement): void {
  let level = 0
  let query = ''
  let shown = PAGE
  const list = h('div.list')
  const more = h('button.link', { onclick: () => ((shown += PAGE), draw()) }, 'Show more')
  const l = lang(app)
  const words = currentWords(app)
  const unitNumbers = [...new Set(words.map((w) => w.level).filter((x): x is number => x !== null))].sort((a, b) => a - b)
  const levels = [0, ...unitNumbers, -1]
  const chipName = (n: number) => (n === 0 ? 'All' : n === -1 ? 'Mine' : l === 'zh' ? `HSK ${n}` : `${n}. ${app.units.get(n) ?? ''}`)
  const produce = PRODUCE_KIND[l]
  const produceIcon = l === 'zh' ? '✍️' : '🗣️'
  const chips = h('div.chips')
  const drawChips = () =>
    chips.replaceChildren(
      ...levels.map((n) =>
        h('button.chip', { class: n === level ? 'on' : '', onclick: () => ((level = n), (shown = PAGE), drawChips(), draw()) }, chipName(n)),
      ),
    )

  const draw = () => {
    const rows = words.filter(
      (w) => (level === 0 || (level === -1 ? w.custom : w.level === level)) && matches(w, query.trim()),
    )
    list.replaceChildren(
      ...rows.slice(0, shown).map((w) => {
        const read = app.cards.get(`${w.id}:read`)
        const write = app.cards.get(`${w.id}:${produce}`)
        return h(
          'div.row-word',
          { onclick: () => openWord(app, w, draw) },
          h(l === 'zh' ? 'span.w-hanzi' : 'span.w-phrase', w.text),
          h('span.w-info', pinyinEl(w.forms[0].pinyin), h('span.def', w.forms[0].meanings[0] ?? '')),
          h('span.w-status', h('span', `📖 ${status(read)}`), h('span', `${produceIcon} ${status(write)}`)),
        )
      }),
    )
    more.hidden = rows.length <= shown
  }

  const search = h('input.search', {
    type: 'search',
    placeholder: l === 'zh' ? 'Search 汉字, pinyin or English' : 'Search Dutch or English',
    oninput: (e: Event) => ((query = (e.target as HTMLInputElement).value), (shown = PAGE), draw()),
  })
  drawChips()
  draw()
  root.replaceChildren(langSwitch(app, () => renderWords(app, root)), h('h1', 'Words'), search, chips, list, more)
}

/** Word detail sheet: meanings, stroke order animation, writing on/off. */
export function openWord(app: App, w: Word, onChange: () => void): void {
  const l = langOf(w)
  const write = app.cards.get(`${w.id}:${PRODUCE_KIND[l]}`)
  const strokes = h('div.stroke-row')
  for (const ch of l === 'zh' ? hanziOf(w.text) : []) {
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
    h('div.sheet-head', h(l === 'zh' ? 'span.hanzi.small' : 'span.phrase.small', w.text), h('button.icon', { onclick: () => sayWord(w) }, '🔊')),
    ...w.forms.map((f) => h('div.form', pinyinEl(f.pinyin), h('span.def', f.meanings.join('; ')))),
    w.tip ? h('p.tip', '💡 ', w.tip) : '',
    h('p.meta', levelName(app, l, w.level), l === 'zh' ? ' · tap a character to see its strokes' : ''),
    l === 'zh' ? strokes : '',
    h('label.switch', toggle, l === 'zh' ? ' Practise writing this word' : ' Practise saying this'),
    h('button.primary.wide', { onclick: () => dialog.close() }, 'Done'),
  )
  dialog.addEventListener('close', () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
}
