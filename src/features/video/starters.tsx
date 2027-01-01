import { useEffect, useRef } from 'react'
import { designPath } from '@/features/projects/actions'
import type { Starter } from '@/features/studios/studios'
import { VIDEO_SIZES } from '@/features/templates/categories'
import { createDesign, emptyVideo } from '@/stores/library'
import type { Asset, DesignMeta, TransitionKind, VideoClip, VideoDoc, VideoOverlay } from '@/types'
import { uid } from '@/utils'
import { appendAssets, colorClip, isPicture } from './make'
import { normalize } from './rows'
import { getAsset } from '@/services/assets'
import { coverOf, drawStill } from './stills'

/* Ready-made video outlines. They are ordinary timelines, so every card, line and sticker can be changed. */

const INK = '#1b1226', DEEP = '#4b00a8', PURPLE = '#7100d6', PINK = '#ff4fcb', LEMON = '#ffd84d', TANGERINE = '#ff8a3d', LILAC = '#cdbbff', SKY = '#a9d8ff', ROSE = '#ffb9c6', WHITE = '#ffffff'

const card = (color: string, len: number, kind: TransitionKind = 'none', duration = 0.5): VideoClip => ({ ...colorClip(color), out: len, sourceDuration: len, transition: { kind, duration } })
type Bit = Partial<VideoOverlay> & { start: number; end: number }
const text = (t: string, o: Bit): VideoOverlay => ({ id: uid(), kind: 'text', text: t, x: 0.5, y: 0.5, width: 0.84, opacity: 1, effect: 'rise', fontFamily: 'Poppins', fontWeight: 700, fontSize: 90, color: WHITE, ...o })
const art = (id: string, name: string, ratio: number, o: Bit): VideoOverlay => ({ id: uid(), kind: 'image', art: id, name, ratio, x: 0.5, y: 0.5, width: 0.4, opacity: 1, effect: 'pop', ...o })
const shape = (id: string, name: string, color: string, o: Bit): VideoOverlay => ({ id: uid(), kind: 'shape', shape: id, name, color, x: 0.5, y: 0.5, width: 0.4, ratio: 1, opacity: 1, effect: 'pop', ...o })
const make = (clips: VideoClip[], overlays: VideoOverlay[]): VideoDoc => normalize({ ...emptyVideo(), clips, overlays })

interface Outline {
  id: string
  name: string
  group: string
  size: string
  /** The moment shown on the card. */
  at: number
  doc: () => VideoDoc
}

