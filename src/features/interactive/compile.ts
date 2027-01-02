import { util, type FabricObject } from 'fabric'
import type { Show, ShowLayer, ShowMove, ShowPage } from '@shared/player.mjs'
import { PLAY_DEFAULTS } from '@shared/play.mjs'
import { objectText } from './words'
import type { CObject } from '@/editor/canvas/fabric'
import { baseOf, blended } from '@/editor/canvas/clipDown'
import { PageScene, materialize } from '@/editor/canvas/render'
import { TRANSITION_SECONDS, exitPose, isAnimated, keysAt, loopPose, poseAt } from '@/features/animation/engine'
import { assetUrl, getAsset } from '@/services/assets'
import { pageTitle } from '@/editor/pages/layout'
import type { Interaction, PageDoc, PlaySpec, SerializedObject } from '@/types'
import { canvasToBlob, uid } from '@/utils'

/* Turns a design into something the player can show: each page becomes one picture of everything that stays put, with
   the elements that do something, move or start out of sight on top of it as pictures of their own. */

export interface Compiled { show: Show; files: Map<string, Blob> }
export interface CompileOptions { title: string; width: number; height: number; play?: PlaySpec; signal?: AbortSignal; onProgress?: (f: number, label: string) => void }

const round = (n: number, k = 100) => Math.round(n * k) / k
const STEP = 1 / 30
/** A movement as a list of moments. `h` is the height of the page, which some effects are measured by. */
function sample(seconds: number, h: number, at: (t: number) => { dx: number; dy: number; scale: number; angle: number; opacity: number }[]): ShowMove {
  const n = Math.min(300, Math.max(1, Math.round(seconds / STEP)))
  const f = Array.from({ length: n + 1 }, (_, i) => {
    const all = at((i / n) * seconds), sum = all.reduce((a, p) => ({ dx: a.dx + p.dx, dy: a.dy + p.dy, scale: a.scale * p.scale, angle: a.angle + p.angle, opacity: a.opacity * p.opacity }))
    return [round(sum.dx * h), round(sum.dy * h), round(Math.max(0.001, sum.scale), 1000), round(sum.angle), round(Math.min(1, Math.max(0, sum.opacity)), 1000)] as ShowMove['f'][number]
  })
  return { ms: Math.round(seconds * 1000), f }
}
export function movesOf(o: Pick<CObject, 'animation' | 'exit' | 'loop' | 'keys'>, h: number): Pick<ShowLayer, 'in' | 'out' | 'loop'> {
  const a = o.animation && o.animation.effect !== 'none' ? o.animation : null, keys = o.keys?.length ? o.keys : null, out: Pick<ShowLayer, 'in' | 'out' | 'loop'> = {}
  const end = Math.max(a ? a.delay + a.duration : 0, keys ? keys[keys.length - 1].at : 0)
  // Keyframes are measured in page pixels, effects in shares of the page's height.
  const key = (t: number) => { const k = keysAt(keys!, t); return { ...k, dx: k.dx / h, dy: k.dy / h } }
  if (end > 0) out.in = sample(end, h, (t) => [...(a ? [poseAt(a.effect, a.delay, a.duration, t)] : []), ...(keys ? [key(t)] : [])])
  if (o.exit && o.exit.effect !== 'none') out.out = sample(o.exit.duration, h, (t) => [exitPose({ ...o.exit!, delay: 0 }, Math.max(t, 1e-6))])
  if (o.loop) out.loop = { ...sample(o.loop.period, h, (t) => [loopPose({ ...o.loop!, delay: 0 }, Math.min(t, o.loop!.period - 1e-6))]), wait: Math.round(o.loop.delay * 1000) }
  return out
}

/** Elements that something on the page is about, so they cannot be part of the picture behind them. */
export const aimedAt = (list: SerializedObject[]): Set<string> => new Set(list.flatMap((o) => ((o.act as Interaction[] | undefined) ?? []).flatMap((a) => a.ids ?? [])))
const own = (o: CObject, aimed: Set<string>) => !!o.act?.length || !!o.startHidden || !!o.block || aimed.has(o.id!) || isAnimated(o)

