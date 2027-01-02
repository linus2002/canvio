import { emptyVideo } from '@/stores/library'
import type { TransitionKind, VideoClip, VideoDoc, VideoOverlay } from '@/types'
import { uid } from '@/utils'
import { colorClip } from './make'
import { normalize } from './rows'
import { placeClips } from './timeline'

/* Ready-made videos with places for your own footage. Every time in them follows from the length of the scenes. */

const INK = '#1b1226', DEEP = '#4b00a8', PURPLE = '#7100d6', PINK = '#ff4fcb', LEMON = '#ffd84d', TANGERINE = '#ff8a3d', LILAC = '#cdbbff', SKY = '#a9d8ff', ROSE = '#ffb9c6', WHITE = '#ffffff', MINT = '#b5ead0', SAND = '#f4e9da', NIGHT = '#2c2140'

export interface Outline {
  id: string
  name: string
  group: string
  size: string
  /** The moment shown on the card. */
  at: number
  doc: () => VideoDoc
}

type Look = Omit<Partial<VideoOverlay>, 'start' | 'end'> & { /** Seconds after the scene begins, and before it ends. */ late?: number; early?: number }
type Bit = (start: number, end: number) => VideoOverlay
const timed = (o: VideoOverlay, late = 0, early = 0): Bit => (start, end) => ({ ...o, start: start + late, end: Math.max(start + late + 0.5, end - early) })
const base = { x: 0.5, y: 0.5, opacity: 1, start: 0, end: 0 } as const
const text = (t: string, { late, early, ...o }: Look): Bit => timed({ ...base, id: uid(), kind: 'text', text: t, width: 0.84, effect: 'rise', fontFamily: 'Poppins', fontWeight: 700, fontSize: 90, color: WHITE, ...o }, late, early)
const shape = (id: string, name: string, color: string, { late, early, ...o }: Look): Bit => timed({ ...base, id: uid(), kind: 'shape', shape: id, name, color, width: 0.4, ratio: 1, effect: 'pop', ...o }, late, early)
const art = (id: string, name: string, ratio: number, { late, early, ...o }: Look): Bit => timed({ ...base, id: uid(), kind: 'image', art: id, name, ratio, width: 0.3, effect: 'pop', ...o }, late, early)
/** A smaller place for a video or picture, on top of the scene. */
const spot = (hint: string, color: string, { shape: form = 'rounded', ...o }: Look): Bit => shape(form, hint, color, { slot: { hint }, effect: 'rise', ...o })

interface Scene { clip: VideoClip; bits: Bit[] }
const join = (kind: TransitionKind, duration = 0.5) => ({ transition: { kind, duration } })
const card = (color: string, len: number, kind: TransitionKind, ...bits: Bit[]): Scene => ({ clip: { ...colorClip(color), out: len, sourceDuration: len, ...join(kind) }, bits })
/** A whole scene for a video or picture. `y` keeps the invitation clear of the words. */
const place = (hint: string, color: string, len: number, kind: TransitionKind, y: number, ...bits: Bit[]): Scene => ({ clip: { ...colorClip(color), name: hint, slot: { hint, y }, out: len, sourceDuration: len, ...join(kind) }, bits })

/** `over` stays on screen through all scenes. */
function film(scenes: Scene[], over: Bit[] = []): VideoDoc {
  const clips = scenes.map((s) => s.clip), at = placeClips(clips), end = at.at(-1)!.end
  // What is on a scene goes as the next one comes in.
  const overlays = scenes.flatMap((s, i) => s.bits.map((b) => b(at[i].start + at[i].overlap * 0.7, at[i + 1] ? at[i + 1].start + at[i + 1].overlap * 0.15 : end)))
  return normalize({ ...emptyVideo(), clips, overlays: [...over.map((b) => b(0, end)), ...overlays] })
}

const pill = (background: string, color = INK) => ({ background, color })
const left = { align: 'left' as const }
const ALT = { fontFamily: 'Archivo Black', fontWeight: 400 }, SERIF = { fontFamily: 'Playfair Display', fontWeight: 600 }, HAND = { fontFamily: 'Pacifico', fontWeight: 400 }

