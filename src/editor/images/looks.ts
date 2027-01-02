import type { ImageAdjustments } from '@/types'
import { NEUTRAL } from './AdjustFilter'

/* The filter library. A filter is a set of adjustments that is added to what the person has set by hand, so both can
   be changed afterwards and its strength is a plain multiplication. */

export type LookGroup = 'Natural' | 'Warm' | 'Cool' | 'Portrait' | 'Black and white' | 'Film' | 'Vintage' | 'Retro' | 'Cinematic' | 'Dramatic' | 'Minimal' | 'Artistic' | 'Professional' | 'Social media'
export const LOOK_GROUPS: LookGroup[] = ['Natural', 'Warm', 'Cool', 'Portrait', 'Black and white', 'Film', 'Vintage', 'Retro', 'Cinematic', 'Dramatic', 'Minimal', 'Artistic', 'Professional', 'Social media']
export interface Look { id: string; name: string; group: LookGroup; adjust: Partial<ImageAdjustments> }

const L = (id: string, name: string, group: LookGroup, adjust: Partial<ImageAdjustments>): Look => ({ id, name, group, adjust })

/** The ids and values of the first eleven are in saved projects. Never change those; add new ones instead. */
export const LOOKS: Look[] = [
  L('bright', 'Daylight', 'Natural', { exposure: 0.2, saturation: 0.15, shadows: 0.2, temperature: 0.08 }),
  L('warm', 'Amber', 'Warm', { temperature: 0.4, saturation: 0.1, contrast: 0.05, highlights: -0.15 }),
  L('cool', 'Harbor', 'Cool', { temperature: -0.35, contrast: 0.1, saturation: -0.05 }),
  L('vivid', 'Market', 'Social media', { saturation: 0.5, contrast: 0.18 }),
  L('faded', 'Linen', 'Minimal', { contrast: -0.3, saturation: -0.3, shadows: 0.35, temperature: 0.1 }),
  L('dusk', 'Dusk', 'Cinematic', { tint: 0.4, temperature: -0.1, exposure: -0.12, contrast: 0.1 }),
  L('fern', 'Fern', 'Natural', { tint: -0.35, saturation: -0.1, contrast: 0.08 }),
  L('mono', 'Mono', 'Black and white', { grayscale: 1, contrast: 0.1 }),
  L('noir', 'Ink', 'Black and white', { grayscale: 1, contrast: 0.55, shadows: -0.2 }),
  L('sepia', 'Archive', 'Vintage', { sepia: 0.75, contrast: -0.08 }),
  L('soft', 'Haze', 'Portrait', { exposure: 0.12, contrast: -0.2, blur: 0.02, highlights: 0.2 }),

  L('meadow', 'Meadow', 'Natural', { vibrance: 0.45, shadows: 0.15, clarity: 0.12 }),
  L('clear', 'Clear air', 'Natural', { clarity: 0.3, vibrance: 0.2, highlights: -0.2, shadows: 0.15 }),
  L('woodland', 'Woodland', 'Natural', { temperature: 0.1, tint: -0.15, vibrance: 0.3, contrast: 0.1 }),
  L('honey', 'Honey', 'Warm', { temperature: 0.3, gamma: 0.12, vibrance: 0.25, glow: 0.15 }),
  L('terracotta', 'Terracotta', 'Warm', { temperature: 0.35, tint: 0.12, saturation: -0.1, contrast: 0.12, fade: 0.15 }),
  L('sunset', 'Late sun', 'Warm', { temperature: 0.25, gradient: 0.5, gradientFrom: '#ff8a3d', gradientTo: '#ffd27a', gradientMode: 'soft', contrast: 0.05 }),
  L('frost', 'Frost', 'Cool', { temperature: -0.4, exposure: 0.12, saturation: -0.2, highlights: 0.15 }),
  L('tide', 'Tide', 'Cool', { temperature: -0.25, tint: -0.15, vibrance: 0.3, contrast: 0.12 }),
  L('slate', 'Slate', 'Cool', { temperature: -0.2, saturation: -0.45, contrast: 0.2, clarity: 0.15 }),
  L('complexion', 'Complexion', 'Portrait', { temperature: 0.08, vibrance: 0.12, clarity: -0.25, shadows: 0.15, gamma: 0.1 }),
  L('window', 'Window light', 'Portrait', { exposure: 0.12, clarity: -0.2, glow: 0.25, contrast: 0.06, saturation: -0.08 }),
  L('studio', 'Studio', 'Portrait', { contrast: 0.15, clarity: 0.1, vignette: 0.3, temperature: 0.05 }),
  L('silver', 'Silver', 'Black and white', { grayscale: 1, clarity: 0.3, contrast: 0.2, grain: 0.15 }),
  L('chalk', 'Chalk', 'Black and white', { grayscale: 1, exposure: 0.2, contrast: -0.1, fade: 0.35 }),
  L('charcoal', 'Charcoal', 'Black and white', { grayscale: 1, contrast: 0.3, gamma: -0.25, vignette: 0.4, grain: 0.3 }),
  L('negative', 'Roll 35', 'Film', { contrast: 0.12, fade: 0.25, temperature: 0.1, tint: -0.08, grain: 0.3 }),
  L('slide', 'Slide', 'Film', { saturation: 0.25, contrast: 0.25, shadows: -0.1, grain: 0.15 }),
  L('pushed', 'Night roll', 'Film', { exposure: 0.15, contrast: 0.3, grain: 0.6, temperature: 0.12, tint: -0.12 }),
  L('expired', 'Expired', 'Film', { fade: 0.4, tint: 0.2, temperature: 0.15, saturation: -0.2, grain: 0.4, texture: 0.5, textureId: 'leak' }),
  L('attic', 'Attic', 'Vintage', { sepia: 0.45, fade: 0.3, texture: 0.5, textureId: 'dust', vignette: 0.3 }),
  L('postcard', 'Postcard', 'Vintage', { temperature: 0.2, saturation: -0.25, fade: 0.35, texture: 0.35, textureId: 'paper' }),
  L('album', 'Album', 'Vintage', { sepia: 0.3, temperature: 0.1, contrast: -0.1, vignette: -0.35, grain: 0.2 }),
  L('reel', 'Old reel', 'Vintage', { grayscale: 1, sepia: 0.3, texture: 0.7, textureId: 'scratches', vignette: 0.45, grain: 0.35 }),
  L('disco', 'Disco', 'Retro', { saturation: 0.3, tint: 0.25, glow: 0.35, fade: 0.2 }),
  L('cassette', 'Cassette', 'Retro', { temperature: 0.2, tint: 0.15, saturation: 0.15, fade: 0.3, texture: 0.6, textureId: 'leak' }),
  L('arcade', 'Arcade', 'Retro', { gradient: 0.55, gradientFrom: '#00b7ff', gradientTo: '#ff2fa0', gradientMode: 'soft', contrast: 0.2, saturation: 0.2 }),
  L('diner', 'Diner', 'Retro', { temperature: -0.1, tint: -0.2, saturation: 0.2, fade: 0.25, contrast: 0.1 }),
  L('blockbuster', 'Teal and orange', 'Cinematic', { gradient: 0.35, gradientFrom: '#ff9448', gradientTo: '#007f8c', gradientMode: 'soft', contrast: 0.2, saturation: 0.05, vignette: 0.25 }),
  L('midnight', 'Midnight', 'Cinematic', { temperature: -0.35, exposure: -0.3, contrast: 0.2, saturation: -0.2, vignette: 0.4 }),
  L('desert', 'Desert road', 'Cinematic', { temperature: 0.35, contrast: 0.18, saturation: -0.15, highlights: -0.2, vignette: 0.25 }),
  L('neon', 'Neon street', 'Cinematic', { temperature: -0.2, tint: 0.3, contrast: 0.25, glow: 0.45, saturation: 0.2 }),
  L('storm', 'Storm', 'Dramatic', { clarity: 0.7, contrast: 0.25, saturation: -0.3, vignette: 0.45 }),
  L('ember', 'Ember', 'Dramatic', { temperature: 0.3, contrast: 0.4, gamma: -0.2, clarity: 0.3, vignette: 0.35 }),
  L('stage', 'Stage', 'Dramatic', { contrast: 0.5, highlights: 0.15, shadows: -0.3, vignette: 0.6 }),
  L('milk', 'Milk', 'Minimal', { exposure: 0.22, contrast: -0.2, saturation: -0.3, fade: 0.2 }),
  L('mist', 'Mist', 'Minimal', { fade: 0.45, saturation: -0.35, temperature: -0.08 }),
  L('sand', 'Sand', 'Minimal', { saturation: -0.35, temperature: 0.15, exposure: 0.12, contrast: -0.1 }),
  L('duo-plum', 'Plum duotone', 'Artistic', { duotone: 1, duoDark: '#2a0a5e', duoLight: '#ffb3c7', contrast: 0.15 }),
  L('duo-sea', 'Sea duotone', 'Artistic', { duotone: 1, duoDark: '#00304d', duoLight: '#b8ffe1', contrast: 0.15 }),
  L('duo-sun', 'Sun duotone', 'Artistic', { duotone: 1, duoDark: '#7a1030', duoLight: '#ffe27a', contrast: 0.15 }),
  L('painted', 'On canvas', 'Artistic', { texture: 0.75, textureId: 'canvas', saturation: 0.25, clarity: -0.3 }),
  L('newsprint', 'Newsprint', 'Artistic', { grayscale: 1, contrast: 0.5, texture: 0.9, textureId: 'halftone' }),
  L('catalogue', 'Catalogue', 'Professional', { exposure: 0.1, contrast: 0.1, clarity: 0.15, vibrance: 0.15, highlights: -0.1 }),
  L('headshot', 'Headshot', 'Professional', { clarity: -0.1, shadows: 0.15, contrast: 0.08, temperature: 0.04, vibrance: 0.08 }),
  L('property', 'Property', 'Professional', { shadows: 0.45, highlights: -0.35, clarity: 0.25, vibrance: 0.2 }),
  L('plate', 'On the plate', 'Professional', { temperature: 0.12, vibrance: 0.35, clarity: 0.2, exposure: 0.08 }),
  L('pop', 'Pop', 'Social media', { vibrance: 0.5, contrast: 0.15, exposure: 0.08, clarity: 0.15 }),
  L('golden', 'Golden hour', 'Social media', { temperature: 0.3, glow: 0.3, vibrance: 0.2, fade: 0.1 }),
  L('pastel', 'Pastel', 'Social media', { exposure: 0.15, contrast: -0.15, saturation: -0.1, tint: 0.12, fade: 0.25 }),
  L('creator', 'Creator', 'Social media', { shadows: 0.25, vibrance: 0.25, tint: 0.06, clarity: 0.1, vignette: 0.15 }),
]
export const lookOf = (id: string | undefined): Look | undefined => LOOKS.find((l) => l.id === id)

