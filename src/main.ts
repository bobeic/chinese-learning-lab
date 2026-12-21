import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { loadApp, type App } from './app'
import { h } from './ui/dom'
import { renderAdd } from './ui/add'
import { renderGrammar } from './ui/grammar'
import { renderProgress } from './ui/progress'
import { renderStudy } from './ui/study'
import { renderWords } from './ui/words'

type Tab = 'study' | 'words' | 'grammar' | 'add' | 'progress'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'study', label: 'Study', icon: '学' },
  { id: 'words', label: 'Words', icon: '词' },
  { id: 'grammar', label: 'Grammar', icon: '¶' },
  { id: 'add', label: 'Add', icon: '＋' },
  { id: 'progress', label: 'Progress', icon: '进' },
]

registerSW({ immediate: true })
void navigator.storage?.persist?.()

const main = h('main')
const nav = h('nav.tabs')
document.querySelector('#app')!.replaceChildren(main, nav)
main.append(h('p.loading', 'Loading…'))

let cleanup: () => void = () => {}

function show(app: App, tab: Tab) {
  cleanup()
  cleanup = () => {}
  location.hash = tab
  nav.replaceChildren(
    ...TABS.map((t) =>
      h('button.tab', { class: t.id === tab ? 'on' : '', onclick: () => show(app, t.id) }, h('span.tab-icon', t.icon), h('span', t.label)),
    ),
  )
  main.replaceChildren()
  const view = h('section.view')
  main.append(view)
  if (tab === 'study') cleanup = renderStudy(app, view)
  if (tab === 'words') renderWords(app, view)
  if (tab === 'grammar') renderGrammar(app, view)
  if (tab === 'add') renderAdd(app, view)
  if (tab === 'progress') renderProgress(app, view)
}

loadApp()
  .then((app) => {
    const initial = location.hash.slice(1) as Tab
    show(app, TABS.some((t) => t.id === initial) ? initial : 'study')
  })
  .catch((err) => main.replaceChildren(h('p.error', `Couldn't start: ${err}`)))
