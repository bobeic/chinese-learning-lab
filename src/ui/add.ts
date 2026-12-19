import { addCustomWord, dataUrl, type App } from '../app'
import { hanziOf } from '../lib/data'
import type { Word } from '../lib/types'
import { h, pinyinEl } from './dom'
import { matches } from './words'

let dict: Promise<Word[]> | null = null
const loadDict = () => (dict ??= fetch(dataUrl('dict.json')).then((r) => r.json() as Promise<Word[]>))

/** Quick add: a word you heard or saw. It goes to the front of your new words. */
export function renderAdd(app: App, root: HTMLElement): void {
  const results = h('div.list')
  const note = h('p.note')
  let writing = true
  const writingBox = h('label.switch', h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => (writing = (e.target as HTMLInputElement).checked) }), ' Also practise writing it')

  const add = async (w: Word) => {
    await addCustomWord(app, w, writing)
    note.textContent = `Added ${w.hanzi}. It'll come up first in your new words.`
    search()
  }

  const row = (w: Word) => {
    const have = app.wordById.get(w.id)
    return h(
      'div.row-word',
      h('span.w-hanzi', w.hanzi),
      h('span.w-info', pinyinEl(w.forms[0].pinyin), h('span.def', w.forms.map((f) => f.meanings[0]).join('; '))),
      have
        ? h('span.w-status', have.custom ? 'added' : `in HSK ${have.level}`)
        : h('button.small', { onclick: () => void add(w) }, 'Add'),
    )
  }

  let timer = 0
  const search = () => {
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
      const q = input.value.trim()
      if (!q) return results.replaceChildren()
      const all = await loadDict()
      const exact = all.filter((w) => w.hanzi === q)
      const rest = all.filter((w) => w.hanzi !== q && matches(w, q)).slice(0, 30)
      results.replaceChildren(...[...exact, ...rest].map(row))
      if (!exact.length && hanziOf(q).length === [...q].length) results.append(manual(q))
    }, 150)
  }

  /** For words that aren't in the dictionary: fill in pinyin and meaning yourself. */
  const manual = (hanzi: string) => {
    const py = h('input', { placeholder: 'pinyin, e.g. nǎi nai or nai3 nai5' })
    const en = h('input', { placeholder: 'meaning' })
    return h(
      'form.manual',
      { onsubmit: (e: Event) => {
        e.preventDefault()
        if (!py.value.trim() || !en.value.trim()) return
        void add({ id: hanzi, hanzi, forms: [{ pinyin: py.value.trim(), meanings: [en.value.trim()] }], level: null, freq: 1e6 })
      } },
      h('p', `${hanzi} isn't in the dictionary. Add it yourself:`),
      py,
      en,
      h('button.primary', { type: 'submit' }, 'Add'),
    )
  }

  const input = h('input.search', { type: 'search', placeholder: 'Type 汉字, pinyin or English', oninput: search })
  root.replaceChildren(h('h1', 'Add a word'), h('p.meta', 'Heard a word at home? Look it up and add it.'), input, writingBox, note, results)
  void loadDict()
}