export const OUTLINES: Outline[] = [
  {
    id: 'youtube', name: 'YouTube video', group: 'YouTube', size: 'video-wide', at: 1.6,
    doc: () => film([
      place('A short look at the best part', NIGHT, 4, 'none', 0.4, text('What you will see today', { y: 0.8, fontSize: 72, ...pill(LEMON), effect: 'slide', late: 0.3 })),
      card(PURPLE, 3, 'push', shape('seal', 'Seal', PINK, { x: 0.84, y: 0.3, width: 0.26, effect: 'spin', loop: 'spin' }), text('The name of your video', { x: 0.37, width: 0.62, fontSize: 130, ...left, late: 0.2 })),
      place('Talk to your viewers', INK, 6, 'slide', 0.4, text('Your name', { x: 0.24, y: 0.76, width: 0.36, fontSize: 54, ...left, ...pill(WHITE), role: 'lower-third', effect: 'slide', late: 0.6, early: 1.2 }), text('What you do', { x: 0.24, y: 0.86, width: 0.36, fontSize: 34, fontWeight: 500, ...left, ...pill(PURPLE, WHITE), role: 'lower-third', effect: 'slide', late: 0.9, early: 1.2 })),
      place('Show it up close', '#3a2c55', 5, 'fade', 0.42, text('Name the thing in the picture', { y: 0.84, fontSize: 50, fontWeight: 600, ...pill(INK, WHITE), effect: 'fade', late: 0.5 })),
      card(LEMON, 5, 'push', text('See you next time', { y: 0.2, fontSize: 104, color: INK }), spot('Your next video', '#e0b92b', { x: 0.3, y: 0.62, width: 0.4, ratio: 0.5625, late: 0.3 }), text('Subscribe', { x: 0.73, y: 0.56, width: 0.34, fontSize: 64, ...pill(PURPLE, WHITE), effect: 'pop', loop: 'pulse', late: 0.6 }), text('New videos every week', { x: 0.73, y: 0.7, width: 0.36, fontSize: 36, fontWeight: 500, color: INK, effect: 'fade', late: 0.9 })),
    ]),
  },
  {
    id: 'short', name: 'YouTube Short', group: 'YouTube', size: 'tiktok', at: 1.3,
    doc: () => film([
      place('Start in the middle of the action', DEEP, 2.6, 'none', 0.52, text('Wait for it', { y: 0.2, ...ALT, fontSize: 170, effect: 'bounce', late: 0.1 })),
      place('What happens next', '#5b1f9e', 3, 'zoom', 0.5, text('First you do this', { y: 0.22, fontSize: 82, ...pill(LEMON), effect: 'pop', late: 0.1 })),
      place('The surprise', '#8a1fa0', 3.4, 'zoom', 0.5, text('And then this', { y: 0.22, fontSize: 82, ...pill(PINK), effect: 'pop', late: 0.1 })),
      card(LEMON, 2.4, 'push', text('Did you see it coming?', { y: 0.4, fontSize: 128, color: INK }), text('Follow for the next one', { y: 0.66, fontSize: 54, fontWeight: 600, ...pill(INK, WHITE), effect: 'fade', late: 0.5 })),
    ]),
  },
  {
    id: 'before', name: 'TikTok before and after', group: 'Social', size: 'tiktok', at: 5.1,
    doc: () => film([
      place('Before', '#4a4058', 4, 'none', 0.5, text('Before', { y: 0.16, ...ALT, fontSize: 140, ...pill(WHITE), effect: 'drop' })),
      place('After', PURPLE, 4.6, 'wipe', 0.5, text('After', { y: 0.16, ...ALT, fontSize: 140, ...pill(LEMON), effect: 'pop' })),
      card(INK, 4, 'push', spot('Before, close up', '#4a4058', { y: 0.27, width: 0.86, ratio: 0.8, effect: 'slide' }), spot('After, close up', PURPLE, { y: 0.69, width: 0.86, ratio: 0.8, effect: 'slide', late: 0.3 }), text('Which one do you like?', { y: 0.48, fontSize: 56, ...pill(LEMON), effect: 'pop', late: 0.7 })),
    ]),
  },
  {
    id: 'reel', name: 'Instagram Reel with quick cuts', group: 'Social', size: 'tiktok', at: 1.9,
    doc: () => film([
      place('Clip 1', PINK, 1.4, 'none', 0.62), place('Clip 2', TANGERINE, 1.4, 'none', 0.62), place('Clip 3', LEMON, 1.4, 'none', 0.62), place('Clip 4', MINT, 1.4, 'none', 0.62), place('Clip 5', SKY, 1.4, 'none', 0.62), place('Clip 6', LILAC, 2.4, 'none', 0.62),
    ], [text('One day in\nsix little clips', { y: 0.26, fontSize: 104, ...pill(WHITE), effect: 'words', exit: 'fade' })]),
  },
  {
    id: 'story', name: 'Instagram Story', group: 'Social', size: 'tiktok', at: 2,
    doc: () => film([
      card(ROSE, 5, 'none', shape('blob-a', 'Blob', TANGERINE, { x: 0.9, y: 0.14, width: 0.6, effect: 'zoom', loop: 'float' }), spot('Your picture', '#d98a98', { shape: 'arch', y: 0.44, width: 0.72, ratio: 1.25, effect: 'rise', late: 0.2 }), text('New in the shop', { y: 0.79, ...SERIF, fontSize: 96, color: INK, late: 0.6 }), text('Tap to have a look', { y: 0.89, fontSize: 44, fontWeight: 600, ...pill(INK, WHITE), effect: 'pop', loop: 'pulse', late: 1 })),
      place('Show it being used', '#7a3b4b', 5, 'slide', 0.5, text('Only this week', { y: 0.8, fontSize: 90, ...pill(ROSE), late: 0.4 })),
    ]),
  },
  {
    id: 'facebook', name: 'Facebook video', group: 'Social', size: 'video-45', at: 1.5,
    doc: () => film([
      place('Start with a friendly face', '#274b7a', 3.6, 'none', 0.38, text('A question people ask us a lot', { y: 0.78, fontSize: 76, ...pill(WHITE), late: 0.2 })),
      place('Show the answer', '#1d3a61', 4.4, 'push', 0.4, text('Here is the short answer', { y: 0.8, fontSize: 66, ...pill(SKY), effect: 'slide', late: 0.3 })),
      card(SKY, 3.4, 'push', shape('circle', 'Circle', WHITE, { x: 0.12, y: 0.1, width: 0.42, effect: 'zoom' }), text('Tell us what you think', { y: 0.44, fontSize: 116, color: INK }), text('Leave a comment below', { y: 0.7, fontSize: 46, fontWeight: 600, ...pill(INK, WHITE), effect: 'pop', late: 0.5 })),
    ]),
  },
  {
    id: 'advert', name: 'Product advert', group: 'Promo', size: 'video-square', at: 1.7,
    doc: () => film([
      card(SAND, 3.4, 'none', shape('circle', 'Circle', TANGERINE, { x: 0.73, y: 0.52, width: 0.5, effect: 'zoom' }), spot('Your product', '#c9a57a', { x: 0.73, y: 0.52, width: 0.38, ratio: 1.15, effect: 'bounce', late: 0.3 }), text('Made to last', { x: 0.25, y: 0.42, width: 0.4, fontSize: 92, ...left, color: INK, late: 0.2 }), text('Say it in five words', { x: 0.25, y: 0.68, width: 0.38, fontSize: 36, fontWeight: 500, ...left, color: INK, effect: 'fade', late: 0.7 })),
      place('Your product in use', '#6b4a2c', 3.8, 'push', 0.42, text('The best thing about it', { y: 0.84, fontSize: 60, ...pill(SAND), effect: 'slide', late: 0.3 })),
      place('A detail up close', '#8a5a33', 3.2, 'zoom', 0.42, text('And the second best', { y: 0.84, fontSize: 60, ...pill(SAND), effect: 'slide', late: 0.3 })),
      card(INK, 3, 'wipe', text('Your price', { y: 0.36, ...ALT, fontSize: 150, color: LEMON, effect: 'pop' }), text('yoursite.com', { y: 0.62, fontSize: 58, fontWeight: 600, ...pill(WHITE), effect: 'fade', late: 0.5 })),
    ]),
  },
  {
    id: 'company', name: 'Company profile', group: 'Promo', size: 'video-wide', at: 1.6,
    doc: () => film([
      place('Your building, team or workshop', '#20344a', 4, 'none', 0.3, text('Your company', { x: 0.4, y: 0.7, width: 0.7, fontSize: 130, ...left, late: 0.3 }), text('What you do, in one line', { x: 0.4, y: 0.86, width: 0.7, fontSize: 46, fontWeight: 500, ...left, color: SKY, effect: 'fade', late: 0.8 })),
      card(WHITE, 4.6, 'slide', spot('People at work', '#7fa8c9', { x: 0.26, width: 0.42, ratio: 1.1, effect: 'slide' }), text('Who we are', { x: 0.74, y: 0.32, width: 0.42, fontSize: 84, ...left, color: INK, late: 0.2 }), text('Two short sentences about how you started and what you care about.', { x: 0.74, y: 0.58, width: 0.42, fontSize: 40, fontWeight: 400, ...left, color: INK, effect: 'fade', late: 0.5 })),
      card(SKY, 4.4, 'push', text('What we make', { y: 0.13, fontSize: 70, color: INK }), ...['First', 'Second', 'Third'].flatMap((n, i) => [spot(`${n} product or service`, ['#4f7fa8', '#3d6a91', '#2c5579'][i], { x: 0.19 + i * 0.31, y: 0.5, width: 0.27, ratio: 0.95, late: 0.2 + i * 0.25 }), text(`${n} one`, { x: 0.19 + i * 0.31, y: 0.86, width: 0.27, fontSize: 42, fontWeight: 600, color: INK, effect: 'fade', late: 0.4 + i * 0.25 })])),
      card('#20344a', 3.4, 'fade', text('Come and talk to us', { y: 0.4, fontSize: 120 }), text('yoursite.com', { y: 0.64, fontSize: 52, fontWeight: 600, ...pill(SKY), effect: 'pop', late: 0.5 })),
    ]),
  },
  {
    id: 'highlights', name: 'Event highlights', group: 'Promo', size: 'video-wide', at: 1.3,
    doc: () => film([
      place('People arriving', '#54208a', 2.6, 'none', 0.72, text('The best of the day', { y: 0.34, ...ALT, fontSize: 150, effect: 'zoom' })),
      place('On the stage', '#a3247e', 2.6, 'wipe', 0.5), place('The audience', TANGERINE, 2.6, 'wipe', 0.5), place('A moment to remember', PURPLE, 3, 'wipe', 0.44, text('Put a name or a quote here', { y: 0.84, fontSize: 56, ...pill(LEMON), effect: 'slide', late: 0.3 })),
      card(INK, 4, 'fade', ...[0, 1, 2].map((i) => spot(['A photo', 'Another photo', 'One more'][i], [PINK, TANGERINE, LILAC][i], { x: 0.2 + i * 0.3, y: 0.34, width: 0.26, ratio: 0.72, angle: [-4, 2, 5][i], late: i * 0.2 })), text('Thank you for coming', { y: 0.72, fontSize: 100, late: 0.5 }), text('Next one: put the date here', { y: 0.88, fontSize: 42, fontWeight: 500, color: LEMON, effect: 'fade', late: 0.9 })),
    ]),
  },
  {
    id: 'lesson', name: 'Short lesson', group: 'Learning', size: 'video-wide', at: 1.5,
    doc: () => film([
      card(MINT, 3.4, 'none', art('bulb', 'Light bulb', 1, { x: 0.8, y: 0.5, width: 0.24, loop: 'float' }), text('What is the big idea?', { x: 0.37, y: 0.42, width: 0.62, fontSize: 128, ...left, color: INK }), text('Lesson 1', { x: 0.37, y: 0.72, width: 0.62, fontSize: 44, fontWeight: 600, ...left, color: '#0f5a3a', effect: 'fade', late: 0.5 })),
      place('Explain it to the camera', '#1f4a38', 6, 'slide', 0.4, text('The word to remember', { y: 0.84, fontSize: 56, ...pill(MINT), effect: 'typewriter', late: 0.8 })),
      card(WHITE, 5, 'push', spot('A drawing or example', '#7fc4a4', { x: 0.27, width: 0.44, ratio: 0.9 }), ...['Say the first point', 'Then the second', 'And the third'].map((t, i) => text(t, { x: 0.76, y: 0.28 + i * 0.22, width: 0.4, fontSize: 50, fontWeight: 600, ...left, color: INK, effect: 'slide', late: 0.4 + i * 0.7 }))),
      card('#1f4a38', 3.6, 'push', text('Your turn', { y: 0.36, fontSize: 140, color: MINT, effect: 'pop' }), text('Ask one question to think about', { y: 0.64, fontSize: 52, fontWeight: 500, effect: 'fade', late: 0.5 })),
    ]),
  },
  {
    id: 'tutorial', name: 'Step by step tutorial', group: 'Learning', size: 'video-wide', at: 4.4,
    doc: () => film([
      place('The finished result', '#40327a', 3.4, 'none', 0.34, text('How to make this', { y: 0.72, fontSize: 124, late: 0.2 })),
      ...['Get everything ready', 'Put it together', 'Finish it off'].map((t, i) => place(`Step ${i + 1}`, ['#5a49a3', '#6d3fae', '#8a35a8'][i], 5, 'push', 0.42,
        shape('circle', 'Number', LEMON, { x: 0.09, y: 0.84, width: 0.085, effect: 'bounce' }), text(String(i + 1), { x: 0.09, y: 0.84, width: 0.08, fontSize: 76, color: INK, effect: 'bounce' }), text(t, { x: 0.42, y: 0.84, width: 0.54, fontSize: 58, fontWeight: 600, ...left, ...pill(WHITE), effect: 'slide', late: 0.2 }))),
      card(LEMON, 3.2, 'push', text('That is all', { y: 0.38, fontSize: 150, color: INK, effect: 'pop' }), text('Show us what you made', { y: 0.66, fontSize: 52, fontWeight: 500, color: INK, effect: 'fade', late: 0.5 })),
    ]),
  },
  {
    id: 'talk', name: 'Presentation with a speaker', group: 'Learning', size: 'video-wide', at: 2,
    doc: () => film([
      card(LILAC, 3.6, 'none', text('The title of your talk', { x: 0.4, y: 0.42, width: 0.68, fontSize: 124, ...left, color: INK }), text('Your name and the date', { x: 0.4, y: 0.72, width: 0.68, fontSize: 44, fontWeight: 500, ...left, color: DEEP, effect: 'fade', late: 0.5 })),
      ...['First slide', 'Second slide', 'Third slide'].map((t, i) => card('#f4effc', 7, 'fade', spot(t, ['#a88fe0', '#9479d6', '#7f62c9'][i], { shape: 'square', x: 0.4, width: 0.72, ratio: 0.5625, effect: 'none' }), text('One line to remember', { x: 0.885, y: 0.24, width: 0.19, fontSize: 44, fontWeight: 600, color: INK, effect: 'fade', late: 0.4 }))),
      card(DEEP, 3.4, 'fade', text('Questions?', { y: 0.42, fontSize: 160, effect: 'pop' }), text('you@yoursite.com', { y: 0.68, fontSize: 48, fontWeight: 500, color: LILAC, effect: 'fade', late: 0.5 })),
    ], [spot('You, talking', PINK, { shape: 'circle', x: 0.885, y: 0.72, width: 0.18, effect: 'pop' })]),
  },
  {
    id: 'memories', name: 'Family memories', group: 'Personal', size: 'video-43', at: 4.6,
    doc: () => film([
      card(SAND, 3.4, 'none', shape('leaf', 'Leaf', '#a9c0a0', { x: 0.88, y: 0.16, width: 0.3, effect: 'zoom', loop: 'swing' }), text('The year we spent together', { y: 0.46, ...SERIF, fontSize: 120, color: INK }), text('Add the year', { y: 0.72, fontSize: 42, fontWeight: 500, color: '#6b5a45', effect: 'fade', late: 0.5 })),
      ...['A favourite photo', 'Another one', 'One more'].map((t, i) => card(SAND, 3.8, 'fade', shape('square', 'Paper', WHITE, { y: 0.47, width: 0.68, ratio: 0.9, angle: [-3, 2, -2][i], effect: 'drop' }), spot(t, ['#b79b7c', '#9db49a', '#c99c8f'][i], { shape: 'square', y: 0.425, width: 0.61, ratio: 0.74, angle: [-3, 2, -2][i], effect: 'drop' }), text('Where this was', { y: 0.845, width: 0.5, ...HAND, fontSize: 52, color: INK, angle: [-3, 2, -2][i], effect: 'fade', late: 0.6 }))),
      place('A short video to end with', '#6b5a45', 4.4, 'fade', 0.5, text('With love', { y: 0.82, ...HAND, fontSize: 110, effect: 'fade', late: 0.6 })),
    ]),
  },
  {
    id: 'vlog', name: 'Day in my life vlog', group: 'Personal', size: 'video-wide', at: 1.4,
    doc: () => film([
      place('Say good morning', '#c4562f', 4, 'none', 0.66, text('A day with me', { y: 0.32, ...HAND, fontSize: 190, effect: 'pop', late: 0.2 })),
      ...([['Breakfast', '08:30', TANGERINE], ['On the way', '11:00', '#3b7dae'], ['The best part', '15:45', '#4c8f62'], ['Back home', '20:10', '#4b3f86']] as const).map(([t, hour, c]) => place(t, c, 4, 'slide', 0.48, text(hour, { x: 0.11, y: 0.13, width: 0.16, fontSize: 50, ...pill(WHITE), effect: 'drop' }), text(t, { x: 0.25, y: 0.86, width: 0.42, fontSize: 64, ...left, ...pill(LEMON), effect: 'slide', late: 0.2 }))),
      card(ROSE, 3, 'push', text('Tell me about yours', { y: 0.46, ...HAND, fontSize: 150, color: INK, effect: 'rise' })),
    ]),
  },
  {
    id: 'cinema', name: 'Cinematic opening', group: 'Personal', size: 'video-wide', at: 3,
    doc: () => film([
      place('A wide view', '#1c2b33', 5, 'none', 0.72, text('The title', { y: 0.46, ...SERIF, fontSize: 170, spacing: 0.12, effect: 'fade', exit: 'fade', late: 0.8, early: 0.3 })),
      place('Someone in the distance', '#2f3b3a', 4.6, 'fade', 0.5), place('Something small, up close', '#4a3a2c', 4.6, 'fade', 0.42, text('A line that makes people curious', { y: 0.76, ...SERIF, fontSize: 52, effect: 'fade', exit: 'fade', late: 0.6, early: 0.4 })),
      card('#000000', 3.6, 'dip', text('Your name', { y: 0.48, ...SERIF, fontSize: 80, spacing: 0.1, effect: 'fade' }), text('presents', { y: 0.6, fontSize: 34, fontWeight: 400, color: '#c8c2d2', effect: 'fade', late: 0.5 })),
    ], [shape('square', 'Top bar', '#000000', { y: 0.06, width: 1, ratio: 0.0675, effect: 'none' }), shape('square', 'Bottom bar', '#000000', { y: 0.94, width: 1, ratio: 0.0675, effect: 'none' })]),
  },
]
