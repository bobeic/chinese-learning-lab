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
/** Rarer readings show fewer meanings: they're a footnote. */
const MAX_OTHER_MEANINGS = 2

/** HSK 3.0 (2025 revision) level, from tags like "newest-2". Null if not in levels 1-7. */
export function hskLevel(tags: string[]): number | null {
  const levels = tags
    .map((t) => /^newest-(\d)$/.exec(t)?.[1])
    .filter((x): x is string => x !== undefined)
    .map(Number)
  return levels.length ? Math.min(...levels) : null
}

/**
 * Dictionary lines that teach nothing on a flashcard ("old variant of 和", "see 夫",
 * "surname He") and, worse, can show the very character you're meant to write.
 */
const NOISE = /^(?:\(?(?:old|archaic|ancient|unofficial|erroneous|non-standard|literary)\)? )*(?:variant of|see\b|see also\b|used in\b|surname\b|abbr\. for\b|Taiwan pr\.|erhua variant of)/i
/** Old, literary, regional or rude senses: real, but not what a learner needs on a card. */
const RARE = /radical in Chinese characters|^penis$|\(Note:|^\(slang\)|^\(Tw\)|^(?:\((?:archaic|literary|classical|old|Tw|dialect|onom\.)\)|euphemistic|\(bound form\) the )|\((?:archaic|literary|classical)\)$/i

/** Drops noise lines and strips pronunciation notes like "(Taiwan pr. [hàn])". */
export function cleanMeanings(meanings: string[]): string[] {
  const out: string[] = []
  for (const m of meanings) {
    if (NOISE.test(m.trim()) || RARE.test(m.trim())) continue
    const clean = m
      // Grammar labels a learner doesn't need on a card: "(bound form) shop" -> "shop".
      .replace(/^(?:\((?:bound form|coll\.|adverb|pronoun|specifier|informal)\)\s*)+/i, '')
      .replace(/\s*\(?(?:Taiwan|colloquial) pr\. \[[^\]]*\]\)?/g, '')
      .replace(/\s*\(also pr\. \[[^\]]*\]\)/g, '')
      .trim()
    if (clean && !out.includes(clean)) out.push(clean)
  }
  return out
}

/**
 * The reading to show first, where counting words gets it wrong: grammar words
 * (了 le, 都 dōu) are hardly ever part of other words, and for some two-character
 * words the dictionary lists a rare literal sense first (东西 "east and west").
 * Checked by hand for HSK levels 1-4.
 */
const MAIN_READING: Record<string, string> = {
  了: 'le', 都: 'dōu', 还: 'hái', 给: 'gěi', 吧: 'ba', 吗: 'ma', 几: 'jǐ', 哪: 'nǎ', 着: 'zhe',
  比: 'bǐ', 教: 'jiāo', 累: 'lèi', 为: 'wèi', 中: 'zhōng', 更: 'gèng', 干: 'gàn', 差: 'chà',
  脏: 'zāng', 鸟: 'niǎo', 将: 'jiāng', 当: 'dāng', 弹: 'tán', 趟: 'tàng', 得: 'de', 子: 'zǐ', 的: 'de',
  东西: 'dōng xi', 多少: 'duō shao', 告诉: 'gào su', 妻子: 'qī zi', 故事: 'gù shi', 地方: 'dì fang',
  起来: 'qǐ lai', 生意: 'shēng yi', 说法: 'shuō fa', 好处: 'hǎo chu', 孙子: 'sūn zi', 大夫: 'dài fu',
  结果: 'jié guǒ', 重点: 'zhòng diǎn', 女人: 'nǚ rén', 出来: 'chū lái', 过去: 'guò qù', 便宜: 'pián yi',
}

/** Main-reading meanings where the dictionary's first lines are the wrong ones for a learner. */
const MAIN_MEANINGS: Record<string, string[]> = {
  // Grammar words: the dictionary describes them; these say what they do.
  的: ["of; 's (possessive)", 'links a describing word to a noun'],
  了: ['(completed action)', '(change of situation: now, already)'],
  着: ['-ing (ongoing action or state)'],
  得: ['links a verb to how well/how much (跑得很快)', 'to get; must (other readings)'],
  吗: ['(yes/no question)'],
  呢: ['and ...? what about ...?', '(ongoing action, softens a question)'],
  吧: ["(suggestion: let's ...)", '(checking: ..., right?)'],
  们: ['(plural for people: 我们, 你们)'],
  很: ['very; quite'],
  也: ['also; too', 'either (in negatives)'],
  就: ['then; right away', 'just; only; exactly'],
  个: ['(general measure word: 一个人)', 'individual'],
  些: ['some; a few'],
  第: ['(ordinal prefix: 第一 first, 第二 second)'],
  你: ['you'],
  他: ['he; him'],
  在: ['at; in; on (a place)', '(doing something right now)'],
  不: ['not; no'],
  有: ['to have', 'there is; there are'],
  这: ['this; these'],
  那: ['that; those', 'then; in that case'],
  上: ['up; on; above', 'last (上个月 last month); to go up'],
  来: ['to come'],
  老: ['old', 'always; very (老是 always)'],
  才: ['only then; not until', 'only (just)'],
  可: ['but; however', 'can; may'],
  比: ['than (comparisons: 我比他高)', 'to compare'],
  别: ["don't (别走 don't go)", 'other; another'],
  当: ['to be; to act as', 'when; during', 'should; ought to'],
  干: ['to do; to work', 'capable'],
  里: ['inside; in', 'interior', 'li (half a kilometre)'],
  把: ['(puts the object before the verb: 把 + noun + verb)', 'to hold; to grasp', 'classifier for things with handles'],
}

