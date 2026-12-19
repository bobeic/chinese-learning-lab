import { syllables } from '../lib/pinyin'

type Child = Node | string | null | undefined | false

/** Tiny element helper: h('div.card', { onclick }, 'text', child) */
type Props = Record<string, unknown>

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K | `${K}.${string}`,
  propsOrChild?: Props | Child,
  ...rest: Child[]
): HTMLElementTagNameMap[K] {
  const isProps =
    typeof propsOrChild === 'object' && propsOrChild !== null && !(propsOrChild instanceof Node)
  const props = (isProps ? propsOrChild : {}) as Props
  const children = isProps ? rest : [propsOrChild as Child, ...rest]
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name as K)
  if (classes.length) el.className = classes.join(' ')
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'class') el.className += ` ${v}`
    else if (k === 'style') el.setAttribute('style', String(v))
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c)
  return el
}

/** Pinyin coloured by tone (Pleco-style colours). */
export function pinyinEl(pinyin: string | undefined): HTMLElement {
  const span = h('span.pinyin')
  if (!pinyin) return span
  for (const s of syllables(pinyin)) span.append(s.tone ? h('span', { class: `tone${s.tone}` }, s.text) : s.text)
  return span
}
