import type { Word } from '../src/lib/types'

export const word = (id: string, level: number | null = 1, extra: Partial<Word> = {}): Word => ({
  id,
  hanzi: id,
  forms: [{ pinyin: 'x', meanings: ['m'] }],
  level,
  freq: 1,
  ...extra,
})
