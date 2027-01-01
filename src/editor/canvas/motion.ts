import { currentPage, useEditor } from '@/stores/editor'
import { KEY_REST, isAnimated, keysAt, putKey } from '@/features/animation/engine'
import type { ElementAnimation, Keyframe, LoopAnimation } from '@/types'
import { clamp } from '@/utils'
import type { EditorController } from './EditorController'
import type { CObject } from './fabric'
import { Poser } from './poser'

export interface MotionPatch { animation?: ElementAnimation | null; exit?: ElementAnimation | null; loop?: LoopAnimation | null; keys?: Keyframe[] | null }

/** One element's movement, as the timeline shows it. */
export interface MotionRow { id: string; name: string; animation?: ElementAnimation; exit?: ElementAnimation; loop?: LoopAnimation; keys: Keyframe[] }

const store = useEditor
const tidy = (v: number) => Math.round(v * 100) / 100

/** The playhead of the open page, and the edits that the timeline and the Animate panel make. */
export class Motion {
  readonly poser: Poser
  private raf = 0
  private copied: Required<Omit<MotionRow, 'id' | 'name'>> | null = null

  constructor(private ed: EditorController, bake: (o: CObject) => void) {
    this.poser = new Poser(ed.canvas, () => store.getState().height, bake)
  }

  get canPaste(): boolean { return !!this.copied }

  /** Moves the playhead. Without a time, the page is shown as designed. */
  seek(t: number | null): void {
    this.pause()
    this.show(t === null ? null : clamp(tidy(t), 0, currentPage()?.duration ?? 0))
    this.ed.refresh()
  }

  private show(t: number | null): void {
    this.poser.seek(t)
    store.setState({ time: t })
    this.ed.canvas.requestRenderAll()
  }

  toggle(): void { if (store.getState().playing) this.pause(); else this.play() }

  play(): void {
    const page = currentPage()
    if (!page) return
    this.ed.finishEdits()
    this.ed.deselect()
    const at = store.getState().time ?? 0
    let began = performance.now() - (at >= page.duration - 0.05 ? 0 : at) * 1000
    store.setState({ playing: true })
    const frame = () => {
      const { duration } = currentPage() ?? page
      let t = (performance.now() - began) / 1000
      if (t >= duration) {
        if (!store.getState().replay) { this.show(duration); store.setState({ playing: false }); return }
        began = performance.now()
        t = 0
      }
      this.show(t)
      this.raf = requestAnimationFrame(frame)
    }
    cancelAnimationFrame(this.raf)
    frame()
  }

  pause(): void {
    cancelAnimationFrame(this.raf)
    if (store.getState().playing) store.setState({ playing: false, time: tidy(store.getState().time ?? 0) })
  }

  /** Back to the page as designed. */
  reset(): void { if (this.poser.active || store.getState().playing) this.seek(null) }

  rows(): MotionRow[] {
    return (this.ed.canvas.getObjects() as CObject[]).filter((o) => !o.excludeFromExport).map((o) => ({
      id: o.id!, name: this.ed.nameOf(o), animation: o.animation, exit: o.exit, loop: o.loop, keys: o.keys ?? [],
    })).reverse()
  }

  set(ids: string[], patch: MotionPatch): void {
    // Anything moved at this moment is recorded first.
    this.poser.seek(this.poser.time)
    for (const id of ids) {
      const o = this.ed.find(id)
      if (!o || o.parent) continue
      if (patch.animation !== undefined) o.animation = patch.animation && patch.animation.effect !== 'none' ? patch.animation : undefined
      if (patch.exit !== undefined) o.exit = patch.exit && patch.exit.effect !== 'none' ? patch.exit : undefined
      if (patch.loop !== undefined) o.loop = patch.loop ?? undefined
      if (patch.keys !== undefined) o.keys = patch.keys?.length ? [...patch.keys].sort((a, b) => a.at - b.at) : undefined
    }
    this.show(this.poser.time)
    this.ed.changedSoon()
  }

  /** Keeps the element as it is now, at the playhead. The first keyframe starts at rest. */
  addKey(ids: string[]): void {
    const at = store.getState().time ?? 0
    if (store.getState().time === null) this.show(0)
    for (const id of ids) {
      const o = this.ed.find(id)
      if (!o) continue
      const keys = o.keys ?? []
      const { dx, dy, scale, angle, opacity, fill } = keys.length ? keysAt(keys, at) : KEY_REST
      this.set([id], { keys: putKey(keys, { at: tidy(at), dx, dy, scale, angle, opacity, ...(fill ? { fill } : {}), ease: keys.findLast((k) => k.at <= at)?.ease ?? 'smooth' }) })
    }
  }

  patchKey(id: string, index: number, patch: Partial<Keyframe>): void {
    const keys = this.ed.find(id)?.keys
    if (!keys?.[index]) return
    // Two keyframes never share a moment, or one of them would be lost.
    const others = keys.filter((_, i) => i !== index)
    if (patch.at !== undefined) {
      const at = clamp(tidy(patch.at), 0, currentPage()?.duration ?? 0)
      patch = { ...patch, at: others.some((k) => Math.abs(k.at - at) < 0.03) ? keys[index].at : at }
    }
    let list = [...others, { ...keys[index], ...patch }]
    if (patch.fill) { const rest = this.restColor(id); list = list.map((k) => ({ ...k, fill: k.fill ?? rest })) }
    this.set([id], { keys: list })
  }

  removeKey(id: string, index: number): void {
    const keys = this.ed.find(id)?.keys ?? []
    this.set([id], { keys: keys.filter((_, i) => i !== index) })
  }

  /** A copy of a keyframe half a second later, or in the next free moment. */
  duplicateKey(id: string, index: number): void {
    const keys = this.ed.find(id)?.keys ?? [], k = keys[index], end = currentPage()?.duration ?? 0
    if (!k) return
    let at = Math.min(end, k.at + 0.5)
    while (keys.some((x) => Math.abs(x.at - at) < 0.03)) at = tidy(at + 0.1)
    if (at > end) return
    this.set([id], { keys: [...keys, { ...k, at }] })
    this.seek(at)
  }

  copy(id: string): void {
    const o = this.ed.find(id)
    if (!o || !isAnimated(o)) return
    this.copied = { animation: o.animation!, exit: o.exit!, loop: o.loop!, keys: o.keys ?? [] }
  }

  paste(ids: string[]): void {
    const c = this.copied
    if (c) this.set(ids, { animation: c.animation ?? null, exit: c.exit ?? null, loop: c.loop ?? null, keys: c.keys })
  }

  clear(ids: string[]): void { this.set(ids, { animation: null, exit: null, loop: null, keys: null }) }

  private restColor(id: string): string {
    const o = this.ed.find(id)
    const v = this.poser.atRest(() => (o?.kind === 'line' || o?.kind === 'drawing' ? o.stroke : o?.fill))
    return typeof v === 'string' ? v : '#16211d'
  }

  dispose(): void { cancelAnimationFrame(this.raf) }
}
