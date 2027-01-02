import { clearBackdrop } from '@/features/ai/local'
import type { GradientStop } from '@/types'
import { clamp } from '@/utils'
import { run, stopped } from './jobs'
import { blank, bounds, combine, invert, resized, share, type Area, type How, type Mask, type Pic } from './masks'
import { cutMask, cutPic, touched, type Brush } from './retouch'

/* The photo on the workbench. Colours are changed on a copy in full size; what is selected and what is cut away are kept
   as grey pictures of at most `FINE` pixels, which is sharp enough to the eye and quick to work on. Every change is a step
   that can be taken back, and nothing reaches the design before the person is done. */

export type Backing = { type: 'none' } | { type: 'color'; color: string } | { type: 'gradient'; angle: number; stops: GradientStop[] } | { type: 'image'; assetId: string } | { type: 'blur'; amount: number }
export type ToolId = 'hand' | 'rect' | 'ellipse' | 'lasso' | 'polygon' | 'paint' | 'colour' | 'restore' | 'erase' | 'heal' | 'remove' | 'clone' | Brush
export interface Settings { tool: ToolId; how: How; /** Of 100: a tenth of the longest side. */ size: number; strength: number; soft: number; tolerance: number; joined: boolean }
interface Block { x: number; y: number; before: ImageData; after: ImageData }
/** How the photo that was opened lies in the one on the bench: its scale and where its corner is. */
export interface Lie { k: number; x: number; y: number }
/** Pixels to add on each side. */
export interface Room { left: number; right: number; top: number; bottom: number }
export const NO_ROOM: Room = { left: 0, right: 0, top: 0, bottom: 0 }
/** Everything that changes with the size of the photo. */
interface Frame { c: HTMLCanvasElement; keep: Mask | null; sel: Mask | null; lie: Lie }
interface Step { name: string; tag?: string; frame?: [Frame, Frame]; blocks?: Block[]; keep?: [Mask | null, Mask | null]; sel?: [Mask | null, Mask | null]; backing?: [Backing, Backing]; layer?: Mask }
type Spot = [number, number]

export const MOST = 24e6
/** The longest side a photo may have; filters work on no more. */
export const LONGEST = 4096
const FINE = 2048, BLOCK = 256, ROOM = 320e6
const NEEDS_SELECTION = new Set<ToolId>(['rect', 'ellipse', 'lasso', 'polygon', 'paint', 'colour'])
const BRUSHES = new Set<ToolId>(['paint', 'restore', 'erase', 'heal', 'remove', 'clone', 'redeye', 'smooth', 'teeth', 'eyes', 'wrinkles'])
export const isBrush = (t: ToolId): boolean => BRUSHES.has(t)
export const NAMES: Record<Exclude<ToolId, 'hand'>, string> = { rect: 'Rectangle', ellipse: 'Ellipse', lasso: 'Freehand', polygon: 'Polygon', paint: 'Brush', colour: 'By colour', restore: 'Bring back', erase: 'Erase', heal: 'Blemish', remove: 'Remove object', clone: 'Clone stamp', redeye: 'Red eye', smooth: 'Smooth skin', teeth: 'Whiten teeth', eyes: 'Brighten eyes', wrinkles: 'Soften wrinkles' }

const sheet = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return [c, c.getContext('2d', { willReadFrequently: true })!] }
const meet = (a: Area, b: Area): Area | null => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y; return w > 0 && h > 0 ? { x, y, w, h } : null }
/** The same value everywhere means the same as no mask at all. */
const plain = (m: Mask): Mask | null => (m.d.every((v) => v > 251) ? null : m)

/** The squares behind what is see-through. */
const checks = (to: CanvasRenderingContext2D, s: number): CanvasPattern => { const [c, g] = sheet(s * 2, s * 2), k = c.width / 2; g.fillStyle = '#ffffff'; g.fillRect(0, 0, k * 2, k * 2); g.fillStyle = '#ddd6e6'; g.fillRect(k, 0, k, k); g.fillRect(0, k, k, k); return to.createPattern(c, 'repeat')! }

/** A mask as something that can be drawn: its value is the opacity. */
class Shade {
  readonly c: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  constructor(readonly w: number, readonly h: number, private rgb: [number, number, number] = [0, 0, 0]) { [this.c, this.g] = sheet(w, h) }
  put(m: Mask, a: Area = { x: 0, y: 0, w: this.w, h: this.h }): void {
    const img = this.g.createImageData(a.w, a.h), d = img.data, [r, gr, b] = this.rgb
    for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i += 4) { d[i] = r; d[i + 1] = gr; d[i + 2] = b; d[i + 3] = m.d[(y + a.y) * m.w + x + a.x] }
    this.g.putImageData(img, a.x, a.y)
  }
}

/** The size of the masks that go with a photo. */
const fine = (c: HTMLCanvasElement): { w: number; h: number } => { const k = Math.min(1, FINE / Math.max(c.width, c.height)); return { w: Math.max(1, Math.round(c.width * k)), h: Math.max(1, Math.round(c.height * k)) } }

/** Whether the subject runs over a side that gets more room. */
function crosses(m: Mask, r: Room): boolean {
  const along = (n: number, at: (i: number) => number) => { let hit = 0; for (let i = 0; i < n; i++) if (m.d[at(i)] > 128) hit++; return hit / n > 0.06 }
  return (r.top > 0 && along(m.w, (i) => i)) || (r.bottom > 0 && along(m.w, (i) => (m.h - 1) * m.w + i)) || (r.left > 0 && along(m.h, (i) => i * m.w)) || (r.right > 0 && along(m.h, (i) => i * m.w + m.w - 1))
}
export class Lab {
  w = 1
  h = 1
  /** Smaller than 1 when the photo has more pixels than can be worked on. */
  readonly shrunk: number
  mw = 1
  mh = 1
  lie: Lie
  /** Room that is about to be added, shown around the photo. */
  plan: Room | null = null
  private work!: HTMLCanvasElement
  private g!: CanvasRenderingContext2D
  /** A small copy for looking at the whole photo and for finding things in it. */
  private mini!: HTMLCanvasElement
  private mg!: CanvasRenderingContext2D
  /** What stays of the photo, or null for all of it. */
  keep: Mask | null = null
  sel: Mask | null = null
  backing: Backing = { type: 'none' }
  set: Settings = { tool: 'rect', how: 'new', size: 40, strength: 100, soft: 40, tolerance: 12, joined: true }
  steps: Step[] = []
  at = 0
  /** Counts every change, and those that touched the picture itself. */
  edits = 0
  paints = 0
  busy: { name: string; share?: number; /** Seconds to go, as far as can be told. */ left?: number } | null = null
  /** Where the clone stamp copies from. */
  source: Spot | null = null
  view = { k: 1, x: 0, y: 0 }
  comparing = false
  /** In the background tools, what was cut away shows faintly. */
  ghost = false
  private keepShade!: Shade
  private selShade!: Shade
  private holeShade!: Shade
  private rim: Path2D | null = null
  private behind: CanvasImageSource | null = null
  private soft: { amount: number; c: HTMLCanvasElement } | null = null
  private stop: AbortController | null = null
  private heard = new Set<() => void>()
  version = 0
  private host: HTMLCanvasElement | null = null
  private layerC = sheet(1, 1)
  private squares: CanvasPattern | null = null
  private frame = 0
  private fitted = true
  private closed = false

