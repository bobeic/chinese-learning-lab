import { lang, type App } from '../app'
import { studyDayStart } from '../lib/srs'
import { streak, summarise } from '../lib/stats'
import { langOf } from '../lib/types'
import { h } from './dom'

/** Small "today so far" panel for the current language, filled in once the review log has loaded. */
export function renderToday(app: App): HTMLElement {
  const el = h('div.today')
  const since = studyDayStart(new Date(), app.settings.dayStartHour)
  const l = lang(app)
  const mine = (wordId: string | undefined) => {
    const w = wordId ? app.wordById.get(wordId) : undefined
    return !!w && langOf(w) === l
  }
  void (async () => {
    const all = (await app.db.getAll('reviews')).filter((r) => mine(app.cards.get(r.cardId)?.wordId))
    const today = all.filter((r) => new Date(r.reviewedAt) >= since)
    const cards = new Map([...app.cards].filter(([, c]) => mine(c.wordId)))
    const s = summarise(today, cards, since)
    const days = streak(all, new Date(), app.settings.dayStartHour)
    const stat = (n: number | string, label: string) => h('div.stat', h('b', String(n)), h('span', label))
    el.append(
      stat(s.reviews, 'reviews'),
      stat(s.newWords, l === 'zh' ? 'new words' : 'new phrases'),
      stat(s.produceReviews, l === 'zh' ? 'written' : 'spoken'),
      stat(`${s.minutes}m`, 'studied'),
      stat(days, 'day streak'),
    )
  })()
  return el
}
