import { lang, queueFor, syncSoon, type App } from '../app'
import { checkAnswer, fillGap, hanziOf, hideChars } from '../lib/data'
import { autoSpeak, speak } from '../lib/audio'
import { saveAnswer, undoAnswer } from '../lib/db'
import {
  answer,
  formatInterval,
  GRADES,
  previewDue,
  shouldRequeue,
  suggestWritingGrade,
  type Grade,
  type StudyMode,
} from '../lib/srs'
import type { Card, Language, ReviewLog, Word } from '../lib/types'
import { h, pinyinEl, readingsEl } from './dom'
import { autoSayWord, langSwitch, levelName, muteButton, sayWord } from './lang'
import { gridSvg, makeWriter } from './strokes'
import { renderToday } from './today'

const GRADE_LABEL: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

const MODES: Record<Language, Record<StudyMode, [string, string]>> = {
  zh: {
    both: ['Study', 'Reading and writing'],
    read: ['Reading only', 'See the characters, recall the word'],
    produce: ['Writing only', 'Hear the word, write the characters'],
  },
  nl: {
    both: ['Study', 'Recognising and speaking'],
    read: ['Recognise only', 'Hear and read the Dutch, recall the meaning'],
    produce: ['Speaking and grammar', 'Say it in Dutch, fill in the gaps'],
  },
}
const PRODUCE_WAIT: Record<Language, string> = {
  zh: 'Writing cards start the day after you first read a word',
  nl: 'Speaking cards start the day after you first see a phrase',
}
const ALL_DONE: Record<Language, string> = {
  zh: 'All done for today. 好！Come back tomorrow, or add a word you heard.',
  nl: 'All done for today. Goed gedaan! Come back tomorrow.',
}

/** The study tab: pick a mode, then go through today's cards. */
export function renderStudy(app: App, root: HTMLElement): () => void {
  let cleanup = () => {}
  const start = () => {
    cleanup()
    root.replaceChildren()
    const now = new Date()
    const l = lang(app)
    const both = queueFor(app, now)
    const modeBtn = (mode: StudyMode) => {
      let [label, hint] = MODES[l][mode]
      const { counts } = queueFor(app, now, mode)
      const total = counts.new + counts.learning + counts.review
      if (mode === 'produce' && total === 0) hint = PRODUCE_WAIT[l]
      return h(
        'button.mode',
        { disabled: total === 0, onclick: () => (cleanup = runSession(app, root, mode, start)) },
        h('span.mode-label', label),
        h('span.mode-hint', hint),
        h(
          'span.counts',
          h('span.c-new', String(counts.new)),
          h('span.c-learn', String(counts.learning)),
          h('span.c-due', String(counts.review)),
        ),
      )
    }
    const nothing = both.counts.new + both.counts.learning + both.counts.review === 0
    root.replaceChildren(
      langSwitch(app, start),
      h('h1', 'Today'),
      nothing ? h('p.done', ALL_DONE[l]) : '',
      h('div.modes', modeBtn('both'), modeBtn('read'), modeBtn('produce')),
      h('p.legend', h('span.c-new', 'new'), ' · ', h('span.c-learn', 'learning'), ' · ', h('span.c-due', 'due')),
      renderToday(app),
    )
  }
  start()
  return () => cleanup()
}

const KIND_LABEL: Record<Language, Partial<Record<Card['kind'], string>>> = {
  zh: { read: 'Reading', write: 'Writing' },
  nl: { read: 'Recognise', say: 'Say it', cloze: 'Grammar' },
}

/** The word in big type: characters for Chinese, a phrase for Dutch. */
function textWithAudio(word: Word, audio: Node | string): HTMLElement {
  const zh = (word.lang ?? 'zh') === 'zh'
  return h('div.target-line', h(zh ? 'div.hanzi' : 'div.phrase', word.text), audio)
}

interface Undo {
  previous: Card
  log: ReviewLog
  queue: Card[]
}