type Numbers = { [K in keyof ImageAdjustments as ImageAdjustments[K] extends number ? K : never]: number }
export const AMOUNTS = Object.keys(NEUTRAL) as (keyof Numbers)[]
/** Which choices belong to which effect: a filter's colour counts only while the person has not set that effect. */
const CHOICES: [keyof Numbers, (keyof ImageAdjustments)[]][] = [['duotone', ['duoDark', 'duoLight']], ['overlay', ['overlayColor', 'overlayMode']], ['gradient', ['gradientFrom', 'gradientTo', 'gradientMode']], ['texture', ['textureId']], ['outline', ['outlineColor']]]
const LOW = new Set(['grayscale', 'sepia', 'blur', 'sharpness', 'glow', 'gaussian', 'motion', 'duotone', 'overlay', 'gradient', 'texture', 'grain', 'noise', 'outline'])
const tidy = (v: number) => Math.round(v * 1e4) / 1e4

/** What the photo is drawn with: the person's own settings with the filter added, inside what each setting allows. */
export function combined(own: ImageAdjustments, look: string | undefined, amount: number): ImageAdjustments {
  const l = lookOf(look), out = { ...NEUTRAL, ...own }
  if (l) {
    for (const k of AMOUNTS) out[k] = tidy(Math.min(1, Math.max(LOW.has(k) ? 0 : -1, (own[k] ?? 0) + (l.adjust[k] ?? 0) * amount)))
    for (const [k, choices] of CHOICES) if (!own[k] && l.adjust[k]) for (const c of choices) Object.assign(out, { [c]: l.adjust[c] })
  }
  return out
}

export interface PhotoState { adjust: ImageAdjustments; look: string; amount: number }
/** The settings and the filter apart. Projects from before filters had a strength hold both in one. */
export function photoState(o: { adjust?: Partial<ImageAdjustments>; filterPreset?: string; filterAmount?: number }): PhotoState {
  const adjust: ImageAdjustments = { ...NEUTRAL, ...o.adjust }, l = lookOf(o.filterPreset)
  if (!l) return { adjust, look: 'none', amount: 1 }
  if (o.filterAmount !== undefined) return { adjust, look: l.id, amount: o.filterAmount }
  // An older project can have this filter's name without its values, when everything was set by hand afterwards.
  if (!AMOUNTS.some((k) => adjust[k])) return { adjust, look: 'none', amount: 1 }
  for (const k of AMOUNTS) adjust[k] = tidy(adjust[k] - (l.adjust[k] ?? 0))
  return { adjust, look: l.id, amount: 1 }
}
