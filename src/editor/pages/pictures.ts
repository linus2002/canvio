import { renderPage } from '@/editor/canvas/render'
import type { PageDoc } from '@/types'
import type { Size } from './layout'

interface Entry { bleed: number; objects: PageDoc['objects']; background: PageDoc['background']; w: number; h: number; scale: number; image: HTMLCanvasElement | null; used: number }
export interface Want { page: PageDoc; size: Size; scale: number; /** How far the background runs past a page that is made for printing. */ bleed?: number }

/** All pictures together stay below this many pixels, about 190 MB. */
const BUDGET = 48_000_000
const LARGEST = 9_000_000

/** A page is drawn at the size it has on screen, within reason. */
export const pictureScale = (s: Size, scale: number): number => Math.min(scale, Math.sqrt(LARGEST / (s.width * s.height)), 8000 / Math.max(s.width, s.height))

/**
 * Pictures of the pages that are not being edited. Only one page is live on the canvas; the others
 * are drawn once, off screen and one at a time, and stay as they are until something on them changes.
 */
export class PagePictures {
  private made = new Map<string, Entry>()
  private wanted: Want[] = []
  private working = false
  private closed = false
  private clock = 0
  /** How many pages were drawn, for tests that check pages are not drawn for nothing. */
  drawn = 0

  constructor(private ready: () => void, private calm: () => boolean) {}

  /** The latest picture of a page. It may be a moment old while a new one is on its way. */
  get(id: string): HTMLCanvasElement | null {
    const e = this.made.get(id)
    if (e) e.used = ++this.clock
    return e?.image ?? null
  }

  private fresh({ page, size, scale, bleed = 0 }: Want): boolean {
    const e = this.made.get(page.id), need = pictureScale(size, scale)
    return !!e && e.objects === page.objects && e.background === page.background && e.w === size.width && e.h === size.height && e.bleed === bleed && (!e.image || (e.scale >= need * 0.8 && e.scale <= need * 3))
  }

  put(page: PageDoc, size: Size, image: HTMLCanvasElement | null, scale: number, bleed = 0): void {
    this.made.set(page.id, { bleed, objects: page.objects, background: page.background, w: size.width, h: size.height, scale, image, used: ++this.clock })
    this.trim()
  }

  /** Says which pages are needed now, the most important first. */
  want(list: Want[]): void {
    this.wanted = list
    if (!this.working) void this.work()
  }

  private async work(): Promise<void> {
    this.working = true
    try {
      for (;;) {
        await new Promise((r) => setTimeout(r, 12))
        // Dragging and playing come first.
        while (!this.closed && !this.calm()) await new Promise((r) => setTimeout(r, 120))
        const next = this.wanted.find((w) => !this.fresh(w))
        if (!next || this.closed) return
        const { page, size, bleed = 0 } = next, scale = pictureScale(size, next.scale)
        let image: HTMLCanvasElement | null = null
        try { image = await renderPage(page, size.width, size.height, scale, false, { bleed }); this.drawn++ } catch { /* Shown as blank paper; the next change tries again. */ }
        if (this.closed) return
        this.put(page, size, image ?? this.made.get(page.id)?.image ?? null, scale, bleed)
        this.ready()
      }
    } finally { this.working = false }
  }

  private trim(): void {
    const px = (e: Entry) => (e.image ? e.image.width * e.image.height : 0)
    let total = 0
    for (const e of this.made.values()) total += px(e)
    if (total <= BUDGET) return
    const keep = new Set(this.wanted.map((w) => w.page.id))
    for (const [id, e] of [...this.made].sort((a, b) => a[1].used - b[1].used)) {
      if (total <= BUDGET) return
      if (keep.has(id) && this.made.size - keep.size > 0) continue
      total -= px(e)
      this.made.delete(id)
    }
  }

  /** For media that arrived after the pages were drawn. */
  clear(): void { for (const e of this.made.values()) e.scale = 0 }
  close(): void { this.closed = true; this.wanted = []; this.made.clear() }
}