const OUTLINES: Outline[] = [
  {
    id: 'launch', name: 'Product launch', group: 'Promo', size: 'tiktok', at: 1.6,
    doc: () => make([card(PURPLE, 3), card(LEMON, 3.2, 'push'), card(INK, 3, 'wipe')], [
      shape('circle', 'Circle', LEMON, { start: 0, end: 2.5, y: 0.62, width: 0.78, effect: 'zoom' }),
      art('camera', 'Camera', 0.75, { start: 0.4, end: 2.5, y: 0.62, width: 0.56, effect: 'bounce', loop: 'float' }),
      text('Something new is here', { start: 0.2, end: 2.5, y: 0.24, fontSize: 118 }),
      text('Say what it does in one line', { start: 3, end: 5.2, y: 0.4, fontSize: 104, color: INK }),
      text('Then the reason to care', { start: 3.5, end: 5.2, y: 0.62, fontSize: 54, fontWeight: 500, color: INK, effect: 'fade' }),
      text('Out now', { start: 5.7, end: 8.2, y: 0.44, fontSize: 170, effect: 'pop' }),
      text('yoursite.com', { start: 6.2, end: 8.2, y: 0.58, fontSize: 52, fontWeight: 600, color: INK, background: LEMON, effect: 'fade' }),
    ]),
  },
  {
    id: 'event', name: 'Event teaser', group: 'Promo', size: 'video-wide', at: 1.8,
    doc: () => make([card(LILAC, 3.4), card(TANGERINE, 3, 'slide'), card(INK, 3.2, 'dip', 0.8)], [
      shape('flower', 'Flower', TANGERINE, { start: 0, end: 2.9, x: 0.82, y: 0.3, width: 0.36, effect: 'spin', loop: 'spin' }),
      shape('blob-a', 'Blob', PURPLE, { start: 0.2, end: 2.9, x: 0.72, y: 0.84, width: 0.3, effect: 'rise' }),
      text('Summer night market', { start: 0.3, end: 2.9, x: 0.36, y: 0.46, width: 0.6, fontSize: 150, align: 'left', color: INK, effect: 'slide' }),
      text('Food, music and small makers', { start: 0.8, end: 2.9, x: 0.36, y: 0.72, width: 0.6, fontSize: 50, fontWeight: 500, align: 'left', color: INK, effect: 'fade' }),
      text('Friday 14 August', { start: 3.4, end: 5.6, y: 0.42, fontSize: 160, color: INK, effect: 'drop' }),
      text('From five until late', { start: 3.9, end: 5.6, y: 0.62, fontSize: 60, fontWeight: 500, color: INK, effect: 'fade' }),
      text('See you there', { start: 6.2, end: 8.3, fontFamily: 'Pacifico', fontWeight: 400, fontSize: 170, color: LEMON, effect: 'pop' }),
    ]),
  },
  {
    id: 'tips', name: 'Three quick tips', group: 'Social', size: 'tiktok', at: 1.4,
    doc: () => make([card(INK, 2.6), card(SKY, 3, 'push'), card(ROSE, 3, 'push'), card(LEMON, 3, 'push')], [
      text('3', { start: 0, end: 2.1, y: 0.36, fontFamily: 'Archivo Black', fontWeight: 400, fontSize: 620, color: LEMON, effect: 'zoom' }),
      text('things I wish I knew sooner', { start: 0.4, end: 2.1, y: 0.68, fontSize: 92 }),
      ...['Start with the smallest step', 'Do it at the same time each day', 'Tell a friend about it'].flatMap((line, i) => {
        const s = 2.6 + i * 2.5
        return [text(String(i + 1), { start: s, end: s + 2, y: 0.28, fontFamily: 'Archivo Black', fontWeight: 400, fontSize: 300, color: DEEP, effect: 'bounce' }), text(line, { start: s + 0.3, end: s + 2, y: 0.55, fontSize: 104, color: INK })]
      }),
    ]),
  },
  {
    id: 'quote', name: 'Quote of the day', group: 'Social', size: 'video-square', at: 4.6,
    doc: () => make([card('#f2e6ff', 6)], [
      shape('leaf', 'Leaf', LILAC, { start: 0, end: 6, x: 0.86, y: 0.16, width: 0.34, effect: 'zoom', loop: 'swing' }),
      shape('circle', 'Circle', PINK, { start: 0, end: 6, x: 0.1, y: 0.92, width: 0.3, effect: 'rise' }),
      text('Small things, done often, become big things.', { start: 0.3, end: 6, y: 0.44, width: 0.78, fontFamily: 'Playfair Display', fontWeight: 600, fontSize: 96, align: 'left', color: INK, effect: 'typewriter' }),
      text('Add who said it', { start: 3.4, end: 6, x: 0.58, y: 0.78, width: 0.62, fontSize: 40, fontWeight: 500, align: 'right', color: DEEP, effect: 'fade' }),
    ]),
  },
  {
    id: 'intro', name: 'Channel intro', group: 'Titles', size: 'video-wide', at: 2.6,
    doc: () => make([card(DEEP, 4)], [
      shape('seal', 'Seal', PINK, { start: 0, end: 4, x: 0.22, width: 0.32, effect: 'spin', exit: 'zoom', loop: 'spin' }),
      shape('star', 'Star', LEMON, { start: 0.3, end: 4, x: 0.22, width: 0.16, exit: 'zoom' }),
      text('Your channel', { start: 0.4, end: 4, x: 0.7, y: 0.44, width: 0.52, fontSize: 116, align: 'left', effect: 'slide', exit: 'fade' }),
      text('New videos every week', { start: 0.9, end: 4, x: 0.7, y: 0.6, width: 0.5, fontSize: 48, fontWeight: 500, align: 'left', color: LEMON, effect: 'typewriter', exit: 'fade' }),
    ]),
  },
  {
    id: 'endcard', name: 'Thanks for watching', group: 'Titles', size: 'video-wide', at: 2,
    doc: () => make([card(INK, 6)], [
      text('Thanks for watching', { start: 0.2, end: 6, y: 0.2, fontSize: 110 }),
      shape('rounded', 'Next video', '#3b2a54', { start: 0.5, end: 6, x: 0.28, y: 0.6, width: 0.4, ratio: 0.5625, effect: 'rise' }),
      shape('rounded', 'Next video', '#3b2a54', { start: 0.7, end: 6, x: 0.72, y: 0.6, width: 0.4, ratio: 0.5625, effect: 'rise' }),
      text('Watch next', { start: 0.9, end: 6, x: 0.28, y: 0.6, width: 0.34, fontSize: 48, fontWeight: 600, color: LEMON, effect: 'fade' }),
      text('Subscribe', { start: 1.1, end: 6, x: 0.72, y: 0.6, width: 0.34, fontSize: 48, fontWeight: 600, color: INK, background: LEMON, effect: 'pop', loop: 'pulse' }),
    ]),
  },
]

const sizeOf = (id: string) => VIDEO_SIZES.find((s) => s.id === id)!

function Frame({ o }: { o: Outline }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = sizeOf(o.size), k = 480 / Math.max(width, height)
  useEffect(() => { void drawStill(ref.current!, o.doc(), o.at) }, [o])
  return <canvas ref={ref} width={width * k} height={height * k} className="max-h-full min-h-0 max-w-full rounded-md object-contain shadow-sm" aria-hidden />
}

export const STARTERS: Starter[] = OUTLINES.map((o) => ({
  id: o.id, name: o.name, group: o.group, Preview: () => <Frame o={o} />,
  start: async (go) => {
    const { width, height } = sizeOf(o.size), video = o.doc()
    const d = await createDesign({ title: o.name, categoryId: o.size, width, height, kind: 'video', video, extra: { thumbnail: await coverOf(video, width, height, o.at) } })
    if (d) void go(designPath(d))
  },
}))

/** Makes a video from uploaded files, in the frame that suits the first thing you can see. */
export async function videoFromAssets(title: string, assets: Asset[]): Promise<DesignMeta | undefined> {
  const usable = assets.filter((a) => a.type === 'video' || a.type === 'audio' || isPicture(a))
  if (!usable.length) throw new Error('Pick videos, pictures or sound to start a video')
  const seen = usable.find((a) => a.type !== 'audio'), shape = seen?.width && seen.height ? seen.width / seen.height : 16 / 9
  const size = VIDEO_SIZES.reduce((a, b) => (Math.abs(Math.log(b.width / b.height / shape)) < Math.abs(Math.log(a.width / a.height / shape)) ? b : a))
  const video = appendAssets(emptyVideo(), usable)
  const thumbnail = (seen && (await getAsset(seen.id))?.poster) ?? (seen ? await coverOf(video, size.width, size.height, 0) : undefined)
  return createDesign({ title, categoryId: size.id, width: size.width, height: size.height, kind: 'video', video, extra: { thumbnail } })
}
