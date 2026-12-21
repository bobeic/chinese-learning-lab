const chosen = new Map<string, SpeechSynthesisVoice | null>()
/** Voices that stayed silent on this device; skipped from then on. */
const silent = new Set<string>()

export const canSpeak = () => typeof speechSynthesis !== 'undefined'

/** Installed voices for a language, best match first (exact region, then same language). */
export function voicesFor(lang: string): SpeechSynthesisVoice[] {
  if (!canSpeak()) return []
  const base = lang.split('-')[0].toLowerCase()
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase()
  const all = speechSynthesis.getVoices().filter((v) => norm(v).startsWith(base) && !silent.has(v.voiceURI))
  return [...all.filter((v) => norm(v) === lang.toLowerCase()), ...all.filter((v) => norm(v) !== lang.toLowerCase())]
}

/**
 * Reads text aloud with the device's built-in voice, e.g. speak('你好', 'zh-CN').
 * Some iPhone voices are listed but stay silent when picked directly, so if
 * speech hasn't started within 1.5 s we retry with just the language code and
 * let iOS choose its default voice.
 */
export function speak(text: string, lang: string): void {
  if (!canSpeak()) return
  if (!chosen.get(lang)) chosen.set(lang, voicesFor(lang)[0] ?? null)
  // "..." in phrases like "Ik ben ... jaar oud" reads better as a short pause.
  const spoken = text.replace(/\.\.\./g, ', ')
  const make = (voice: SpeechSynthesisVoice | null) => {
    const u = new SpeechSynthesisUtterance(spoken)
    u.lang = lang
    u.rate = lang.startsWith('zh') ? 0.85 : 0.9
    if (voice) u.voice = voice
    return u
  }
  const voice = chosen.get(lang) ?? null
  const u = make(voice)
  if (voice) {
    let started = false
    u.onstart = () => (started = true)
    setTimeout(() => {
      if (started) return
      silent.add(voice.voiceURI)
      chosen.delete(lang)
      speechSynthesis.cancel()
      speechSynthesis.speak(make(null))
    }, 1500)
  }
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}

if (canSpeak()) speechSynthesis.addEventListener?.('voiceschanged', () => chosen.clear())
