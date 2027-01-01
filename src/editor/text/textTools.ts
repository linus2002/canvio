import { Shadow, type Textbox } from 'fabric'
import type { CObject } from '@/editor/canvas/fabric'
import { parseColor, readableOn, withAlpha } from '@/utils/color'

type TextObject = Textbox & CObject

/* Lists are real characters in the text, so they survive every export format. */
const MARK = /^(?:•|\d+\.)\s+/

export function applyList(text: string, list: 'bullet' | 'number' | undefined): string {
  let count = 0
  return text.split('\n').map((line) => {
    const bare = line.replace(MARK, '')
    if (!list) return bare
    if (!bare.trim()) return line.replace(MARK, '')
    return list === 'bullet' ? `•  ${bare}` : `${++count}.  ${bare}`
  }).join('\n')
}

export const nextListMark = (text: string, caret: number, list: 'bullet' | 'number'): string =>
  list === 'bullet' ? '•  ' : `${text.slice(0, caret).split('\n').slice(0, -1).filter((l) => MARK.test(l)).length + 1}.  `

export function applyCase(text: string, mode: 'upper' | 'lower' | 'title'): string {
  if (mode === 'upper') return text.toLocaleUpperCase()
  if (mode === 'lower') return text.toLocaleLowerCase()
  return text.toLocaleLowerCase().replace(/(^|[\s"'(\-–—])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase())
}

/** Cycles none, upper, title, lower. The original text is kept so "none" restores it. */
export function setTextCase(o: TextObject, mode: 'upper' | 'lower' | 'title' | null): void {
  const source = o.textCase && o.plainText !== undefined && applyCase(o.plainText, o.textCase) === o.text ? o.plainText : o.text
  if (!mode) o.set({ text: source, textCase: undefined, plainText: undefined } as Partial<TextObject>)
  else o.set({ text: applyCase(source, mode), textCase: mode, plainText: source } as Partial<TextObject>)
}

export const TEXT_EFFECTS = [
  { id: 'none', name: 'None' },
  { id: 'shadow', name: 'Shadow' },
  { id: 'lift', name: 'Lift' },
  { id: 'outline', name: 'Outline' },
  { id: 'hollow', name: 'Hollow' },
  { id: 'neon', name: 'Neon' },
  { id: 'block', name: 'Offset' },
  { id: 'highlight', name: 'Highlight' },
] as const

const solidFill = (o: TextObject): string => {
  // "Hollow" hides the fill, so the visible colour is on the stroke.
  if (o.textEffect === 'hollow' && typeof o.stroke === 'string') return o.stroke
  return typeof o.fill === 'string' && (parseColor(o.fill)?.a ?? 1) > 0 ? o.fill : '#16211d'
}

export function applyTextEffect(o: TextObject, effect: string): void {
  const color = solidFill(o)
  const size = o.fontSize
  o.set({
    shadow: null, stroke: null, strokeWidth: 0, paintFirst: 'fill', strokeLineJoin: 'round', textBackgroundColor: '',
    fill: typeof o.fill === 'string' ? color : o.fill, textEffect: effect === 'none' ? undefined : effect,
  } as Partial<TextObject>)
  switch (effect) {
    case 'shadow': o.set({ shadow: new Shadow({ color: 'rgba(22,33,29,0.35)', blur: size * 0.08, offsetX: size * 0.05, offsetY: size * 0.05 }) }); break
    case 'lift': o.set({ shadow: new Shadow({ color: 'rgba(22,33,29,0.4)', blur: size * 0.45, offsetX: 0, offsetY: size * 0.12 }) }); break
    case 'outline': o.set({ stroke: readableOn(color) === '#ffffff' ? '#ffffff' : '#16211d', strokeWidth: Math.max(1, size * 0.09), paintFirst: 'stroke' }); break
    case 'hollow': o.set({ stroke: color, strokeWidth: Math.max(1, size * 0.03), fill: withAlpha(color, 0) }); break
    case 'neon': o.set({ shadow: new Shadow({ color, blur: size * 0.5, offsetX: 0, offsetY: 0 }), fill: '#ffffff' }); break
    case 'block': o.set({ shadow: new Shadow({ color: withAlpha(color, 0.35), blur: 0, offsetX: size * 0.07, offsetY: size * 0.07 }) }); break
    case 'highlight': o.set({ textBackgroundColor: '#ffd84d' }); break
  }
}