/** The part of a picture that is not empty. */
function inked(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const { width: w, height: h } = c, data = new Uint32Array(c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data.buffer)
  let top = 0, bottom = h - 1, left = w, right = -1
  const empty = (y: number) => { for (let i = y * w, e = i + w; i < e; i++) if (data[i] >>> 24) return false; return true }
  while (top < h && empty(top)) top++
  if (top === h) return null
  while (empty(bottom)) bottom--
  for (let y = top; y <= bottom; y++) {
    const r = y * w
    for (let x = 0; x < left; x++) if (data[r + x] >>> 24) { left = x; break }
    for (let x = w - 1; x > right; x--) if (data[r + x] >>> 24) { right = x; break }
  }
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}
const cut = (c: CanvasImageSource, x: number, y: number, w: number, h: number): HTMLCanvasElement => { const o = Object.assign(document.createElement('canvas'), { width: w, height: h }); o.getContext('2d')!.drawImage(c, x, y, w, h, 0, 0, w, h); return o }

export async function compilePage(page: PageDoc, w: number, h: number, keep: (key: string, blob: Blob) => void): Promise<ShowPage> {
  // Every element needs a name of its own here; those of a template have none until it is opened.
  const objects = (await materialize(page.objects)).map((o) => (o.id ? o : { ...o, id: uid() })), aimed = aimedAt(objects), k = Math.min(2, 2700 / Math.max(w, h)), edge = Math.round(Math.max(w, h) * 0.1)
  const full = { ...page, objects }, scene = await PageScene.create(full, w, h, k, true, { bleed: edge, keep: true }), layers: ShowLayer[] = []
  const out: ShowPage = { id: page.id, name: pageTitle(page) || page.name, w, h, color: page.background.type === 'color' ? page.background.color : '#ffffff', alt: '', transition: page.transition, seconds: page.transitionDuration ?? TRANSITION_SECONDS, stay: page.duration, ...(page.hidden ? { hidden: true } : {}), ...(page.section ? { section: page.section } : {}), ...(page.popup ? { popup: page.popup } : {}), layers }
  try {
    scene.draw()
    const list = (scene.canvas.getObjects() as CObject[]).filter((o) => o.visible && !o.excludeFromExport)
    const picture = (some: FabricObject[]): HTMLCanvasElement => { for (const o of list) o.set('visible', some.includes(o)); scene.canvas.renderAll(); return scene.canvas.lowerCanvasEl }
    const runs: CObject[][] = []
    for (const o of list) {
      const last = runs.at(-1)
      // What is clipped stays with the element that shapes it, and what mixes with the page needs a picture that can.
      if (last && (baseOf(o) ? last.includes(baseOf(o)!) : !own(o, aimed) && !own(last[0], aimed) && (runs.length === 1 || (!blended(o) && !blended(last[0]))))) last.push(o); else runs.push([o])
    }
    const ground = runs.length && !own(runs[0][0], aimed) ? runs.shift()! : []
    // The lowest picture holds the background too. A plain colour with nothing on it needs none.
    if (ground.length || page.background.type !== 'color' || (page.background.opacity ?? 1) < 1) {
      // Drawn together with the background, so elements that mix with it do.
      const shown = new Set(ground.map((o) => o.id)), base = await PageScene.create({ ...full, objects: objects.filter((o) => shown.has(o.id as string)) }, w, h, k), c = cut(base.draw(), 0, 0, Math.round(w * k), Math.round(h * k))
      base.dispose()
      out.back = `${page.id}-back`
      out.alt = ground.map(objectText).filter(Boolean).join('. ')
      keep(out.back, await canvasToBlob(c, 'image/webp', 0.9))
    }
    for (const [i, run] of runs.entries()) {
      const c = picture(run), r = inked(c), o = run[0], alone = own(o, aimed), middle = o.getCenterPoint()
      if (!r) continue
      const x = r.x / k - edge, y = r.y / k - edge, id = alone ? o.id! : `${page.id}-rest-${i}`, pic = `${page.id}-${id}`
      const layer: ShowLayer = { id, name: o.name ?? '', x: round(x), y: round(y), w: round(r.w / k), h: round(r.h / k), cx: round(middle.x - x), cy: round(middle.y - y), pic, alt: run.map(objectText).filter(Boolean).join('. ') || (alone ? o.name ?? '' : '') }
      if (blended(o)) layer.blend = o.globalCompositeOperation
      if (alone) Object.assign(layer, o.startHidden ? { hidden: true } : {}, o.act?.length ? { act: structuredClone(o.act) } : {}, movesOf(o, h))
      if (o.block) {
        // A turned block keeps its drawing's box; the control itself is put in straight.
        const b = o.block, bw = o.getScaledWidth(), bh = o.getScaledHeight()
        Object.assign(layer, { x: round(middle.x - bw / 2), y: round(middle.y - bh / 2), w: round(bw), h: round(bh), cx: round(bw / 2), cy: round(bh / 2), block: { ...structuredClone(b), w: bw, h: bh } })
      }
      layers.push(layer)
      keep(pic, await canvasToBlob(cut(c, r.x, r.y, r.w, r.h), 'image/webp', 0.9))
    }
  } finally { scene.dispose() }
  return out
}