  constructor(private original: HTMLImageElement, keep: Mask | null) {
    const W = original.naturalWidth, H = original.naturalHeight
    this.shrunk = Math.min(1, Math.sqrt(MOST / (W * H)))
    const [c, g] = sheet(W * this.shrunk, H * this.shrunk), { w, h } = fine(c)
    g.imageSmoothingQuality = 'high'; g.drawImage(original, 0, 0, c.width, c.height)
    this.lie = { k: this.shrunk, x: 0, y: 0 }
    this.lay({ c, keep: keep && resized(keep, w, h), sel: null, lie: this.lie })
  }
  /** Puts a photo of any size on the bench. */
  private lay(f: Frame): void {
    this.work = f.c; this.g = f.c.getContext('2d', { willReadFrequently: true })!; this.w = f.c.width; this.h = f.c.height; this.lie = f.lie
    const { w, h } = fine(f.c)
    this.mw = w; this.mh = h; [this.mini, this.mg] = sheet(w, h)
    this.g.imageSmoothingQuality = this.mg.imageSmoothingQuality = 'high'; this.mg.drawImage(f.c, 0, 0, w, h)
    this.keepShade = new Shade(w, h); this.selShade = new Shade(w, h); this.holeShade = new Shade(w, h, [255, 79, 203])
    this.showKeep(f.keep); this.showSel(f.sel)
    this.source = null; this.soft = null; this.plan = null
    void this.readyBacking(this.backing)
    if (this.host) { this.fitted = true; this.fit() }
  }

  /* Listening, for the interface */

  subscribe = (fn: () => void): (() => void) => { this.heard.add(fn); return () => this.heard.delete(fn) }
  snapshot = (): number => this.version
  private tell(): void { this.version++; for (const f of this.heard) f(); this.draw() }
  setting(p: Partial<Settings>): void { if (p.tool && p.tool !== this.set.tool) this.drop(); this.set = { ...this.set, ...p }; this.tell() }
  get canUndo(): boolean { return this.at > 0 && !this.busy }
  get canRedo(): boolean { return this.at < this.steps.length && !this.busy }
  private get done(): Step[] { return this.steps.slice(0, this.at) }
  get repainted(): boolean { return this.lost.blocks || this.done.some((s) => s.blocks || s.frame) }
  /** The photo got another size, or room around it. */
  get reframed(): boolean { return this.lost.frame || this.done.some((s) => s.frame) }
  get recut(): boolean { return this.lost.keep || this.done.some((s) => s.keep || s.frame?.some((f) => f.keep)) }
  get rebacked(): boolean { return this.lost.backing || this.done.some((s) => s.backing) }
  get layers(): Mask[] { return [...this.lost.layers, ...this.done.flatMap((s) => (s.layer ? [s.layer] : []))] }
  get changed(): boolean { return this.repainted || this.recut || this.rebacked || this.layers.length > 0 }

  /* Steps */

  private weight(s: Step): number { return (s.frame?.reduce((n, f) => n + f.c.width * f.c.height * 4, 0) ?? 0) + (s.blocks?.reduce((n, b) => n + b.before.data.length * 2, 0) ?? 0) + (s.keep || s.sel || s.layer ? this.mw * this.mh : 0) }
  private push(s: Step): void {
    const last = this.steps[this.at - 1]
    this.steps.length = this.at
    this.edits++; if (s.blocks || s.frame) this.paints++
    // A slider that is still moving makes one step, not fifty.
    if (s.tag && last?.tag === s.tag) this.steps[this.at - 1] = { ...last, ...(s.keep ? { keep: [last.keep![0], s.keep[1]] } : {}), ...(s.sel ? { sel: [last.sel![0], s.sel[1]] } : {}), ...(s.backing ? { backing: [last.backing![0], s.backing[1]] } : {}) }
    else this.steps.push(s)
    // The oldest steps are let go when they take too much memory. What they did stays; only taking them back does not.
    let sum = this.steps.reduce((n, x) => n + this.weight(x), 0)
    while (sum > ROOM && this.steps.length > 1) { const old = this.steps[0]; sum -= this.weight(old); this.lost = { blocks: this.lost.blocks || !!old.blocks, keep: this.lost.keep || !!old.keep || !!old.frame?.some((f) => f.keep), backing: this.lost.backing || !!old.backing, frame: this.lost.frame || !!old.frame, layers: [...this.lost.layers, ...(old.layer ? [old.layer] : [])] }; this.steps.shift() }
    this.at = this.steps.length
    this.tell()
  }
  /** What steps that were let go had done. */
  lost = { blocks: false, keep: false, backing: false, frame: false, layers: [] as Mask[] }
  private apply(s: Step, k: 0 | 1): void {
    if (s.frame) this.lay(s.frame[k])
    if (s.blocks) for (const b of s.blocks) { const d = k ? b.after : b.before; this.g.putImageData(d, b.x, b.y); this.small({ x: b.x, y: b.y, w: d.width, h: d.height }) }
    if (s.keep) this.showKeep(s.keep[k])
    if (s.sel) this.showSel(s.sel[k])
    if (s.backing) this.showBacking(s.backing[k])
  }
  /** Goes to just after step `n`, back or forward. */
  go(n: number): void {
    if (this.busy) return
    this.drop()
    this.edits++; this.paints++
    while (this.at > n) this.apply(this.steps[--this.at], 0)
    while (this.at < n && this.at < this.steps.length) this.apply(this.steps[this.at++], 1)
    this.tell()
  }
  /** Puts back work that was interrupted, as a step that can be taken back. */
  carryOn(p: { picture?: HTMLCanvasElement; lie: Lie; keep?: Mask | null; backing?: Backing; layers: Mask[] }): void {
    const name = 'Earlier work', was: Frame = { c: this.work, keep: this.keep, sel: this.sel, lie: this.lie }, step: Step = { name }, keep = p.keep === undefined ? this.keep : p.keep
    if (p.picture) { const now: Frame = { c: p.picture, keep, sel: null, lie: p.lie }; step.frame = [was, now]; this.lay(now) }
    if (p.keep !== undefined) { step.keep = [was.keep, keep]; this.showKeep(keep) }
    if (p.backing) { step.backing = [this.backing, p.backing]; this.showBacking(p.backing) }
    if (step.frame || step.keep || step.backing) this.push(step)
    for (const layer of p.layers) this.push({ name: 'Part on a layer', layer })
  }
  undo(): void { if (this.trail.length) { this.trail.pop(); return this.tell() } if (this.canUndo) this.go(this.at - 1) }
  redo(): void { if (this.canRedo) this.go(this.at + 1) }

