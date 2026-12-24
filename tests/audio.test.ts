import { beforeEach, describe, expect, it, vi } from 'vitest'
import { autoSpeak, isMuted, setMuted } from '../src/lib/audio'

describe('mute', () => {
  const spoken: string[] = []
  beforeEach(() => {
    spoken.length = 0
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    })
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: (u: { text: string }) => spoken.push(u.text), cancel: vi.fn() })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      },
    )
    vi.stubGlobal('Audio', class { loop = false; paused = true; setAttribute() {} play() { return Promise.resolve() } })
    vi.stubGlobal('document', { addEventListener() {} })
  })

  it('is on by default and remembers being switched off', () => {
    expect(isMuted()).toBe(false)
    setMuted(true)
    expect(isMuted()).toBe(true)
    expect(speechSynthesis.cancel).toHaveBeenCalled()
    setMuted(false)
    expect(isMuted()).toBe(false)
  })

  it('skips audio that plays by itself while muted', () => {
    setMuted(true)
    autoSpeak('你好', 'zh-CN')
    expect(spoken).toEqual([])
    setMuted(false)
    autoSpeak('你好', 'zh-CN')
    expect(spoken).toEqual(['你好'])
  })
})
