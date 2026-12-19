import HanziWriter from 'hanzi-writer'

const CDN = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/'

/**
 * Stroke data for HSK 1-4 characters ships with the app (public/strokes, cached
 * for offline use). Anything else (words you add yourself) comes from the CDN.
 */
export async function loadCharData(char: string) {
  const local = await fetch(`${import.meta.env.BASE_URL}strokes/${char}.json`).catch(() => null)
  if (local?.ok) return local.json()
  const remote = await fetch(`${CDN}${encodeURIComponent(char)}.json`)
  if (!remote.ok) throw new Error(`No stroke data for ${char}`)
  return remote.json()
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export function makeWriter(el: HTMLElement, char: string, size: number, extra: Record<string, unknown> = {}) {
  return HanziWriter.create(el, char, {
    width: size,
    height: size,
    padding: Math.round(size * 0.05),
    strokeColor: css('--ink') || '#222',
    outlineColor: css('--outline') || '#ddd',
    drawingColor: css('--draw') || '#333',
    highlightColor: css('--accent') || '#3a7',
    drawingWidth: Math.max(4, Math.round(size / 18)),
    charDataLoader: (c: string, onLoad: (d: any) => void, onError: (e?: unknown) => void) => {
      loadCharData(c).then(onLoad, onError)
    },
    ...extra,
  })
}

/** Tianzige (田字格) practice grid behind the writing box. */
export function gridSvg(size: number): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.classList.add('grid')
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    const l = document.createElementNS(ns, 'line')
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, String(v)))
    svg.append(l)
  }
  line(0, 0, size, size)
  line(size, 0, 0, size)
  line(size / 2, 0, size / 2, size)
  line(0, size / 2, size, size / 2)
  return svg
}