  private showKeep(m: Mask | null): void { this.keep = m; if (m) this.keepShade.put(m) }
  private showSel(m: Mask | null): void { this.sel = m; this.rim = null; if (m) { this.selShade.put(m); this.rim = edgeOf(m) } }
  private showBacking(b: Backing): void { this.backing = b; this.behind = null; void this.readyBacking(b) }
  setKeep(m: Mask | null, name: string, tag?: string): void { const was = this.keep, next = m && plain(m); this.showKeep(next); this.push({ name, tag, keep: [was, next] }) }
  setSel(m: Mask | null, name: string, tag?: string): void { const was = this.sel, next = m && bounds(m) ? m : null; if (!was && !next) return; this.showSel(next); this.push({ name, tag, sel: [was, next] }) }
  setBacking(b: Backing): void { const was = this.backing; this.showBacking(b); this.push({ name: b.type === 'none' ? 'Transparent background' : b.type === 'blur' ? 'Blurred background' : 'New background', tag: `back-${b.type}`, backing: [was, b] }) }

  /* Pixels */

  private saved: Map<string, { x: number; y: number; d: ImageData }> | null = null
  private whole(): Area { return { x: 0, y: 0, w: this.w, h: this.h } }
  private read(a: Area): ImageData { return this.g.getImageData(a.x, a.y, a.w, a.h) }
  /** The photo as it was when this step began. */
  private was(a: Area): ImageData {
    const d = this.read(a)
    for (const b of this.saved?.values() ?? []) {
      const m = meet(a, { x: b.x, y: b.y, w: b.d.width, h: b.d.height })
      if (m) for (let y = m.y; y < m.y + m.h; y++) d.data.set(b.d.data.subarray(((y - b.y) * b.d.width + m.x - b.x) * 4, ((y - b.y) * b.d.width + m.x - b.x + m.w) * 4), ((y - a.y) * a.w + m.x - a.x) * 4)
    }
    return d
  }
  private write(a: Area, d: ImageData): void {
    const s = (this.saved ??= new Map())
    for (let by = Math.floor(a.y / BLOCK); by * BLOCK < a.y + a.h; by++) for (let bx = Math.floor(a.x / BLOCK); bx * BLOCK < a.x + a.w; bx++) {
      const id = `${bx},${by}`, x = bx * BLOCK, y = by * BLOCK
      if (!s.has(id)) s.set(id, { x, y, d: this.read({ x, y, w: Math.min(BLOCK, this.w - x), h: Math.min(BLOCK, this.h - y) }) })
    }
    this.g.putImageData(d, a.x, a.y)
    this.small(a)
  }
  private small(a: Area): void {
    // A little more than the box, and whole pixels of the small copy, so no seams show.
    const k = this.mw / this.w, x = Math.max(0, Math.floor(a.x * k) - 1), y = Math.max(0, Math.floor(a.y * k) - 1), w = Math.min(this.mw, Math.ceil((a.x + a.w) * k) + 1) - x, h = Math.min(this.mh, Math.ceil((a.y + a.h) * k) + 1) - y
    this.mg.clearRect(x, y, w, h); this.mg.drawImage(this.work, x / k, y / k, w / k, h / k, x, y, w, h)
    this.soft = null
  }
  private pixelsDone(name: string): void {
    const s = this.saved
    this.saved = null
    if (!s?.size) return
    this.push({ name, blocks: [...s.values()].map((b) => ({ x: b.x, y: b.y, before: b.d, after: this.read({ x: b.x, y: b.y, w: b.d.width, h: b.d.height }) })) })
  }
  /* Size */

