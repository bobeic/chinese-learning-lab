import { describe, expect, it } from 'vitest'
import { hanziOf, hskLevel, toWords, type SourceEntry } from '../src/lib/data'
import { plainPinyin, syllables, toneOf } from '../src/lib/pinyin'

const entry = (simplified: string, level: string[], frequency: number, forms: [string, string[]][]): SourceEntry => ({
  simplified,
  level,
  frequency,
  forms: forms.map(([pinyin, meanings]) => ({ transcriptions: { pinyin }, meanings })),
})

describe('hskLevel', () => {
  it('uses the HSK 3.0 (2025, "newest") level and ignores old lists', () => {
    expect(hskLevel(['newest-2', 'new-1', 'old-1'])).toBe(2)
    expect(hskLevel(['old-3'])).toBeNull()
  })
})

describe('toWords', () => {
  const source = [
    entry('学校', ['newest-1'], 500, [['xué xiào', ['school']]]),
    entry('啊', ['newest-2'], 47, [['ā', ['ah', 'oh', 'wow', 'extra']], ['á', ['eh?']], ['ǎ', ['huh']], ['à', ['ok']]]),
    entry('我', ['newest-1'], 1, [['wǒ', ['I; me']]]),
    entry('电脑', ['newest-5'], 900, [['diàn nǎo', ['computer']]]),
    entry('古', ['old-6'], 900, [['gǔ', ['ancient']]]),
  ]

  it('keeps levels up to maxLevel, sorted by level then frequency', () => {
    expect(toWords(source, { maxLevel: 4 }).map((w) => w.id)).toEqual(['我', '学校', '啊'])
  })

  it('caps forms and meanings', () => {
    const a = toWords(source, { maxLevel: 4 }).find((w) => w.id === '啊')!
    expect(a.forms).toHaveLength(3)
    expect(a.forms[0].meanings).toEqual(['ah', 'oh', 'wow'])
  })

  it('can include words that are on no current list (for the dictionary)', () => {
    expect(toWords(source, { maxLevel: 7, includeUnlevelled: true }).map((w) => w.id)).toContain('古')
  })
})

describe('hanziOf', () => {
  it('keeps only Chinese characters', () => {
    expect(hanziOf('卡拉OK…好')).toEqual(['卡', '拉', '好'])
  })
})

describe('pinyin', () => {
  it('reads tones from tone marks', () => {
    expect(['mā', 'má', 'mǎ', 'mà', 'ma', 'lǜ'].map(toneOf)).toEqual([1, 2, 3, 4, 5, 4])
  })
  it('splits syllables keeping spaces', () => {
    expect(syllables('xué xiào')).toEqual([
      { text: 'xué', tone: 2 },
      { text: ' ', tone: 0 },
      { text: 'xiào', tone: 4 },
    ])
  })
  it('makes a plain search key', () => {
    expect(plainPinyin('Xué xiào')).toBe('xuexiao')
    expect(plainPinyin('lǜ')).toBe('lv')
  })
})
