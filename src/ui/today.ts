import type { App } from '../app'
import { studyDayStart } from '../lib/srs'
import { streak, summarise } from '../lib/stats'
import { h } from './dom'

/** Small "today so far" panel, filled in once the review log has loaded. */
export function renderToday(app: App): HTMLElement {
  const el = h('div.today')
  const since = studyDayStart(new Date(), app.settings.dayStartHour)
  void (async () => {
    const all = await app.db.getAll('reviews')
    const today = all.filter((l) => new Date(l.reviewedAt) >= since)
    const s = summarise(today, app.cards, since)
    const days = streak(all, new Date(), app.settings.dayStartHour)
    const stat = (n: number | string, label: string) => h('div.stat', h('b', String(n)), h('span', label))
    el.append(
      stat(s.reviews, 'reviews'),
      stat(s.newWords, 'new words'),
      stat(s.writingReviews, 'written'),
      stat(`${s.minutes}m`, 'studied'),
      stat(days, days === 1 ? 'day streak' : 'day streak'),
    )
  })()
  return el
}
