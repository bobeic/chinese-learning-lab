import { lang, updateSettings, type App } from '../app'
import { speak } from '../lib/audio'
import type { Lesson } from '../lib/data'
import { h } from './dom'
import { langSwitch } from './lang'

/** Turns "**ik ben**, jij bent" into text with the bold parts in <b>. */
export function richText(text: string): Node[] {
  return text.split('**').map((part, i) => (i % 2 ? h('b', part) : document.createTextNode(part)))
}

/** Learned / total practice cards for a lesson. */
function lessonCounts(app: App, n: number) {
  let total = 0
  let learned = 0
  for (const w of app.words) {
    if (w.grammar?.lesson !== n) continue
    total++
    const c = app.cards.get(`${w.id}:cloze`)
    if (c?.fsrs && c.fsrs.state === 2) learned++
  }
  return { total, learned }
}

/** Grammar tab: a list of short lessons; each one feeds practice cards into Study. */
export function renderGrammar(app: App, root: HTMLElement): void {
  const head = langSwitch(app, () => renderGrammar(app, root))
  if (lang(app) !== 'nl') {
    root.replaceChildren(head, h('h1', 'Grammar'), h('p.meta', 'Grammar lessons are for Dutch so far. Switch to Dutch above.'))
    return
  }
  const started = new Set(app.settings.nlLessonsStarted)
  const next = app.lessons.find((l) => !started.has(l.n))
  root.replaceChildren(
    head,
    h('h1', 'Grammar'),
    h(
      'p.meta',
      'Read a lesson (2 minutes), then tap "Start practising". Its fill-the-gap cards then join your daily Study, ',
      `${app.settings.nlGrammarPerDay} new a day.`,
    ),
    h(
      'div.list',
      ...app.lessons.map((l) => {
        const { total, learned } = lessonCounts(app, l.n)
        const status = started.has(l.n) ? `practising · ${learned}/${total} learned` : l === next ? 'up next' : `${total} exercises`
        return h(
          'div.row-lesson',
          { class: l === next ? 'next' : '', onclick: () => renderLesson(app, root, l) },
          h('span.l-num', String(l.n)),
          h('span.l-title', l.title, l.after ? h('span.def', `Fits after unit ${l.after}`) : ''),
          h('span.w-status', status),
        )
      }),
    ),
  )
}

function renderLesson(app: App, root: HTMLElement, lesson: Lesson): void {
  const started = app.settings.nlLessonsStarted.includes(lesson.n)
  const exercises = app.words.filter((w) => w.grammar?.lesson === lesson.n)
  const toggle = async () => {
    const set = new Set(app.settings.nlLessonsStarted)
    if (started) set.delete(lesson.n)
    else set.add(lesson.n)
    await updateSettings(app, { ...app.settings, nlLessonsStarted: [...set].sort((a, b) => a - b) })
    renderLesson(app, root, lesson)
  }
  root.replaceChildren(
    h('button.link', { onclick: () => renderGrammar(app, root) }, '← All lessons'),
    h('h1', `${lesson.n}. ${lesson.title}`),
    ...lesson.body.map((p) => h('p.lesson-text', ...richText(p))),
    h('h2', 'Examples'),
    h(
      'div.examples',
      ...lesson.examples.map((e) =>
        h(
          'div.example',
          { onclick: () => speak(e.nl, 'nl-NL') },
          h('span.ex-nl', e.nl, ' 🔊'),
          h('span.def', e.en),
        ),
      ),
    ),
    h('h2', 'Practice'),
    h(
      'p.meta',
      started
        ? `These ${exercises.length} fill-the-gap cards are in your Study queue.`
        : `${exercises.length} fill-the-gap cards, e.g. "${exercises[0]?.text ?? ''}"`,
    ),
    h(started ? 'button' : 'button.primary.wide', { onclick: toggle }, started ? 'Stop practising this lesson' : 'Start practising'),
  )
  window.scrollTo(0, 0)
}
