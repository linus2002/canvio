import { PageScene } from '@/editor/canvas/render'
import { TRANSITION_SECONDS, drawTransition } from '@/features/animation/engine'
import type { PageDoc } from '@/types'

/* Showing slides on a canvas, for presenting and for recording. */

/** What is presented: hidden pages are left out, unless there is nothing else. */
export const visible = (pages: PageDoc[]): PageDoc[] => { const seen = pages.filter((p) => !p.hidden); return seen.length ? seen : pages }

/** Keeps the slides near the current one rendered and ready; the rest are thrown away. */
export class Slides {
  private scenes = new Map<number, Promise<PageScene>>()
  constructor(private pages: PageDoc[], private w: number, private h: number, private scale: number) {}
  get(i: number): Promise<PageScene> {
    let s = this.scenes.get(i)
    if (!s) { s = PageScene.create(this.pages[i], this.w, this.h, this.scale); this.scenes.set(i, s) }
    return s
  }
  keep(i: number): void {
    for (const [k, s] of this.scenes) if (Math.abs(k - i) > 1) { this.scenes.delete(k); void s.then((x) => x.dispose()) }
    for (const n of [i, i + 1, i - 1]) if (n >= 0 && n < this.pages.length) void this.get(n)
  }
  dispose(): void { for (const s of this.scenes.values()) void s.then((x) => x.dispose()); this.scenes.clear() }
}

export interface Show { set: Slides; canvas: HTMLCanvasElement; pages: PageDoc[]; /** The slide that is on the canvas now. */ from: number | null; to: number; auto?: boolean; still?: boolean; /** Called when the new slide is about to be seen, with the seconds its transition takes. */ onShow: (join: number) => void; /** Called after every picture that was drawn. */ onFrame?: () => void }
/** Draws the change to a slide, and its animations. Returns what ends it early. */
export function show({ set, canvas: c, pages, from, to, auto = false, still = false, onShow, onFrame }: Show): () => void {
  let raf = 0, live = true
  void (async () => {
    const scene = await set.get(to), prev = from !== null && from !== to ? await set.get(from).catch(() => null) : null
    if (!live) return
    const ctx = c.getContext('2d')!, first = scene.draw(still ? Infinity : 0), last = document.createElement('canvas')
    if (prev) { last.width = c.width; last.height = c.height; if (c.width) last.getContext('2d')!.drawImage(c, 0, 0) }
    // Setting the size empties a canvas, which a recording of it would show.
    if (c.width !== first.width || c.height !== first.height) { c.width = first.width; c.height = first.height }
    const { transition: kind, transitionDuration } = pages[to], join = prev && kind !== 'none' && !still ? transitionDuration ?? TRANSITION_SECONDS : 0, began = performance.now()
    onShow(join)
    const frame = () => {
      if (!live) return
      const t = (performance.now() - began) / 1000, page = scene.draw(still ? Infinity : Math.max(0, t - join), auto)
      if (t < join) drawTransition(ctx, c.width, c.height, last, page, kind, t / join)
      else { ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(page, 0, 0) }
      onFrame?.()
      if (t < join + (still ? 0 : scene.settle) + 0.05) raf = requestAnimationFrame(frame)
    }
    frame()
    set.keep(to)
  })()
  return () => { live = false; cancelAnimationFrame(raf) }
}
