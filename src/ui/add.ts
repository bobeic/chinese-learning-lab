import { addCustomWord, dataUrl, lang, type App } from '../app'
import { hanziOf } from '../lib/data'
import type { Word } from '../lib/types'
import { h, pinyinEl } from './dom'
import { langSwitch } from './lang'
import { matches } from './words'

let dict: Promise<Word[]> | null = null
const loadDict = () => (dict ??= fetch(dataUrl('dict.json')).then((r) => r.json() as Promise<Word[]>))

/** Quick add: a word you heard or saw. It goes to the front of your new words. */
export function renderAdd(app: App, root: HTMLElement): void {
  const l = lang(app)
  const note = h('p.note')
  let produce = true
  const produceBox = h(
    'label.switch',
    h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => (produce = (e.target as HTMLInputElement).checked) }),
    l === 'zh' ? ' Also practise writing it' : ' Also practise saying it',
  )
  const add = async (w: Word) => {
    await addCustomWord(app, w, produce)
    note.textContent = `Added ${w.text}. It'll come up first in your new words.`
  }
  const head = [langSwitch(app, () => renderAdd(app, root)), h('h1', 'Add a word')]
  if (l === 'nl') return renderAddDutch(root, head, produceBox, note, add)

  const results = h('div.list')
  const row = (w: Word) => {
    const have = app.wordById.get(w.id)
    return h(
      'div.row-word',
      h('span.w-hanzi', w.text),
      h('span.w-info', pinyinEl(w.forms[0].pinyin), h('span.def', w.forms.map((f) => f.meanings[0]).join('; '))),
      have
        ? h('span.w-status', have.custom ? 'added' : `in HSK ${have.level}`)
        : h('button.small', { onclick: async () => (await add(w), search()) }, 'Add'),
    )
  }

  let timer = 0
  const search = () => {
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
      const q = input.value.trim()
      if (!q) return results.replaceChildren()
      const all = await loadDict()
      const exact = all.filter((w) => w.text === q)
      const rest = all.filter((w) => w.text !== q && matches(w, q)).slice(0, 30)
      results.replaceChildren(...[...exact, ...rest].map(row))
      if (!exact.length && hanziOf(q).length === [...q].length) results.append(manualChinese(q))
    }, 150)
  }

  /** For words that aren't in the dictionary: fill in pinyin and meaning yourself. */
  const manualChinese = (text: string) => {
    const py = h('input', { placeholder: 'pinyin, e.g. nǎi nai or nai3 nai5' })
    const en = h('input', { placeholder: 'meaning' })
    return h(
      'form.manual',
      {
        onsubmit: (e: Event) => {
          e.preventDefault()
          if (!py.value.trim() || !en.value.trim()) return
          void add({ id: text, text, lang: 'zh', forms: [{ pinyin: py.value.trim(), meanings: [en.value.trim()] }], level: null, freq: 1e6 }).then(search)
        },
      },
      h('p', `${text} isn't in the dictionary. Add it yourself:`),
      py,
      en,
      h('button.primary', { type: 'submit' }, 'Add'),
    )
  }

  const input = h('input.search', { type: 'search', placeholder: 'Type 汉字, pinyin or English', oninput: search })
  root.replaceChildren(...head, h('p.meta', 'Heard a word at home? Look it up and add it.'), input, produceBox, note, results)
  void loadDict()
}

/** Dutch: type the phrase and what it means (e.g. something your grandparents say). */
function renderAddDutch(root: HTMLElement, head: HTMLElement[], produceBox: HTMLElement, note: HTMLElement, add: (w: Word) => Promise<void>) {
  const nl = h('input', { placeholder: 'Dutch, e.g. Lekker weertje, hè?' })
  const en = h('input', { placeholder: 'English, e.g. Nice weather, isn’t it?' })
  const tip = h('input', { placeholder: 'Tip (optional), e.g. Oma says this a lot' })
  const form = h(
    'form.manual',
    {
      onsubmit: async (e: Event) => {
        e.preventDefault()
        const text = nl.value.trim()
        const meaning = en.value.trim()
        if (!text || !meaning) return
        const w: Word = { id: `nl:${text}`, text, lang: 'nl', forms: [{ meanings: [meaning] }], level: null, freq: 1e6 }
        if (tip.value.trim()) w.tip = tip.value.trim()
        await add(w)
        nl.value = en.value = tip.value = ''
      },
    },
    nl,
    en,
    tip,
    h('button.primary', { type: 'submit' }, 'Add'),
  )
  root.replaceChildren(...head, h('p.meta', 'Heard something from your grandparents? Add it here.'), form, produceBox, note)
}
