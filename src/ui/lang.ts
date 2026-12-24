import { updateSettings, type App } from '../app'
import { autoSpeak, isMuted, setMuted, speak } from '../lib/audio'
import { LANGUAGES, langOf, type Language, type Word } from '../lib/types'
import { h } from './dom'

export const speechCode = (l: Language) => LANGUAGES.find((x) => x.id === l)!.speech
export const sayWord = (w: Word) => speak(w.text, speechCode(langOf(w)))
/** Plays the word unless sound is switched off (for audio that starts by itself). */
export const autoSayWord = (w: Word) => autoSpeak(w.text, speechCode(langOf(w)))

/** 🔊 / 🔇 switch: turns off the audio that plays by itself. Remembered on this device. */
export function muteButton(): HTMLButtonElement {
  const btn = h('button.mute', { type: 'button' })
  const draw = () => {
    const muted = isMuted()
    btn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on'
    btn.classList.toggle('off', muted)
    btn.setAttribute('aria-pressed', String(muted))
    btn.title = muted ? 'Audio is off: cards stay silent unless you tap 🔊' : 'Audio plays when a card appears'
  }
  btn.onclick = () => {
    setMuted(!isMuted())
    draw()
  }
  draw()
  return btn
}

/** Name of a word's group: "HSK 2" or "Unit 3: Family". */
export function levelName(app: App, l: Language, level: number | null): string {
  if (level === null) return 'Added by you'
  if (l === 'zh') return `HSK ${level}`
  const title = app.units.get(level)
  return title ? `Unit ${level}: ${title}` : `Unit ${level}`
}

/** 🇨🇳 Chinese | 🇳🇱 Dutch switch shown at the top of each tab. */
export function langSwitch(app: App, onChange: () => void): HTMLElement {
  return h(
    'div.lang-switch',
    ...LANGUAGES.map((l) =>
      h(
        'button.lang',
        {
          class: l.id === app.settings.language ? 'on' : '',
          onclick: async () => {
            if (l.id === app.settings.language) return
            await updateSettings(app, { ...app.settings, language: l.id })
            onChange()
          },
        },
        `${l.flag} ${l.name}`,
      ),
    ),
    muteButton(),
  )
}
