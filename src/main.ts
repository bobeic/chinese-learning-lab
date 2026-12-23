import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { loadApp, onSync, runSync, type App } from './app'
import { joinFromLink } from './ui/sync'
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

// New versions install in the background and the page reloads into them.
// Besides each start, look for one when you come back to the app and every hour,
// but never in the middle of a study session (the reload would cut it short).
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => {
      if (!document.body.classList.contains('in-session') && navigator.onLine !== false) void reg.update()
    }
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    setInterval(check, 60 * 60 * 1000)
  },
})
void navigator.storage?.persist?.()

const main = h('main')
const nav = h('nav.tabs')
document.querySelector('#app')!.replaceChildren(main, nav)
main.append(h('p.loading', 'Loading…'))

let cleanup: () => void = () => {}
let current: Tab = 'study'

function show(app: App, tab: Tab) {
  cleanup()
  cleanup = () => {}
  current = tab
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
    startSyncing(app)
  })
  .catch((err) => main.replaceChildren(h('p.error', `Couldn't start: ${err}`)))

/** Sync when the app opens, when you come back to it, and when you leave it. */
function startSyncing(app: App) {
  onSync((changed) => {
    // Redraw with what arrived, but never in the middle of a study session.
    const studying = current === 'study' && !main.querySelector('.mode')
    if (changed && !studying && current !== 'progress') show(app, current)
  })
  void joinFromLink(app).then(() => runSync(app))
  document.addEventListener('visibilitychange', () => void runSync(app))
  window.addEventListener('online', () => void runSync(app))
}
