import { plain } from '@shared/words.mjs'
import { COLORS } from './color'
import type { ColorName, Filters, FoundType, Look } from './types'

/*
 * Reads a phrase the way somebody means it. "Blue abstract background" is a background about "abstract" in
 * blue, not a thing whose name holds those three words. Nothing is hidden: the panel says how it was read
 * and offers the exact words instead.
 */
export interface Reading { q: string; type?: FoundType; filters: Filters; /** The parts that were taken out, for telling the person. */ taken: string[] }

const TYPES: [RegExp, FoundType, string][] = [
  [/^(background|backdrop|wallpaper)s?$/, 'background', 'backgrounds'], [/^(illustration|drawing|clipart)s?$/, 'illustration', 'illustrations'], [/^(graphic|vector|element)s?$/, 'graphic', 'graphics'], [/^(icon|pictogram|symbol)s?$/, 'icon', 'icons'],
  [/^(sticker|emoji|decoration)s?$/, 'sticker', 'stickers'], [/^(photo|photograph|picture)s?$|^photography$/, 'photo', 'photos'], [/^(video|clip|film)s?$|^footage$/, 'video', 'videos'], [/^(music|audio)$|^(sound|song)s?$/, 'audio', 'audio'],
  [/^(shape)s?$/, 'shape', 'shapes'], [/^mockups?$/, 'mockup', 'mockups'], [/^diagrams?$/, 'diagram', 'diagrams'],
]
const LOOKS: Record<string, Look> = { '3d': '3d', gradient: 'gradient', gradients: 'gradient', minimalist: 'minimal', minimal: 'minimal', cartoon: 'cartoon', outline: 'outline', outlined: 'outline', flat: 'flat', retro: 'retro', vintage: 'retro', 'hand-drawn': 'hand', handdrawn: 'hand', sketchy: 'hand' }
/** Kinds that come in styles. For the others the word stays part of the search. */
const STYLED: FoundType[] = ['graphic', 'illustration', 'sticker']
const COLOR = new Map<string, ColorName>([...COLORS.map((c) => [c.id, c.id] as [string, ColorName]), ['grey', 'gray'], ['violet', 'purple']])
/** Praise, which nothing is ever labelled with. */
const SOFT = new Set(['modern', 'professional', 'beautiful', 'nice', 'cool', 'best', 'free', 'amazing', 'pretty', 'simple', 'elegant', 'aesthetic', 'hd', 'creative'])
const FILLER = new Set(['a', 'an', 'the', 'of', 'for', 'with', 'some'])

export function understand(text: string): Reading {
  const words = plain(text).replace(/\bhand drawn\b/g, 'hand-drawn').split(' ').filter(Boolean), out: Reading = { q: words.join(' '), filters: {}, taken: [] }
  // One word means itself, unless it names a kind of thing.
  let left = [...words]
  const last = left.at(-1) ?? '', kind = TYPES.find(([re]) => re.test(last))
  if (kind && (left.length > 1 || !['symbol', 'element', 'picture', 'song', 'film', 'drawing'].includes(last.replace(/s$/, '')))) { out.type = kind[1]; out.taken.push(kind[2]); left.pop() }
  if (out.type === 'video') left = left.filter((w) => w !== 'background')
  if (words.length > 1) {
    // "Black and white" is a style of its own and "orange juice" is a drink.
    const pair = left.includes('black') && left.includes('white')
    const at = left.findIndex((w) => COLOR.has(w) && !(pair && (w === 'black' || w === 'white')) && (w !== 'orange' || out.type) && (w !== 'rose'))
    if (at >= 0 && out.type !== 'audio') { out.filters.color = COLOR.get(left[at]); out.taken.unshift(left[at]); left.splice(at, 1) }
    if (out.type && STYLED.includes(out.type)) { const i = left.findLastIndex((w) => LOOKS[w]); if (i >= 0) { out.filters.look = LOOKS[left[i]]; out.taken.unshift(left[i]); left.splice(i, 1) } }
    const plainer = left.filter((w) => !SOFT.has(w) && !FILLER.has(w))
    if (plainer.length || out.type) left = plainer
  }
  out.q = left.join(' ')
  // Everything was taken out, such as in "blue": the word itself is then what is looked for.
  if (!out.q && !out.type) return { q: words.join(' '), filters: {}, taken: [] }
  return out
}
