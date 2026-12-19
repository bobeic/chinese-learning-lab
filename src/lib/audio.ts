let voice: SpeechSynthesisVoice | null | undefined

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices()
  return (
    voices.find((v) => v.lang === 'zh-CN') ??
    voices.find((v) => v.lang.replace('_', '-').startsWith('zh-CN')) ??
    voices.find((v) => v.lang.startsWith('zh')) ??
    null
  )
}

export const canSpeak = () => typeof speechSynthesis !== 'undefined'

/** Reads Chinese text aloud with the device's built-in voice. */
export function speak(text: string): void {
  if (!canSpeak()) return
  if (!voice) voice = pickVoice()
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.85
  if (voice) u.voice = voice
  speechSynthesis.speak(u)
}

if (canSpeak()) speechSynthesis.addEventListener?.('voiceschanged', () => (voice = pickVoice()))
