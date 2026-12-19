const TONE_MARKS: Record<string, number> = {}
for (const [i, set] of ['āēīōūǖĀĒĪŌŪǕ', 'áéíóúǘÁÉÍÓÚǗ', 'ǎěǐǒǔǚǍĚǏǑǓǙ', 'àèìòùǜÀÈÌÒÙǛ'].entries())
  for (const ch of set) TONE_MARKS[ch] = i + 1

/** Tone of one pinyin syllable from its tone mark: 1-4, or 5 for neutral. */
export function toneOf(syllable: string): number {
  for (const ch of syllable.normalize('NFC')) if (TONE_MARKS[ch]) return TONE_MARKS[ch]
  return 5
}

/** Splits "xué xiào" into syllables with tones, for colouring by tone. */
export function syllables(pinyin: string): { text: string; tone: number }[] {
  return pinyin
    .split(/(\s+)/)
    .filter((s) => s.length)
    .map((text) => ({ text, tone: /\s/.test(text) ? 0 : toneOf(text) }))
}

/** Lower-case, tone marks removed, no spaces: "Xué xiào" → "xuexiao". For search. */
export function plainPinyin(pinyin: string): string {
  return pinyin
    .normalize('NFC')
    .replace(/[üǖǘǚǜÜǕǗǙǛ]/g, 'v')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
}
