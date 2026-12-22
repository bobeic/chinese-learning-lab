import { runSync, syncStatus, type App } from '../app'
import { SYNC_SERVER } from '../config'
import { getSyncState, newSyncCode, parseCode, setSyncState, startSync } from '../lib/sync'
import { h } from './dom'

const time = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'never')

/** The "Sync" section on the Progress tab. Re-renders itself into `box`. */
export function renderSyncSection(app: App, box: HTMLElement, onChanged: () => void): void {
  if (!SYNC_SERVER) {
    box.replaceChildren(h('p.meta', "Sync isn't set up yet: the app needs its Supabase project first."))
    return
  }
  const redraw = () => renderSyncSection(app, box, onChanged)
  const sync = async () => {
    const r = runSync(app)
    redraw()
    await r
    redraw()
    onChanged()
  }

  void getSyncState(app.db).then((state) => {
    if (!state) {
      const input = h('input.code-input', { placeholder: 'xxxx-xxxx-xxxx-xxxx-xxxx', autocapitalize: 'off', autocomplete: 'off', spellcheck: false })
      const error = h('p.feedback.bad')
      const join = async () => {
        const code = parseCode(input.value)
        if (!code) {
          error.textContent = "That doesn't look like a sync code (20 letters and numbers)."
          return
        }
        await startSync(app.db, code)
        await sync()
      }
      box.replaceChildren(
        h('p.meta', 'Keeps your progress the same on your phone and laptop. Each answer is copied to the other device, so nothing studied on either one is lost.'),
        h('p', h('b', 'First device: '), 'make a sync code.'),
        h('button', { onclick: async () => { await startSync(app.db, newSyncCode()); await sync() } }, 'Turn on sync'),
        h('p', h('b', 'Other device: '), 'type the code from your first device.'),
        h('div.row', input, h('button', { onclick: join }, 'Join')),
        error,
      )
      return
    }
    const link = `${location.origin}${location.pathname}?sync=${state.code}`
    const copy = (text: string, btn: HTMLButtonElement) =>
      void navigator.clipboard?.writeText(text).then(() => {
        btn.textContent = 'Copied ✓'
      })
    const statusLine =
      syncStatus.state === 'syncing'
        ? 'Syncing…'
        : syncStatus.state === 'error'
          ? `Couldn't sync: ${syncStatus.message}`
          : `Last synced: ${time(state.lastSyncAt ?? undefined)}`
    const copyCode = h('button.small', 'Copy code')
    copyCode.onclick = () => copy(state.code, copyCode)
    const copyLink = h('button.small', 'Copy link')
    copyLink.onclick = () => copy(link, copyLink)
    box.replaceChildren(
      h('p', { class: syncStatus.state === 'error' ? 'feedback bad' : 'meta' }, statusLine),
      h('p.meta', 'Your sync code. Type it into the app on your other device, or open the link there. Keep it private, like a password.'),
      h('p.sync-code', state.code),
      h('div.row', copyCode, copyLink),
      h(
        'div.row',
        h('button', { onclick: sync, disabled: syncStatus.state === 'syncing' }, 'Sync now'),
        h(
          'button',
          {
            onclick: async () => {
              await setSyncState(app.db, undefined)
              redraw()
            },
          },
          'Stop syncing here',
        ),
      ),
    )
  })
}

/** Opening the app with ?sync=CODE links this device (handy on a laptop). */
export async function joinFromLink(app: App): Promise<void> {
  const params = new URLSearchParams(location.search)
  const code = parseCode(params.get('sync') ?? '')
  if (!code) return
  params.delete('sync')
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`)
  if (!SYNC_SERVER || (await getSyncState(app.db))) return
  await startSync(app.db, code)
}