async function shrink(url: string, most = 900): Promise<Blob> {
  const img = await util.loadImage(url), w = img.naturalWidth || most, h = img.naturalHeight || most, k = Math.min(1, most / Math.max(w, h)), c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) })
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return canvasToBlob(c, 'image/webp', 0.88)
}
/** Sounds and films that the pages play, by their name in the library. */
async function media(show: Show, keep: (key: string, blob: Blob) => void, missing: (name: string) => void): Promise<void> {
  const seen = new Set<string>(), small = new Set<string>()
  for (const p of show.pages) for (const l of p.layers) {
    for (const a of l.act ?? []) if (a.do === 'sound' && a.assetId) seen.add(a.assetId)
    if (l.block && 'assetId' in l.block && l.block.assetId) seen.add(l.block.assetId)
    for (const x of l.block?.kind === 'question' ? l.block.options ?? [] : l.block?.kind === 'flash' ? l.block.cards : []) if (x.assetId) small.add(x.assetId)
  }
  for (const id of seen) { const a = await getAsset(id).catch(() => undefined); if (a?.blob) keep(id, a.blob); else missing(a?.name ?? 'A file') }
  // Pictures in choices and on cards are small, so a large photo does not have to travel whole.
  for (const id of small) { const url = await assetUrl(id).catch(() => undefined), blob = url && (await shrink(url).catch(() => undefined)); if (blob) keep(id, blob); else missing('A picture') }
}

export async function compile(pages: PageDoc[], o: CompileOptions): Promise<Compiled & { missing: string[] }> {
  const files = new Map<string, Blob>(), keep = (key: string, blob: Blob) => { files.set(key, blob) }, missing: string[] = []
  const show: Show = { v: 1, title: o.title, play: o.play ?? PLAY_DEFAULTS, pages: [] }
  for (const [i, p] of pages.entries()) {
    o.signal?.throwIfAborted()
    o.onProgress?.(i / pages.length, `Page ${i + 1} of ${pages.length}`)
    show.pages.push(await compilePage(p, p.size?.width ?? o.width, p.size?.height ?? o.height, keep))
  }
  await media(show, keep, (name) => missing.push(name))
  for (const p of show.pages) for (const l of p.layers) if (l.block?.kind === 'video' && l.block.assetId) l.block.still = l.pic
  o.onProgress?.(1, 'Ready')
  return { show, files, missing }
}