  /** Shows where room would be added. */
  planned(p: Room | null): void { if (p === this.plan) return; this.plan = p && Object.values(p).some((v) => v > 0) ? p : null; if (this.fitted) this.fit(); else this.tell() }
  private reframe(name: string, c: HTMLCanvasElement, keep: Mask | null, lie: Lie, tag?: string): void {
    const was: Frame = { c: this.work, keep: this.keep, sel: this.sel, lie: this.lie }, now: Frame = { c, keep, sel: null, lie }
    this.drop(); this.lay(now); this.push({ name, tag, frame: [was, now] })
  }
  /** Fewer or more pixels, evenly. */
  scale(f: number): void {
    const w = Math.round(this.w * f), h = Math.round(this.h * f)
    if (this.busy || (w === this.w && h === this.h) || w < 1 || h < 1) return
    let from = this.work
    // Halving step by step uses every pixel, so a much smaller photo does not flicker.
    while (from.width > w * 2 && from.height > h * 2) { const [c, g] = sheet(from.width / 2, from.height / 2); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); from = c }
    const [c, g] = sheet(w, h), m = fine(c), k = w / this.w
    g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, w, h)
    this.reframe('Number of pixels', c, this.keep && resized(this.keep, m.w, m.h), { k: this.lie.k * k, x: this.lie.x * k, y: this.lie.y * k })
  }
  async enlarge(times: 2 | 4): Promise<void> {
    const { data, width, height } = this.read(this.whole()), made = await this.task('Enlarging', (signal, step) => run({ do: 'enlarge', img: { width, height, data }, times }, { signal, onProgress: step }))
    if (!made || this.closed) return
    const [c, g] = sheet(made.width, made.height), m = fine(c)
    g.putImageData(new ImageData(new Uint8ClampedArray(made.data), made.width, made.height), 0, 0)
    this.reframe(`${times} times larger`, c, this.keep && resized(this.keep, m.w, m.h), { k: this.lie.k * times, x: this.lie.x * times, y: this.lie.y * times })
  }
  /** Adds room around the photo: empty, in one colour, or filled with pieces of the photo itself. */
  async extend(room: Room, fill: 'photo' | 'clear' | { color: string }): Promise<void> {
    const W = this.w + room.left + room.right, H = this.h + room.top + room.bottom, s = Math.min(1, LONGEST / Math.max(W, H), Math.sqrt(MOST / (W * H)))
    if (this.busy || (W === this.w && H === this.h)) return
    const [c, g] = sheet(W * s, H * s), x = Math.round(room.left * s), y = Math.round(room.top * s), w = Math.round(this.w * s), h = Math.round(this.h * s), m = fine(c), k = m.w / c.width
    g.imageSmoothingQuality = 'high'
    if (typeof fill === 'object') { g.fillStyle = fill.color; g.fillRect(0, 0, c.width, c.height) }
    g.drawImage(this.work, x, y, w, h)
    // What was cut away stays away, so the new room around a cut-out is empty as well.
    const set = (inside: Mask, outside: number): Mask => { const out = blank(m.w, m.h, outside), ox = Math.round(x * k), oy = Math.round(y * k); for (let j = 0; j < inside.h; j++) { const to = j + oy; if (to < 0 || to >= m.h) continue; for (let i = 0; i < inside.w; i++) { const at = i + ox; if (at < m.w) out.d[to * m.w + at] = inside.d[j * inside.w + i] } } return out }
    const iw = Math.max(1, Math.round(w * k)), ih = Math.max(1, Math.round(h * k)), cut = !!this.keep
    // The subject is not copied into the new room, or there would be two of it. One that runs over the edge has to go on there.
    let subject: Mask | undefined
    if (fill === 'photo' && !cut) {
      try { const found = await this.task('Continuing the photo', (signal) => run({ do: 'subject', img: this.copy() }, { signal })); if (!found || this.closed) return; if (!crosses(found, room)) subject = set(resized(found, iw, ih), 0) } catch { /* Without the model it is filled all the same. */ }
    }
    this.reframe('Add room', c, this.keep && set(resized(this.keep, iw, ih), 0), { k: this.lie.k * s, x: this.lie.x * s + x, y: this.lie.y * s + y })
    if (fill !== 'photo' || cut) return
    const before = this.at
    // Two pixels of the photo are drawn again as well, so no line shows where it ended.
    const inside = blank(iw, ih), T = 2
    for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) if ((room.top && j < T) || (room.bottom && j >= ih - T) || (room.left && i < T) || (room.right && i >= iw - T)) inside.d[j * iw + i] = 255
    await this.mend(set(inside, 255), 'fill', 'Continuing the photo', { along: true, keepOut: subject })
    if (this.closed) return
    // Filled and added are one step. When the filling was stopped, the empty room goes too.
    if (this.at > before) { this.steps.pop(); this.at--; this.tell() } else { this.go(before - 1); this.steps.length = this.at; this.tell() }
  }

  /** The photo in the size the masks have. */
  copy(): Pic { const { width, height, data } = this.mg.getImageData(0, 0, this.mw, this.mh); return { width, height, data } }

  /* Slow work */

  async task<T>(name: string, fn: (signal: AbortSignal, step: (share: number) => void) => Promise<T>): Promise<T | undefined> {
    if (this.busy) return
    const c = (this.stop = new AbortController())
    const began = performance.now()
    this.busy = { name }; this.tell()
    try { return await fn(c.signal, (x) => { const gone = (performance.now() - began) / 1000; this.busy = { name, share: x, left: gone > 4 && x > 0.02 ? (gone * (1 - x)) / x : undefined }; this.tell() }) } catch (e) { if (!c.signal.aborted && !stopped(e)) throw e } finally { this.busy = null; this.stop = null; if (!this.closed) this.tell() }
  }
  cancel(): void { this.stop?.abort() }

  subject(): Promise<Mask | undefined> { return this.task('Finding the subject', async (signal) => { const m = await run({ do: 'subject', img: this.copy() }, { signal }), s = share(m); return s < 0.003 || s > 0.997 ? blank(this.mw, this.mh) : m }) }
  /** For plain backdrops. Returns how much of the photo matched. */
  plainBackdrop(tolerance: number): number {
    const p = this.copy(), img = new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), part = clearBackdrop(img, tolerance)
    if (part < 0.005) return part
    const m = blank(this.mw, this.mh)
    for (let i = 0; i < m.d.length; i++) m.d[i] = p.data[i * 4 + 3] ? (img.data[i * 4 + 3] * 255) / p.data[i * 4 + 3] : 255
    this.setKeep(m, 'Remove plain backdrop', 'plain')
    return part
  }
  async edge(on: 'keep' | 'sel', how: 'feather' | 'grow' | 'smooth' | 'refine', px: number): Promise<void> {
    const mask = this[on]
    if (!mask) return
    const names = { feather: 'Soften edge', grow: px < 0 ? 'Shrink' : 'Expand', smooth: 'Smooth edge', refine: 'Refine edge' }, k = Math.max(this.mw, this.mh) / 1000
    const m = await this.task(names[how], (signal) => (how === 'refine' ? run({ do: 'refine', img: this.copy(), mask, px: px * k }, { signal }) : run({ do: 'edge', mask, how, px: px * k }, { signal })))
    if (m) { if (on === 'keep') this.setKeep(m, names[how]); else this.setSel(m, names[how]) }
  }
  /** Fills a place from the rest of the photo, or takes a spot away. */
  async mend(hole: Mask, how: 'heal' | 'fill', name: string, more: { along?: boolean; keepOut?: Mask } = {}): Promise<void> {
    const b = bounds(hole, 3)
    if (!b) return
    const q = this.w / this.mw, r = this.h / this.mh, big = Math.max(b.w * q, b.h * r), far = how === 'heal' ? big * 4 + 24 : Math.max(64, big * 1.3)
    const x = Math.max(0, Math.floor(b.x * q - far)), y = Math.max(0, Math.floor(b.y * r - far)), a: Area = { x, y, w: Math.min(this.w, Math.ceil((b.x + b.w) * q + far)) - x, h: Math.min(this.h, Math.ceil((b.y + b.h) * r + far)) - y }
    // A large hole is worked out on a smaller copy, or it would take minutes.
    const s = Math.min(1, Math.sqrt((how === 'heal' ? 3e6 : 9e5) / (a.w * a.h))), [c, g] = sheet(a.w * s, a.h * s)
    g.imageSmoothingQuality = 'high'; g.drawImage(this.work, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height)
    const img = g.getImageData(0, 0, c.width, c.height), mask = this.part(hole, a, c.width, c.height)
    const patch = await this.task(name, (signal, step) => run({ do: how, img: { width: img.width, height: img.height, data: img.data }, mask, along: more.along, keepOut: more.keepOut && this.part(more.keepOut, a, c.width, c.height) }, { signal, onProgress: step }))
    if (!patch || this.closed) return
    g.putImageData(new ImageData(new Uint8ClampedArray(patch.data), patch.area.w, patch.area.h), patch.area.x, patch.area.y)
    const was = this.read(a), full = s === 1 ? g.getImageData(0, 0, c.width, c.height) : (() => { const [, big] = sheet(a.w, a.h); big.imageSmoothingQuality = 'high'; big.drawImage(c, 0, 0, a.w, a.h); return big.getImageData(0, 0, a.w, a.h) })()
    if (s < 1) { const m = this.part(hole, a, a.w, a.h); for (let i = 0; i < m.d.length; i++) { const k = m.d[i] / 255; for (let j = 0; j < 4; j++) full.data[i * 4 + j] = was.data[i * 4 + j] + (full.data[i * 4 + j] - was.data[i * 4 + j]) * k } }
    this.write(a, full)
    this.pixelsDone(name)
  }
  /** Part of a mask, for a box of the photo drawn in some size. */
  private part(m: Mask, a: Area, w: number, h: number): Mask {
    const out = blank(w, h), q = this.mw / this.w, r = this.mh / this.h
    for (let y = 0; y < h; y++) {
      const v = clamp((a.y + ((y + 0.5) * a.h) / h) * r - 0.5, 0, m.h - 1), y0 = Math.floor(v), y1 = Math.min(m.h - 1, y0 + 1), ty = v - y0
      for (let x = 0; x < w; x++) { const u = clamp((a.x + ((x + 0.5) * a.w) / w) * q - 0.5, 0, m.w - 1), x0 = Math.floor(u), x1 = Math.min(m.w - 1, x0 + 1), tx = u - x0; out.d[y * w + x] = (m.d[y0 * m.w + x0] * (1 - tx) + m.d[y0 * m.w + x1] * tx) * (1 - ty) + (m.d[y1 * m.w + x0] * (1 - tx) + m.d[y1 * m.w + x1] * tx) * ty }
    }
    return out
  }

  /* What to do with a selection */

  select(m: Mask, name: string, how: How = this.set.how): void { this.setSel(combine(this.sel, m, how), name) }
  all(): void { this.setSel(blank(this.mw, this.mh, 255), 'Select all') }
  flip(): void { if (this.sel) this.setSel(invert(this.sel), 'Invert selection') }
  keepSel(only: boolean): void {
    if (!this.sel) return
    const s = only ? this.sel : invert(this.sel), d = new Uint8ClampedArray(s.d)
    if (this.keep) for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], this.keep.d[i])
    this.setKeep({ ...s, d }, only ? 'Keep only the selection' : 'Hide the selection')
  }
  toLayer(): void {
    if (!this.sel) return
    const d = new Uint8ClampedArray(this.sel.d)
    if (this.keep) for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], this.keep.d[i])
    this.push({ name: 'Copy to a new layer', layer: { ...this.sel, d } })
  }

  /** What was removed, on a layer of its own. */
  oldBackground(): void { if (this.keep) this.push({ name: 'Old background on a layer', layer: invert(this.keep) }) }

  /* Backgrounds */

  private async readyBacking(b: Backing): Promise<void> {
    if (b.type === 'image') {
      const { assetUrl, loadImageElement } = await import('@/services/assets'), url = await assetUrl(b.assetId)
      if (!url) return
      const img = await loadImageElement(url)
      if (this.backing === b) { this.behind = img; this.draw() }
    } else if (b.type === 'blur') {
      if (this.soft?.amount !== b.amount) { const c = await this.blurred(b.amount, 900).catch(() => null); if (!c) return; if (this.backing !== b) return; this.soft = { amount: b.amount, c } }
      this.behind = this.soft!.c; this.draw()
    }
  }
  /** The photo without its subject, out of focus. */
  async blurred(amount: number, edge: number): Promise<HTMLCanvasElement> {
    const k = Math.min(1, edge / Math.max(this.mw, this.mh)), [c, g] = sheet(this.mw * k, this.mh * k)
    g.drawImage(this.mini, 0, 0, c.width, c.height)
    const { data, width, height } = g.getImageData(0, 0, c.width, c.height), made = await run({ do: 'backdrop', img: { width, height, data }, mask: resized(this.keep ?? blank(this.mw, this.mh), width, height), amount })
    g.putImageData(new ImageData(new Uint8ClampedArray(made.data), width, height), 0, 0)
    return c
  }
  /** Draws the new background over a box. */
  paintBacking(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const b = this.backing
    if (b.type === 'color') { g.fillStyle = b.color; g.fillRect(x, y, w, h) }
    else if (b.type === 'gradient') { const a = (b.angle * Math.PI) / 180, dx = (Math.cos(a) * w) / 2, dy = (Math.sin(a) * h) / 2, p = g.createLinearGradient(x + w / 2 - dx, y + h / 2 - dy, x + w / 2 + dx, y + h / 2 + dy); for (const s of b.stops) p.addColorStop(clamp(s.offset, 0, 1), s.color); g.fillStyle = p; g.fillRect(x, y, w, h) }
    else if (this.behind) { const i = this.behind as HTMLImageElement | HTMLCanvasElement, iw = 'naturalWidth' in i ? i.naturalWidth : i.width, ih = 'naturalHeight' in i ? i.naturalHeight : i.height, k = Math.max(w / iw, h / ih); g.drawImage(i, (iw - w / k) / 2, (ih - h / k) / 2, w / k, h / k, x, y, w, h) }
  }

  /* Results */

  /** The finished photo in full size. */
  picture(): HTMLCanvasElement { return this.work }
  /** Some of it is clear, so it cannot be kept as a JPG. */
  seeThrough(): boolean { const { data } = this.mg.getImageData(0, 0, this.mw, this.mh); for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true; return false }
  /** A mask as a grey picture, for keeping. */
  grey(m: Mask): HTMLCanvasElement { const [c, g] = sheet(m.w, m.h), img = g.createImageData(m.w, m.h); for (let i = 0; i < m.d.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = m.d[i]; img.data[i * 4 + 3] = 255 } g.putImageData(img, 0, 0); return c }
  /** The photo cut out and on its new background, as one picture. */
  flat(): HTMLCanvasElement {
    const [c, g] = sheet(this.w, this.h)
    g.drawImage(this.work, 0, 0)
    if (this.keep) { g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(this.keepShade.c, 0, 0, this.w, this.h) }
    g.globalCompositeOperation = 'destination-over'; this.paintBacking(g, 0, 0, this.w, this.h)
    return c
  }

  /* Looking */

  attach(c: HTMLCanvasElement): () => void {
    this.host = c
    const size = () => { const d = devicePixelRatio || 1; c.width = Math.max(1, Math.round(c.clientWidth * d)); c.height = Math.max(1, Math.round(c.clientHeight * d)); if (this.fitted) this.fit(); this.draw() }, o = new ResizeObserver(size)
    o.observe(c); size()
    return () => { o.disconnect(); if (this.host === c) this.host = null }
  }
  fit(): void { const c = this.host; if (!c) return; const w = c.clientWidth, h = c.clientHeight, p = this.plan ?? NO_ROOM, W = this.w + p.left + p.right, H = this.h + p.top + p.bottom, k = Math.min((w - 48) / W, (h - 48) / H, 4); this.view = { k, x: (w - W * k) / 2 + p.left * k, y: (h - H * k) / 2 + p.top * k }; this.fitted = true; this.tell() }
  zoom(k: number, px?: number, py?: number): void {
    const c = this.host
    if (!c) return
    const x = px ?? c.clientWidth / 2, y = py ?? c.clientHeight / 2, next = clamp(k, 0.02, 16), v = this.view
    this.view = { k: next, x: x - ((x - v.x) / v.k) * next, y: y - ((y - v.y) / v.k) * next }; this.fitted = false; this.hold(); this.tell()
  }
  pan(dx: number, dy: number): void { this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy }; this.fitted = false; this.hold(); this.draw() }
  /** Some of the photo always stays in sight. */
  private hold(): void { const c = this.host!, v = this.view; v.x = clamp(v.x, 60 - this.w * v.k, c.clientWidth - 60); v.y = clamp(v.y, 60 - this.h * v.k, c.clientHeight - 60) }
  spot(e: { clientX: number; clientY: number }): Spot { const r = this.host!.getBoundingClientRect(); return [(e.clientX - r.left - this.view.x) / this.view.k, (e.clientY - r.top - this.view.y) / this.view.k] }

  draw(): void { if (!this.frame && !this.closed) this.frame = requestAnimationFrame(() => { this.frame = 0; this.stroke(); this.paint() }) }
  private paint(): void {
    const c = this.host, g = c?.getContext('2d')
    if (!c || !g) return
    const d = devicePixelRatio || 1, v = this.view, x = v.x * d, y = v.y * d, w = this.w * v.k * d, h = this.h * v.k * d, k = v.k * d
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height)
    if (this.plan) { const p = this.plan, px = x - p.left * k, py = y - p.top * k, pw = w + (p.left + p.right) * k, ph = h + (p.top + p.bottom) * k; g.fillStyle = 'rgba(113, 0, 214, 0.16)'; g.fillRect(px, py, pw, ph); g.setLineDash([6 * d, 5 * d]); g.strokeStyle = '#a000e8'; g.lineWidth = 1.5 * d; g.strokeRect(px, py, pw, ph); g.setLineDash([]) }
    const from = k <= (this.mw / this.w) * 1.05 ? this.mini : this.work
    if (this.comparing) { g.drawImage(this.original, x + this.lie.x * k, y + this.lie.y * k, this.original.naturalWidth * this.lie.k * k, this.original.naturalHeight * this.lie.k * k); return }
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip()
    g.translate(x, y); g.fillStyle = (this.squares ??= checks(g, 9 * d)); g.fillRect(0, 0, w, h); g.translate(-x, -y)
    this.paintBacking(g, x, y, w, h)
    const keeping = this.keep
    if (keeping && this.ghost) { g.globalAlpha = 0.28; g.drawImage(from, x, y, w, h); g.globalAlpha = 1 }
    if (!keeping) g.drawImage(from, x, y, w, h)
    else {
      const [l, lg] = this.layerC
      if (l.width !== c.width || l.height !== c.height) { l.width = c.width; l.height = c.height } else lg.clearRect(0, 0, l.width, l.height)
      lg.globalCompositeOperation = 'source-over'; lg.drawImage(from, x, y, w, h)
      lg.globalCompositeOperation = 'destination-in'; lg.drawImage(this.keepShade.c, x, y, w, h)
      g.drawImage(l, 0, 0)
    }
    if (this.hole) { g.globalAlpha = 0.55; g.drawImage(this.holeShade.c, x, y, w, h); g.globalAlpha = 1 }
    if (this.sel) {
      const [l, lg] = this.layerC
      if (l.width !== c.width || l.height !== c.height) { l.width = c.width; l.height = c.height } else { lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, l.width, l.height) }
      lg.globalCompositeOperation = 'source-over'; lg.fillStyle = 'rgba(40, 0, 90, 0.5)'; lg.fillRect(x, y, w, h)
      lg.globalCompositeOperation = 'destination-out'; lg.drawImage(this.selShade.c, x, y, w, h)
      g.drawImage(l, 0, 0)
    }
    g.restore()
    if (this.sel && this.rim) { const q = (this.w / this.mw) * k; g.setTransform(q, 0, 0, q, x, y); g.lineJoin = 'round'; g.strokeStyle = '#1b1226'; g.lineWidth = (3 * d) / q; g.stroke(this.rim); g.strokeStyle = '#ffffff'; g.lineWidth = (1.4 * d) / q; g.stroke(this.rim); g.setTransform(1, 0, 0, 1, 0, 0) }
    const way = this.outline()
    if (way) { g.setTransform(k, 0, 0, k, x, y); g.strokeStyle = '#1b1226'; g.lineWidth = (3 * d) / k; g.stroke(way); g.strokeStyle = '#ffffff'; g.lineWidth = (1.4 * d) / k; g.stroke(way); g.setTransform(1, 0, 0, 1, 0, 0) }
    const ring = (px: number, py: number, r: number) => { for (const [col, lw] of [['#1b1226', 3], ['#ffffff', 1.4]] as const) { g.beginPath(); g.arc(x + px * k, y + py * k, Math.max(2, r * k), 0, Math.PI * 2); g.strokeStyle = col; g.lineWidth = lw * d; g.stroke() } }
    if (this.hover && isBrush(this.set.tool) && !this.busy) ring(this.hover[0], this.hover[1], this.px / 2)
    if (this.set.tool === 'clone' && this.source) { const off = this.offset, p: Spot = this.painting && this.hover && off ? [this.hover[0] + off[0], this.hover[1] + off[1]] : this.source, px = x + p[0] * k, py = y + p[1] * k; for (const [col, lw] of [['#1b1226', 3.4], ['#ffffff', 1.6]] as const) { g.beginPath(); g.moveTo(px - 9 * d, py); g.lineTo(px + 9 * d, py); g.moveTo(px, py - 9 * d); g.lineTo(px, py + 9 * d); g.strokeStyle = col; g.lineWidth = lw * d; g.stroke() } }
  }

  /* Hands on the photo */

  private hover: Spot | null = null
  /** The places a shape goes through, in pixels of the photo. */
  private trail: Spot[] = []
  private how: How = 'new'
  private painting = false
  private queue: Spot[] = []
  private last: Spot | null = null
  private cover: Mask | null = null
  private hole: Mask | null = null
  private base: Mask | null = null
  private live: Mask | null = null
  private offset: Spot | null = null
  /** Across the brush, in pixels of the photo. */
  get px(): number { return Math.max(2, (Math.max(this.w, this.h) * this.set.size) / 1000) }
  get drawing(): boolean { return this.painting || this.trail.length > 0 }

  point(p: Spot | null): void { this.hover = p; if (this.trail.length || isBrush(this.set.tool)) this.draw() }
  /** Leaves a shape or stroke that is not finished. */
  drop(): void {
    this.trail = []
    if (this.painting) { this.painting = false; this.queue = []; this.last = null; for (const b of this.saved?.values() ?? []) { this.g.putImageData(b.d, b.x, b.y); this.small({ x: b.x, y: b.y, w: b.d.width, h: b.d.height }) } this.saved = null; this.cover = this.hole = null; if (this.live) { this.live = null; if (this.set.tool === 'paint') this.showSel(this.undoTo); else this.showKeep(this.undoTo) } }
    this.draw()
  }

  down(p: Spot, e: { shiftKey: boolean; altKey: boolean }): void {
    const t = this.set.tool
    if (this.busy || t === 'hand') return
    this.how = e.altKey ? 'subtract' : e.shiftKey ? 'add' : this.set.how
    if (t === 'clone' && (e.altKey || !this.source)) { this.source = p; this.offset = null; return this.tell() }
    if (t === 'colour') return void this.pickColour(p)
    if (t === 'polygon') {
      const first = this.trail[0]
      if (this.trail.length > 2 && Math.hypot(p[0] - first[0], p[1] - first[1]) * this.view.k < 12) return this.closeShape()
      this.trail.push(p); return this.tell()
    }
    if (!isBrush(t)) { this.trail = [p]; return this.draw() }
    this.painting = true; this.last = null
    // A brush builds a selection up stroke by stroke, so a new stroke does not replace the last one.
    if (t === 'paint') { this.undoTo = this.sel; this.base = this.sel ?? blank(this.mw, this.mh, this.how === 'subtract' ? 255 : 0); this.live = { ...this.base, d: this.base.d.slice() }; this.sel = this.live; this.rim = null; this.selShade.put(this.live) }
    else if (t === 'restore' || t === 'erase') { this.undoTo = this.keep; this.base = this.keep ?? blank(this.mw, this.mh, 255); this.live = { ...this.base, d: this.base.d.slice() }; this.keep = this.live; this.keepShade.put(this.live) }
    else if (t === 'heal' || t === 'remove') { this.hole = blank(this.mw, this.mh); this.holeShade.put(this.hole) }
    // One copied place keeps its distance over several strokes, so a larger area can be built up.
    else if (t === 'clone') this.offset ??= [Math.round(this.source![0] - p[0]), Math.round(this.source![1] - p[1])]
    const small = this.live || this.hole
    this.cover = small ? blank(this.mw, this.mh) : blank(this.w, this.h)
    this.queue.push(p); this.draw()
  }
  /** What a brush stroke on a mask started from. */
  private undoTo: Mask | null = null
  move(p: Spot): void {
    this.hover = p
    if (this.painting) this.queue.push(p)
    else if (this.trail.length && this.set.tool !== 'polygon') { if (this.set.tool === 'lasso') { const l = this.trail.at(-1)!; if (Math.hypot(p[0] - l[0], p[1] - l[1]) * this.view.k > 1.5) this.trail.push(p) } else this.trail[1] = p }
    this.draw()
  }
  async up(): Promise<void> {
    if (this.painting) {
      this.stroke(); this.painting = false; this.queue = []; this.last = null; this.cover = null
      const t = this.set.tool, { live, hole } = this
      this.live = null
      if (t === 'paint') { this.sel = this.undoTo; return this.setSel(live, 'Select with the brush') }
      if (t === 'restore' || t === 'erase') { this.keep = this.undoTo; return this.setKeep(live, NAMES[t]) }
      if (hole) { try { await this.mend(hole, t === 'heal' ? 'heal' : 'fill', NAMES[t as 'heal']) } finally { this.hole = null; this.draw() } return }
      return this.pixelsDone(NAMES[t as Brush])
    }
    if (this.trail.length && this.set.tool !== 'polygon') this.closeShape()
  }
  /** Ends a shape and makes it the selection. */
  closeShape(): void {
    const t = this.trail, tool = this.set.tool, big = tool === 'polygon' ? t.length > 2 : tool === 'lasso' ? t.length > 3 : t.length > 1 && Math.abs(t[1][0] - t[0][0]) * this.view.k > 3 && Math.abs(t[1][1] - t[0][1]) * this.view.k > 3
    const way = big ? this.outline(true) : null
    this.trail = []
    // A click beside a selection lets go of it.
    if (!way) { if (this.how === 'new') this.setSel(null, 'Clear selection'); return this.draw() }
    const [c, g] = sheet(this.mw, this.mh)
    g.scale(this.mw / this.w, this.mh / this.h); g.fill(way)
    const d = g.getImageData(0, 0, c.width, c.height).data, m = blank(this.mw, this.mh)
    for (let i = 0; i < m.d.length; i++) m.d[i] = d[i * 4 + 3]
    this.select(m, `Select: ${NAMES[tool as 'rect'].toLowerCase()}`, this.how)
  }
  private outline(closed = false): Path2D | null {
    const t = this.trail, tool = this.set.tool
    if (!t.length || !NEEDS_SELECTION.has(tool)) return null
    const p = new Path2D()
    if (tool === 'rect' || tool === 'ellipse') { if (!t[1]) return null; const x = Math.min(t[0][0], t[1][0]), y = Math.min(t[0][1], t[1][1]), w = Math.abs(t[1][0] - t[0][0]), h = Math.abs(t[1][1] - t[0][1]); if (tool === 'rect') p.rect(x, y, w, h); else p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); return p }
    t.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)))
    if (closed) p.closePath(); else if (tool === 'polygon' && this.hover) p.lineTo(...this.hover)
    return p
  }
  private async pickColour([x, y]: Spot): Promise<void> {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const { tolerance, joined } = this.set, how = this.how, m = await this.task('Selecting the colour', (signal) => run({ do: 'colour', img: this.copy(), x: (x * this.mw) / this.w, y: (y * this.mh) / this.h, tolerance: tolerance / 100, joined }, { signal }))
    if (m) this.select(m, 'Select by colour', how)
  }

  /** Works through what the brush passed since the last picture on screen. */
  private stroke(): void {
    const pts = this.queue, cover = this.cover
    if (!this.painting || !pts.length || !cover) return
    this.queue = []
    const q = cover.w / this.w, r = Math.max(0.7, (this.px / 2) * q), hard = 1 - this.set.soft / 100
    let l = Infinity, t = Infinity, R = -Infinity, B = -Infinity
    for (const p of pts) {
      const from = this.last ?? p, far = Math.hypot(p[0] - from[0], p[1] - from[1]) * q, n = Math.max(1, Math.ceil(far / Math.max(0.5, r * 0.2)))
      for (let i = this.last ? 1 : n; i <= n; i++) {
        const cx = (from[0] + ((p[0] - from[0]) * i) / n) * q, cy = (from[1] + ((p[1] - from[1]) * i) / n) * q
        stamp(cover, cx, cy, r, hard)
        l = Math.min(l, cx - r); t = Math.min(t, cy - r); R = Math.max(R, cx + r); B = Math.max(B, cy + r)
      }
      this.last = p
    }
    const a = meet({ x: Math.floor(l) - 1, y: Math.floor(t) - 1, w: Math.ceil(R - l) + 3, h: Math.ceil(B - t) + 3 }, { x: 0, y: 0, w: cover.w, h: cover.h })
    if (!a) return
    const k = this.set.strength / 100, tool = this.set.tool
    const m = this.live ?? this.hole
    if (m) {
      const base = this.base, less = tool === 'erase' || (tool === 'paint' && this.how === 'subtract')
      for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) { const i = y * m.w + x, v = cover.d[i] * (this.hole ? 1 : k); m.d[i] = this.hole ? v : less ? Math.min(base!.d[i], 255 - v) : Math.max(base!.d[i], v) }
      return (this.hole ? this.holeShade : tool === 'paint' ? this.selShade : this.keepShade).put(m, a)
    }
    this.brushed(a, k)
  }
  private brushed(a: Area, k: number): void {
    const tool = this.set.tool as Brush | 'clone', cover = this.cover!
    let now: ImageData, made: Uint8ClampedArray, box = a
    if (tool === 'clone') {
      const [dx, dy] = this.offset!, s = meet({ ...a, x: a.x + dx, y: a.y + dy }, this.whole())
      if (!s) return
      box = { x: s.x - dx, y: s.y - dy, w: s.w, h: s.h }; made = this.was(s).data; now = this.was(box)
    } else {
      // Brushes that look at the surroundings get them too, or the edge of each box would show.
      const edge = Math.ceil(this.px * 0.36) + 4, wide = meet({ x: a.x - edge, y: a.y - edge, w: a.w + edge * 2, h: a.h + edge * 2 }, this.whole())!, pic = this.was(wide), at = { x: a.x - wide.x, y: a.y - wide.y, w: a.w, h: a.h }
      made = touched(pic, at, tool, { size: this.px }); now = new ImageData(new Uint8ClampedArray(cutPic(pic, at).data), a.w, a.h)
    }
    const c = cutMask(cover, box)
    for (let i = 0; i < c.d.length; i++) { const s = (c.d[i] / 255) * k; if (s) for (let j = 0; j < 4; j++) now.data[i * 4 + j] += (made[i * 4 + j] - now.data[i * 4 + j]) * s }
    this.write(box, now)
  }

  close(): void { this.closed = true; this.cancel(); cancelAnimationFrame(this.frame); this.heard.clear(); for (const c of [this.work, this.mini, this.layerC[0], this.keepShade.c, this.selShade.c, this.holeShade.c]) c.width = c.height = 1; this.steps = [] }
}