function runSession(app: App, root: HTMLElement, mode: StudyMode, onExit: () => void): () => void {
  const { due, fresh } = queueFor(app, new Date(), mode)
  let queue: Card[] = [...due, ...fresh]
  /** Learning cards waiting for their step (1m, 10m) to come round again. */
  let waiting: Card[] = []
  let undo: Undo | null = null
  let teardown = () => {}
  let keyHandler: ((e: KeyboardEvent) => void) | null = null

  const setKeys = (fn: ((e: KeyboardEvent) => void) | null) => {
    if (keyHandler) window.removeEventListener('keydown', keyHandler)
    keyHandler = fn
    if (fn) window.addEventListener('keydown', fn)
  }

  document.body.classList.add('in-session')
  const next = () => {
    teardown()
    setKeys(null)
    const now = Date.now()
    // A learning card whose step has come round goes first; otherwise the queue;
    // if the queue is empty, show waiting learning cards early rather than stop.
    waiting.sort((a, b) => +new Date(a.fsrs!.dueAt) - +new Date(b.fsrs!.dueAt))
    let card: Card | undefined
    if (waiting.length && +new Date(waiting[0].fsrs!.dueAt) <= now) card = waiting.shift()
    else card = queue.shift() ?? waiting.shift()
    if (!card) return finish()
    show(card)
  }

  const finish = () => {
    setKeys(null)
    document.body.classList.remove('in-session')
    root.replaceChildren(
      h('h1', 'Session done'),
      h('p.done', lang(app) === 'zh' ? 'Nice work. 加油！' : 'Nice work. Goed zo!'),
      h('button.primary', { onclick: onExit }, 'Back to today'),
    )
  }

  const show = (card: Card) => {
    const word = app.wordById.get(card.wordId)
    if (!word) return next()
    const started = performance.now()
    const remaining = queue.length + waiting.length + 1
    const head = h(
      'div.session-head',
      h('button.link', { onclick: () => { teardown(); setKeys(null); document.body.classList.remove('in-session'); onExit() } }, '← Stop'),
      h('span.remaining', `${remaining} left`),
      h('div.head-right', muteButton(), h('button.link', { disabled: !undo, onclick: doUndo }, 'Undo')),
    )
    const l = lang(app)
    const meta = h(
      'div.meta',
      word.grammar
        ? `Lesson ${word.grammar.lesson}: ${app.lessons.find((x) => x.n === word.grammar!.lesson)?.title ?? ''}`
        : word.level
          ? levelName(app, l, word.level)
          : 'My word',
      ' · ',
      KIND_LABEL[l][card.kind] ?? card.kind,
      card.fsrs ? null : h('span.badge', 'new'),
    )
    const body = h('div.card-body')
    const actions = h('div.actions')
    root.replaceChildren(head, h('div.card', { class: `${card.kind} lang-${l}` }, meta, body), actions)

    const meaning = () => readingsEl(word.forms)
    const sayBtn = () => h('button.icon', { 'aria-label': 'Play audio', onclick: () => sayWord(word) }, '🔊')
    const tip = () => (word.tip ? h('p.tip', '💡 ', word.tip) : '')

    const grade = (g: Grade, extra: { mistakes?: number; suggested?: Grade } = {}) => {
      const now = new Date()
      const res = answer(app.scheduler, card, g, now, {
        deviceId: app.deviceId,
        durationMs: performance.now() - started,
        ...extra,
      })
      undo = { previous: card, log: res.log, queue: [...queue] }
      app.cards.set(res.card.id, res.card)
      void saveAnswer(app.db, res.card, res.log).then(() => syncSoon(app))
      waiting = waiting.filter((c) => c.id !== card.id)
      if (shouldRequeue(res.card, now)) waiting.push(res.card)
      next()
    }

    const gradeBar = (suggested?: Grade, extra: { mistakes?: number } = {}) => {
      const now = new Date()
      const due = previewDue(app.scheduler, card, now)
      actions.replaceChildren(
        h(
          'div.grades',
          ...GRADES.map((g) =>
            h(
              'button.grade',
              { class: `g${g}${suggested === g ? ' suggested' : ''}`, onclick: () => grade(g, { ...extra, suggested }) },
              h('span.g-label', GRADE_LABEL[g]),
              h('span.g-when', formatInterval(now, due.get(g)!)),
            ),
          ),
        ),
      )
      setKeys((e) => {
        if (['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) as Grade, { ...extra, suggested })
        else if (e.key === ' ' && suggested) {
          e.preventDefault()
          grade(suggested, { ...extra, suggested })
        }
      })
    }

    const showAnswerButton = (reveal: () => void, label = 'Show answer') => {
      actions.append(h('button.primary.wide', { onclick: reveal }, label))
      setKeys((e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          reveal()
        }
      })
    }

    if (card.kind === 'read') {
      body.append(h('div.target', textWithAudio(word, l === 'nl' ? sayBtn() : '')))
      // Chinese: reading practice, so the sound is part of the answer.
      // Dutch: hearing it is the point, so play it straight away.
      if (l === 'nl') autoSayWord(word)
      showAnswerButton(() => {
        actions.replaceChildren()
        body.append(h('div.answer', meaning(), tip(), l === 'zh' ? sayBtn() : ''))
        if (l === 'zh') autoSayWord(word)
        gradeBar()
      })
      return
    }

    if (card.kind === 'cloze' && word.grammar) {
      // Grammar card: type the missing word, the app checks it.
      const answers = word.grammar.answers
      const [before, after] = word.text.split('___')
      const input = h('input.gap', {
        type: 'text',
        autocapitalize: 'off',
        autocomplete: 'off',
        spellcheck: false,
        'aria-label': 'Missing word',
        size: Math.max(4, ...answers.map((a) => a.length)),
      })
      body.append(
        h('div.gap-sentence', before, input, after),
        h('span.def', word.forms[0].meanings[0]),
      )
      const check = () => {
        const right = checkAnswer(input.value, answers)
        input.disabled = true
        input.classList.add(right ? 'right' : 'wrong')
        const full = fillGap(word.text, answers[0])
        body.append(
          h(
            'div.answer',
            h('p.feedback', { class: right ? 'good' : 'bad' }, right ? '✓ Correct' : `✗ The answer is "${answers.join('" or "')}"`),
            h('div.target-line', h('span.ex-nl', full), h('button.icon', { 'aria-label': 'Play audio', onclick: () => speak(full, 'nl-NL') }, '🔊')),
          ),
        )
        autoSpeak(full, 'nl-NL')
        actions.replaceChildren()
        gradeBar(right ? 3 : 1)
      }
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          if (!input.disabled) check()
        }
      })
      actions.append(h('button.primary.wide', { onclick: () => !input.disabled && check() }, 'Check'))
      setTimeout(() => input.focus(), 50)
      return
    }

    if (card.kind === 'say') {
      // Speaking card: see the English, say the Dutch out loud, then check.
      body.append(h('div.prompt', h('span.say-en', word.forms[0].meanings.join('; ')), h('p.meta', 'Say it out loud in Dutch')))
      showAnswerButton(() => {
        actions.replaceChildren()
        body.append(h('div.answer', textWithAudio(word, sayBtn()), tip()))
        autoSayWord(word)
        gradeBar()
      }, 'Check')
      return
    }

    // Writing card: hear/see the word, then write each character in turn.
    const chars = hanziOf(word.text)
    if (!chars.length) return grade(3)
    // Keep the prompt short so the writing box fits on a phone screen.
    const first = word.forms[0]
    const prompt = h(
      'div.prompt',
      h('div.prompt-line', pinyinEl(first.pinyin), sayBtn()),
      // Hide the character itself if the dictionary meaning mentions it.
      h('span.def', hideChars(first.meanings.slice(0, 2).join('; '), word.text)),
    )
    body.append(prompt)
    autoSayWord(word)
    const size = Math.max(200, Math.min(360, root.clientWidth - 24, window.innerHeight - 300))
    const done = h('div.written')
    const box = h('div.writebox', { style: `width:${size}px;height:${size}px` })
    // Live feedback: a right stroke snaps into a neat version, a wrong one fades away.
    // This line says which happened, so a vanished stroke isn't a mystery.
    const status = h('p.stroke-status', 'Write the first stroke. Right strokes snap into place; wrong ones fade.')
    body.append(done, box, status)
    let index = 0
    let mistakes = 0
    let revealed = false
    let writer: ReturnType<typeof makeWriter> | null = null

    const finishWriting = () => {
      prompt.replaceChildren(h('div.prompt-line', h('span.hanzi.small', word.text), pinyinEl(first.pinyin), sayBtn()))
      done.remove()
      status.remove()
      const suggested = suggestWritingGrade(mistakes, chars.length, revealed)
      actions.replaceChildren()
      body.append(
        h(
          'p.feedback',
          revealed ? 'Shown. Have another go next time.' : mistakes === 0 ? 'Perfect strokes.' : `${mistakes} wrong stroke${mistakes === 1 ? '' : 's'}.`,
        ),
      )
      gradeBar(suggested, { mistakes })
      actions.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }

    const writeChar = () => {
      box.replaceChildren(gridSvg(size))
      const target = h('div.writer')
      box.append(target)
      const ch = chars[index]
      box.dataset.char = ch
      writer = makeWriter(target, ch, size, { showCharacter: false, showOutline: false })
      void writer.quiz({
        showHintAfterMisses: app.settings.hintAfterMisses,
        leniency: 1.1,
        onMistake: (d) => {
          mistakes++
          status.className = 'stroke-status bad'
          status.textContent =
            d.mistakesOnStroke >= app.settings.hintAfterMisses
              ? 'Not quite. Follow the flashing hint for this stroke.'
              : 'Not quite, so it faded. Check the stroke order and direction, then try again.'
        },
        onCorrectStroke: (d) => {
          status.className = 'stroke-status good'
          status.textContent = d.strokesRemaining ? `✓ ${d.strokesRemaining} stroke${d.strokesRemaining === 1 ? '' : 's'} to go` : '✓ Done'
        },
        onComplete: () => {
          done.append(h('span.done-char', ch))
          index++
          setTimeout(() => (index < chars.length ? writeChar() : finishWriting()), 450)
        },
      })
    }

    const outline = () => {
      writer?.showOutline()
      mistakes += 2
    }
    const giveUp = () => {
      revealed = true
      writer?.cancelQuiz()
      // Show every character, animating the one you were on.
      for (let i = index; i < chars.length; i++) done.append(h('span.done-char.revealed', chars[i]))
      box.replaceChildren(gridSvg(size))
      const target = h('div.writer')
      box.append(target)
      const w = makeWriter(target, chars[Math.min(index, chars.length - 1)], size, { showCharacter: false })
      void w.loopCharacterAnimation()
      teardown = () => w.pauseAnimation()
      finishWriting()
    }
    actions.append(
      h('div.row', h('button', { onclick: outline }, 'Show outline'), h('button', { onclick: giveUp }, "I don't know")),
    )
    teardown = () => writer?.cancelQuiz()
    writeChar()
  }

  const doUndo = () => {
    if (!undo) return
    const u = undo
    undo = null
    teardown()
    app.cards.set(u.previous.id, u.previous)
    void undoAnswer(app.db, u.previous, u.log.id).then(() => syncSoon(app))
    waiting = waiting.filter((c) => c.id !== u.previous.id)
    queue = [u.previous, ...u.queue.filter((c) => c.id !== u.previous.id)]
    next()
  }

  next()
  return () => {
    teardown()
    setKeys(null)
    document.body.classList.remove('in-session')
  }
}
