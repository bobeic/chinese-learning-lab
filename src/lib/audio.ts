const voices = new Map<string, SpeechSynthesisVoice | null>()

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const all = speechSynthesis.getVoices()
  const base = lang.split('-')[0]
  return (
    all.find((v) => v.lang.replace('_', '-') === lang) ??
    all.find((v) => v.lang.startsWith(base)) ??
    null
  )
}

export const canSpeak = () => typeof speechSynthesis !== 'undefined'

/** Reads text aloud with the device's built-in voice, e.g. speak('你好', 'zh-CN'). */
export function speak(text: string, lang: string): void {
  if (!canSpeak()) return
  if (!voices.get(lang)) voices.set(lang, pickVoice(lang))
  speechSynthesis.cancel()
  // "..." in phrases like "Ik ben ... jaar oud" reads better as a short pause.
  const u = new SpeechSynthesisUtterance(text.replace(/\.\.\./g, ', '))
  u.lang = lang
  u.rate = lang.startsWith('zh') ? 0.85 : 0.9
  const voice = voices.get(lang)
  if (voice) u.voice = voice
  speechSynthesis.speak(u)
}

if (canSpeak()) speechSynthesis.addEventListener?.('voiceschanged', () => voices.clear())
