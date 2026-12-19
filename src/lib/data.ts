import type { Word, WordForm } from './types'

/** One entry of complete.json from the Complete HSK Vocabulary project. */
export interface SourceEntry {
  simplified: string
  level: string[]
  frequency?: number
  forms: { transcriptions: { pinyin: string }; meanings: string[] }[]
}

const MAX_FORMS = 3
const MAX_MEANINGS = 3

/** HSK 3.0 (2025 revision) level, from tags like "newest-2". Null if not in levels 1-7. */
export function hskLevel(tags: string[]): number | null {
  const levels = tags
    .map((t) => /^newest-(\d)$/.exec(t)?.[1])
    .filter((x): x is string => x !== undefined)
    .map(Number)
  return levels.length ? Math.min(...levels) : null
}

/**
 * Turns source entries into compact Word records, sorted by level then frequency
 * (most common first), which is the order new words are introduced.
 */
export function toWords(
  source: SourceEntry[],
  opts: { maxLevel: number; includeUnlevelled?: boolean },
): Word[] {
  const seen = new Set<string>()
  const words: Word[] = []
  for (const e of source) {
    const level = hskLevel(e.level)
    if (level === null ? !opts.includeUnlevelled : level > opts.maxLevel) continue
    if (seen.has(e.simplified)) continue
    seen.add(e.simplified)
    const forms: WordForm[] = []
    for (const f of e.forms) {
      const pinyin = f.transcriptions.pinyin
      if (forms.some((x) => x.pinyin === pinyin)) continue
      forms.push({ pinyin, meanings: f.meanings.slice(0, MAX_MEANINGS) })
      if (forms.length === MAX_FORMS) break
    }
    if (!forms.length) continue
    words.push({ id: e.simplified, hanzi: e.simplified, forms, level, freq: e.frequency ?? 1e6 })
  }
  return words.sort((a, b) => (a.level ?? 99) - (b.level ?? 99) || a.freq - b.freq)
}

/** The Chinese characters in a word (drops punctuation, letters and symbols like …). */
export function hanziOf(text: string): string[] {
  return [...text].filter((ch) => /\p{Script=Han}/u.test(ch))
}