const syllableKey = (s: string) => s.normalize('NFC').toLowerCase()

/**
 * For characters with several readings: how often each reading is used inside other
 * words ("行" is xíng in 不行, 行李 and háng in 银行). Counting common words this way
 * tells us which reading to show first. Map key: `${char}|${syllable}`.
 */
export function readingUse(source: SourceEntry[]): Map<string, { count: number; example?: { text: string; pinyin: string; freq: number } }> {
  const use = new Map<string, { count: number; example?: { text: string; pinyin: string; freq: number } }>()
  for (const e of source) {
    const chars = [...e.simplified]
    if (chars.length < 2) continue
    const level = hskLevel(e.level)
    const freq = e.frequency ?? 1e6
    // Common, listed words count most.
    const weight = level !== null ? 3 : freq < 20_000 ? 1 : 0
    if (!weight) continue
    const pinyin = e.forms[0]?.transcriptions.pinyin ?? ''
    const syl = pinyin.split(/\s+/)
    if (syl.length !== chars.length) continue
    chars.forEach((c, i) => {
      const key = `${c}|${syllableKey(syl[i])}`
      const u = use.get(key) ?? { count: 0 }
      u.count += weight
      if (!u.example || freq < u.example.freq) u.example = { text: e.simplified, pinyin, freq }
      use.set(key, u)
    })
  }
  return use
}

/**
 * Turns source entries into compact Word records, sorted by level then frequency
 * (most common first), which is the order new words are introduced.
 *
 * Each reading (pinyin) becomes one form. Dictionary noise is dropped, readings
 * spelled the same are merged, the most used reading goes first, and each rarer
 * reading gets an example word so you can see where it's used (会 kuài: 会计).
 */
export function toWords(
  source: SourceEntry[],
  opts: { maxLevel: number; includeUnlevelled?: boolean },
): Word[] {
  const use = readingUse(source)
  const seen = new Set<string>()
  const words: Word[] = []
  for (const e of source) {
    const level = hskLevel(e.level)
    if (level === null ? !opts.includeUnlevelled : level > opts.maxLevel) continue
    if (seen.has(e.simplified)) continue
    seen.add(e.simplified)
    // Merge forms with the same pinyin (the source splits them by traditional spelling).
    const merged: { pinyin: string; meanings: string[] }[] = []
    for (const f of e.forms) {
      const pinyin = f.transcriptions.pinyin
      const meanings = cleanMeanings(f.meanings)
      if (!meanings.length) continue
      const same = merged.find((x) => x.pinyin === pinyin)
      if (same) same.meanings = cleanMeanings([...same.meanings, ...meanings])
      else merged.push({ pinyin, meanings })
    }
    if (!merged.length) {
      // Nothing left after cleaning: keep the first form as it was.
      const f = e.forms[0]
      if (!f) continue
      merged.push({ pinyin: f.transcriptions.pinyin, meanings: f.meanings })
    }
    // Names (capitalised pinyin: 美 Měi "the Americas", 大学 Dà xué "the Great Learning")
    // go when the word has an ordinary reading too.
    const isName = (p: string) => p !== p.toLowerCase()
    const ordinary = merged.filter((f) => !isName(f.pinyin))
    const candidates = ordinary.length ? ordinary : merged
    const single = [...e.simplified].length === 1
    const main = MAIN_READING[e.simplified]
    const score = (pinyin: string) =>
      pinyin === main ? Infinity : single ? (use.get(`${e.simplified}|${syllableKey(pinyin)}`)?.count ?? 0) : 0
    // Most used reading first; the source order breaks ties (it's usually sensible).
    const ranked = candidates.map((f, i) => ({ f, i, s: score(f.pinyin) })).sort((a, b) => b.s - a.s || a.i - b.i)
    const forms: WordForm[] = ranked.slice(0, MAX_FORMS).map(({ f }, i) => {
      const meanings = (i === 0 && MAIN_MEANINGS[e.simplified]) || f.meanings.slice(0, i === 0 ? MAX_MEANINGS : MAX_OTHER_MEANINGS)
      const form: WordForm = { pinyin: f.pinyin, meanings }
      if (i > 0 && single) {
        const ex = use.get(`${e.simplified}|${syllableKey(f.pinyin)}`)?.example
        if (ex) form.example = { text: ex.text, pinyin: ex.pinyin }
      }
      return form
    })
    words.push({ id: e.simplified, text: e.simplified, lang: 'zh', forms, level, freq: e.frequency ?? 1e6 })
  }
  return words.sort((a, b) => (a.level ?? 99) - (b.level ?? 99) || a.freq - b.freq)
}

/** The meanings with the word's own characters blanked out, for prompts where you write them. */
export function hideChars(meaning: string, text: string): string {
  const chars = new Set(hanziOf(text))
  return [...meaning].map((c) => (chars.has(c) ? '～' : c)).join('')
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
