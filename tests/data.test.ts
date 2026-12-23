import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cleanMeanings, hanziOf, hideChars, hskLevel, toWords, type SourceEntry } from '../src/lib/data'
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

describe('readings', () => {
  it('drops dictionary noise that can give the character away', () => {
    expect(cleanMeanings(['old variant of 和', 'surname He', 'see 夫', '(joining two nouns) and; with (Taiwan pr. [hàn])', '(archaic) shield'])).toEqual([
      '(joining two nouns) and; with',
    ])
  })

  it('merges same-pinyin forms, puts the most used reading first and adds an example word', () => {
    const source = [
      // 和: the source lists "old variant of 和" first (a different traditional form).
      entry('和', ['newest-1'], 19, [['hé', ['old variant of 和']], ['Hé', ['surname He']], ['hé', ['and; together with']], ['hè', ['to join in the singing']]]),
      // 行: the dictionary lists háng first, but xíng is used in more words.
      entry('行', ['newest-3'], 272, [['háng', ['row']], ['xíng', ['to walk']]]),
      entry('银行', ['newest-1'], 769, [['yín háng', ['bank']]]),
      entry('不行', ['newest-2'], 900, [['bù xíng', ['no good']]]),
      entry('行李', ['newest-3'], 2000, [['xíng li', ['luggage']]]),
      entry('附和', ['newest-6'], 15000, [['fù hè', ['to echo']]]),
      entry('和平', ['newest-3'], 3000, [['hé píng', ['peace']]]),
      entry('暖和', ['newest-3'], 4000, [['nuǎn huo', ['warm']]]),
      // 会: kuài only shows up in 会计.
      entry('会', ['newest-1'], 23, [['huì', ['can']], ['kuài', ['accounting']]]),
      entry('会计', ['newest-5'], 5000, [['kuài jì', ['accountant']]]),
      entry('开会', ['newest-2'], 3000, [['kāi huì', ['have a meeting']]]),
      // 都: grammar words are rarely inside other words, so the hand-checked list decides.
      entry('都', ['newest-1'], 25, [['Dū', ['surname Du']], ['dōu', ['all']], ['dū', ['capital city']]]),
      entry('首都', ['newest-2'], 3000, [['shǒu dū', ['capital']]]),
    ]
    const words = new Map(toWords(source, { maxLevel: 6 }).map((w) => [w.id, w]))
    expect(words.get('和')!.forms).toEqual([
      { pinyin: 'hé', meanings: ['and; together with'] },
      { pinyin: 'hè', meanings: ['to join in the singing'], example: { text: '附和', pinyin: 'fù hè' } },
    ])
    expect(words.get('行')!.forms.map((f) => f.pinyin)).toEqual(['xíng', 'háng'])
    expect(words.get('行')!.forms[1].example).toEqual({ text: '银行', pinyin: 'yín háng' })
    expect(words.get('会')!.forms[1]).toEqual({ pinyin: 'kuài', meanings: ['accounting'], example: { text: '会计', pinyin: 'kuài jì' } })
    expect(words.get('都')!.forms.map((f) => f.pinyin)).toEqual(['dōu', 'dū'])
  })

  it('blanks out the word itself in writing prompts', () => {
    expect(hideChars('(puts the object before the verb: 把 + noun + verb)', '把')).toBe('(puts the object before the verb: ～ + noun + verb)')
    expect(hideChars('you (informal, as opposed to courteous 您)', '你')).toBe('you (informal, as opposed to courteous 您)')
  })

  it('the shipped HSK list has no prompt that shows its own character', () => {
    const hsk: { text: string; forms: { meanings: string[] }[] }[] = JSON.parse(readFileSync('public/data/hsk.json', 'utf8'))
    const leaks = hsk.filter((w) => w.forms[0].meanings.slice(0, 2).some((m) => hanziOf(w.text).some((c) => m.includes(c))))
    // Those that do mention themselves are blanked by hideChars on the card.
    for (const w of leaks) expect(hideChars(w.forms[0].meanings.slice(0, 2).join('; '), w.text)).not.toMatch(new RegExp(`[${w.text}]`))
    expect(hsk.find((w) => w.text === '和')!.forms[0].meanings[0]).toContain('and')
    // No card leads with a surname, a "variant of" line or slang.
    const bad = hsk.filter((w) => /surname|variant of|\(slang\)|radical/i.test(w.forms[0].meanings[0]))
    expect(bad.map((w) => w.text)).toEqual([])
    expect(hsk.find((w) => w.text === '也')!.forms[0].meanings[0]).toBe('also; too')
    expect(hsk.find((w) => w.text === '都')!.forms[0]).toMatchObject({ pinyin: 'dōu' })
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
