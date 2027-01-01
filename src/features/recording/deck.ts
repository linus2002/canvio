import { show, Slides, visible } from '@/features/presentations/slides'
import { loadDesignFonts } from '@/services/fonts'
import { onOneSize } from '@/features/templates/fit'
import { readProject, useLibrary } from '@/stores/library'
import type { PageDoc } from '@/types'

/* Slides as something to record. They are drawn here, so no window has to be shared and nothing else can get into the picture. */

/** When a slide came on screen, in seconds on the clock of the recording. */
export interface Mark { at: number; page: string; name: string }
const STANDING = 250

export class Deck {
  readonly stream: MediaStream
  readonly canvas = document.createElement('canvas')
  private view = document.createElement('canvas')
  private set: Slides
  private on: number | null = null
  private end: (() => void) | null = null
  private timer: ReturnType<typeof setInterval>
  at: number
  /** `seen` hears about a slide at the moment it is drawn for the first time. */
  constructor(readonly id: string, readonly title: string, readonly pages: PageDoc[], readonly width: number, readonly height: number, edge: number, fps: number, start: number, private seen: (i: number) => void) {
    const k = Math.min(edge, 2560) / Math.max(width, height), even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2)
    this.canvas.width = even(width)
    this.canvas.height = even(height)
    this.paint()
    this.set = new Slides(pages, width, height, k)
    this.stream = this.canvas.captureStream(fps)
    // A canvas that nobody draws on sends no pictures. Repeating it now and then keeps the recording readable everywhere.
    this.timer = setInterval(() => this.paint(), STANDING)
    this.at = Math.max(0, Math.min(pages.length - 1, start))
    this.turn()
  }
  private paint = () => {
    const g = this.canvas.getContext('2d', { alpha: false })!
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, this.canvas.width, this.canvas.height)
    if (this.view.width) g.drawImage(this.view, 0, 0, this.canvas.width, this.canvas.height)
  }
  private turn(fresh = false): Promise<void> {
    this.end?.()
    const to = this.at
    return new Promise((done) => {
      this.end = show({
        set: this.set, canvas: this.view, pages: this.pages, from: fresh ? null : this.on, to,
        // Nothing moves in a window that is out of sight, so the slide is shown whole.
        still: document.hidden, onShow: () => { this.on = to; this.seen(to); done() }, onFrame: this.paint,
      })
    })
  }
  go(i: number): boolean {
    const to = Math.max(0, Math.min(this.pages.length - 1, i))
    if (to === this.at) return false
    this.at = to
    void this.turn()
    return true
  }
  /** Plays the slide from its first moment, without a transition. */
  again(): Promise<void> { return this.turn(true) }
  close(): void { clearInterval(this.timer); this.end?.(); this.set.dispose(); this.stream.getTracks().forEach((t) => t.stop()) }
}

/** Reads a presentation the way it is shown: without hidden pages, all of one size. */
export async function readDeck(id: string): Promise<{ title: string; pages: PageDoc[]; width: number; height: number } | null> {
  const meta = useLibrary.getState().designs.find((d) => d.id === id && !d.trashedAt), content = meta && (await readProject(id))
  if (!meta || !content?.pages.length) return null
  await loadDesignFonts()
  const { width, height, title } = meta, pages = visible(content.pages)
  return { title, width, height, pages: await onOneSize(pages, { width, height }).catch(() => pages.map((p) => ({ ...p, size: undefined }))) }
}
