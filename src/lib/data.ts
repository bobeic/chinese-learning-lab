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
    words.push({ id: e.simplified, text: e.simplified, lang: 'zh', forms, level, freq: e.frequency ?? 1e6 })
  }
  return words.sort((a, b) => (a.level ?? 99) - (b.level ?? 99) || a.freq - b.freq)
}

export interface Unit {
  level: number
  title: string
}

/**
 * Parses the Dutch deck (content/nl.txt):
 *   # Unit 3: Family        starts unit 3
 *   de oma | the grandma | optional tip
 * Other lines starting with # are comments. Order in the file = order you learn them.
 */
export function parseDutch(source: string): { units: Unit[]; words: Word[] } {
  const units: Unit[] = []
  const words: Word[] = []
  const seen = new Set<string>()
  let level = 0
  source.split('\n').forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const unit = /^#\s*Unit\s+(\d+)\s*:\s*(.+)$/i.exec(line)
    if (unit) {
      level = Number(unit[1])
      units.push({ level, title: unit[2].trim() })
      return
    }
    if (line.startsWith('#')) return
    const [text, english, tip] = line.split('|').map((x) => x.trim())
    if (!text || !english) throw new Error(`nl.txt line ${i + 1}: expected "Dutch | English"`)
    if (!level) throw new Error(`nl.txt line ${i + 1}: word before the first "# Unit" heading`)
    const id = `nl:${text}`
    if (seen.has(id)) throw new Error(`nl.txt line ${i + 1}: "${text}" appears twice`)
    seen.add(id)
    const word: Word = { id, text, lang: 'nl', forms: [{ meanings: [english] }], level, freq: words.length }
    if (tip) word.tip = tip
    words.push(word)
  })
  return { units, words }
}

export interface Lesson {
  n: number
  title: string
  /** Suggested after this vocab unit. */
  after: number | null
  /** Explanation paragraphs; **bold** marks key forms. */
  body: string[]
  examples: { nl: string; en: string }[]
}

/**
 * Parses the Dutch grammar course (content/nl-grammar.txt). See the header of
 * that file for the format. Exercises become Words with `grammar` set.
 */
export function parseGrammar(source: string): { lessons: Lesson[]; exercises: Word[] } {
  const lessons: Lesson[] = []
  const exercises: Word[] = []
  let lesson: Lesson | null = null
  let count = 0
  source.split('\n').forEach((raw, i) => {
    const line = raw.trim()
    const where = `nl-grammar.txt line ${i + 1}`
    if (!line || (line.startsWith('#') && !line.startsWith('## '))) return
    const head = /^##\s*Lesson\s+(\d+)\s*:\s*(.+)$/i.exec(line)
    if (head) {
      lesson = { n: Number(head[1]), title: head[2].trim(), after: null, body: [], examples: [] }
      if (lessons.some((l) => l.n === lesson!.n)) throw new Error(`${where}: lesson ${lesson.n} appears twice`)
      lessons.push(lesson)
      count = 0
      return
    }
    if (!lesson) throw new Error(`${where}: text before the first "## Lesson" heading`)
    const current: Lesson = lesson
    if (line.startsWith('after:')) current.after = Number(line.slice(6).trim()) || null
    else if (line.startsWith('>')) current.body.push(line.slice(1).trim())
    else if (line.startsWith('eg:')) {
      const [nl, en] = line.slice(3).split('|').map((x) => x.trim())
      if (!nl || !en) throw new Error(`${where}: expected "eg: Dutch | English"`)
      current.examples.push({ nl, en })
    } else if (line.startsWith('ex:')) {
      const [prompt, answers, en] = line.slice(3).split('|').map((x) => x.trim())
      if (!prompt?.includes('___') || !answers || !en) throw new Error(`${where}: expected "ex: sentence with ___ | answer | English"`)
      count++
      exercises.push({
        id: `nl:g${current.n}.${count}`,
        text: prompt,
        lang: 'nl',
        forms: [{ meanings: [en] }],
        level: null,
        freq: current.n * 100 + count,
        grammar: { lesson: current.n, answers: answers.split('/').map((a) => a.trim()) },
      })
    } else throw new Error(`${where}: don't know what to do with "${line}"`)
  })
  lessons.sort((a, b) => a.n - b.n)
  exercises.sort((a, b) => a.freq - b.freq)
  return { lessons, exercises }
}

/** Lower-case, no punctuation or extra spaces, curly quotes made straight. */
const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Is a typed answer one of the accepted answers? Ignores case and punctuation. */
export function checkAnswer(typed: string, answers: string[]): boolean {
  const t = normalise(typed)
  return !!t && answers.some((a) => normalise(a) === t)
}

/** The exercise sentence with the gap filled in, for audio and the answer. */
export const fillGap = (prompt: string, answer: string) =>
  prompt.replace('___', answer).replace(/\s*\([^)]*\)\s*$/, '').replace(/^(\p{Ll})/u, (c) => c.toUpperCase())

/** The Chinese characters in a word (drops punctuation, letters and symbols like …). */
export function hanziOf(text: string): string[] {
  return [...text].filter((ch) => /\p{Script=Han}/u.test(ch))
}
