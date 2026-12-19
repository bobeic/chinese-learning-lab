import { updateSettings, type App } from '../app'
import { speak } from '../lib/audio'
import { LANGUAGES, langOf, type Language, type Word } from '../lib/types'
import { h } from './dom'

export const speechCode = (l: Language) => LANGUAGES.find((x) => x.id === l)!.speech
export const sayWord = (w: Word) => speak(w.text, speechCode(langOf(w)))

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
  )
}
