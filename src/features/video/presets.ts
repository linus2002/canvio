import type { LoopEffect, VideoEffect, VideoJoin, VideoOverlay, VideoSide } from '@/types'
import { EFFECTS } from '@/features/animation/engine'
import { SUBTITLE } from './make'

export interface TextPreset { name: string; group: 'Titles' | 'Lower thirds' | 'Animated text'; o: Partial<VideoOverlay> & { text: string } }

const P = 'Poppins'
export const TEXTS: TextPreset[] = [
  { name: 'Title', group: 'Titles', o: { role: 'title', text: 'Your title', fontFamily: P, fontWeight: 700, fontSize: 96, color: '#ffffff', effect: 'rise' } },
  { name: 'Subtitle line', group: 'Titles', o: { role: 'title', text: 'A line that says more', fontFamily: P, fontWeight: 400, fontSize: 48, color: '#ffffff', y: 0.62, effect: 'fade' } },
  { name: 'Shout', group: 'Titles', o: { role: 'title', text: 'Look at this', fontFamily: 'Bebas Neue', fontWeight: 400, fontSize: 170, color: '#ffd84d', effect: 'pop' } },
  { name: 'Classic', group: 'Titles', o: { role: 'title', text: 'A quiet story', fontFamily: 'Playfair Display', fontWeight: 600, italic: true, fontSize: 104, color: '#ffffff', effect: 'fade' } },
  { name: 'Caption', group: 'Titles', o: { text: 'Add a caption', fontFamily: P, fontWeight: 600, fontSize: 48, color: '#ffffff', background: '#1b1226', y: 0.8, effect: 'fade' } },
  { name: 'Name and role', group: 'Lower thirds', o: { role: 'lower-third', text: 'Full name\nWhat they do', fontFamily: P, fontWeight: 600, fontSize: 60, align: 'left', color: '#ffffff', background: '#7100d6', x: 0.32, y: 0.8, width: 0.5, effect: 'slide', exit: 'slide' } },
  { name: 'Light card', group: 'Lower thirds', o: { role: 'lower-third', text: 'Full name\nWhat they do', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 58, align: 'left', color: '#1b1226', background: '#ffffff', x: 0.32, y: 0.8, width: 0.5, effect: 'rise', exit: 'fade' } },
  { name: 'Place', group: 'Lower thirds', o: { role: 'lower-third', text: 'Where we are\nCity, country', fontFamily: 'Oswald', fontWeight: 600, fontSize: 72, align: 'left', color: '#ffd84d', x: 0.32, y: 0.82, width: 0.5, effect: 'fade', exit: 'fade' } },
  { name: 'Typewriter', group: 'Animated text', o: { text: 'Typed as you watch', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 76, align: 'left', color: '#ffffff', effect: 'typewriter' } },
  { name: 'Bounce', group: 'Animated text', o: { text: 'Here it comes', fontFamily: P, fontWeight: 800, fontSize: 100, color: '#ff8a3d', effect: 'bounce', exit: 'zoom' } },
  { name: 'Pulse', group: 'Animated text', o: { text: 'Do not miss it', fontFamily: P, fontWeight: 700, fontSize: 84, color: '#1b1226', background: '#ffd84d', effect: 'pop', loop: 'pulse' } },
  { name: 'Float', group: 'Animated text', o: { text: 'Take it easy', fontFamily: 'Pacifico', fontWeight: 400, fontSize: 104, color: '#cdbbff', effect: 'fade', loop: 'float' } },
]
export { SUBTITLE }

/** The ways one clip can turn into the next, in the words video editors use. */
export const JOINS: { value: VideoJoin; label: string }[] = [
  { value: 'none', label: 'None' }, { value: 'dip', label: 'Fade' }, { value: 'fade', label: 'Dissolve' }, { value: 'slide', label: 'Slide' }, { value: 'zoom', label: 'Zoom' }, { value: 'wipe', label: 'Wipe' }, { value: 'push', label: 'Push' }, { value: 'blur', label: 'Blur' },
]
/** The ones that come from a side. */
export const SIDED = new Set<VideoJoin>(['slide', 'push', 'wipe'])
export const SIDES: { value: VideoSide; label: string }[] = [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]
export const usualSide = (k: VideoJoin): VideoSide => (k === 'wipe' ? 'left' : 'right')
export const ENTRANCES: { value: VideoEffect; label: string }[] = [...EFFECTS, { value: 'typewriter', label: 'Typewriter' }]
export type LoopChoice = LoopEffect | 'none'
