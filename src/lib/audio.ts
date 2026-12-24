const chosen = new Map<string, SpeechSynthesisVoice | null>()
/** Voices that stayed silent on this device; skipped from then on. */
const silent = new Set<string>()

export const canSpeak = () => typeof speechSynthesis !== 'undefined'

/**
 * iPhone silent switch: speech counts as "ambient" sound, so it's muted when the
 * ringer is off. Media playback isn't. Telling Safari this page plays media
 * (navigator.audioSession, Safari 17+), and on older iOS keeping a silent
 * <audio> loop running, makes speech play with the ringer off too.
 * Must start from a tap, which is why it runs on the first speak().
 */
let unmuted = false
let keepAlive: HTMLAudioElement | null = null

/** 0.5 s of silence as a WAV data URL (8 kHz, 8-bit mono). */
function silentWav(): string {
  const samples = 4000
  const bytes = new Uint8Array(44 + samples)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => [...s].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true)
  text(36, 'data'); view.setUint32(40, samples, true)
  bytes.fill(128, 44) // 8-bit silence is the midpoint
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return `data:audio/wav;base64,${btoa(bin)}`
}

export function unmuteForSilentSwitch(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback'
  if (unmuted) {
    if (keepAlive?.paused) void keepAlive.play().catch(() => {})
    return
  }
  unmuted = true
  if (session) return
  keepAlive = new Audio(silentWav())
  keepAlive.loop = true
  keepAlive.setAttribute('playsinline', '')
  void keepAlive.play().catch(() => {})
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) keepAlive?.pause()
  })
}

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
  unmuteForSilentSwitch()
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

// ---------------------------------------------------------------- mute

/** Kept on this device only (not synced): muting is about where you are right now. */
const MUTE_KEY = 'lab-audio-muted'

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(MUTE_KEY, '1')
    else localStorage.removeItem(MUTE_KEY)
  } catch {
    // Private browsing without storage: the switch just won't be remembered.
  }
  if (muted && canSpeak()) speechSynthesis.cancel()
}

/** Audio that plays by itself when a card appears: skipped while muted. Tapping 🔊 always plays. */
export function autoSpeak(text: string, lang: string): void {
  if (!isMuted()) speak(text, lang)
}