/** One round touch of the brush. Going over a place again never makes it stronger within a stroke. */
export function stamp(m: Mask, cx: number, cy: number, r: number, hard: number): void {
  const core = r * clamp(hard, 0, 0.98), x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(m.w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(m.h - 1, Math.ceil(cy + r))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
    if (d >= r) continue
    const t = d <= core ? 1 : (r - d) / (r - core), v = t * t * (3 - 2 * t) * 255, i = y * m.w + x
    if (v > m.d[i]) m.d[i] = v
  }
}

/** The line around a selection, along the edges of its pixels. */
export function edgeOf(m: Mask): Path2D {
  const p = new Path2D(), { w, h, d } = m, k = Math.max(1, Math.ceil(Math.max(w, h) / 900)), sw = Math.ceil(w / k), sh = Math.ceil(h / k), on = (x: number, y: number) => x >= 0 && y >= 0 && x < sw && y < sh && d[Math.min(h - 1, y * k + (k >> 1)) * w + Math.min(w - 1, x * k + (k >> 1))] > 127
  const ex = (v: number) => Math.min(w, v * k), ey = (v: number) => Math.min(h, v * k)
  for (let y = 0; y <= sh; y++) for (let x = 0; x < sw; x++) if (on(x, y) !== on(x, y - 1)) { const s = x; while (x < sw && on(x, y) !== on(x, y - 1)) x++; p.moveTo(ex(s), ey(y)); p.lineTo(ex(x), ey(y)) }
  for (let x = 0; x <= sw; x++) for (let y = 0; y < sh; y++) if (on(x, y) !== on(x - 1, y)) { const s = y; while (y < sh && on(x, y) !== on(x - 1, y)) y++; p.moveTo(ex(x), ey(s)); p.lineTo(ex(x), ey(y)) }
  return p
}
