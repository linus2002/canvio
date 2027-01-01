import type { PageDoc } from '@/types'

/* Where every page of a design is when they stand one below another. Pure numbers, so it can be tested. */

export interface Size { width: number; height: number }
/** A page's place in screen pixels: from the middle line of the document, and from its top. */
export interface Slot { id: string; index: number; left: number; top: number; width: number; height: number }
export interface Room { w: number; h: number; inset: number }

/** Space between two pages. It does not zoom, so the toolbar of a page always has room. */
export const GAP = 68
/** Space kept above and below the document. */
export const TOP = 56, BOTTOM = 32
const SIDE = 44

/** A page keeps the size of the design unless it was given its own. */
export const sizeOf = (page: Pick<PageDoc, 'size'> | undefined, base: Size): Size => page?.size ?? { width: base.width, height: base.height }

export function layOut(pages: PageDoc[], base: Size, zoom: number): Slot[] {
  let top = 0
  return pages.map((p, index) => {
    const s = sizeOf(p, base), width = s.width * zoom, height = s.height * zoom
    const slot = { id: p.id, index, left: -width / 2, top, width, height }
    top += height + GAP
    return slot
  })
}

const end = (slots: Slot[]): number => { const l = slots[slots.length - 1]; return l ? l.top + l.height : 0 }

/** How far the document can be scrolled: the places its middle line and its top may have on screen. */
export function bounds(slots: Slot[], room: Room): { minX: number; maxX: number; minY: number; maxY: number } {
  const w = room.w - room.inset, h = room.h - room.inset
  const wide = Math.max(0, ...slots.map((s) => s.width)), tall = end(slots)
  const x = room.inset + w / 2
  const across = wide + SIDE * 2 <= w ? [x, x] : [room.w - wide / 2 - SIDE, room.inset + wide / 2 + SIDE]
  const down = tall + TOP + BOTTOM <= h ? [1, 1].map(() => room.inset + Math.max(TOP, (h - tall) / 2)) : [room.h - BOTTOM - tall, room.inset + TOP]
  return { minX: across[0], maxX: across[1], minY: down[0], maxY: down[1] }
}

/** The place of the document's top that shows a page well: in the middle, or from its top when it is taller than the screen. */
export function placeFor(slot: Slot, slots: Slot[], room: Room): number {
  const h = room.h - room.inset, b = bounds(slots, room)
  const y = room.inset + Math.max(TOP, (h - slot.height) / 2) - slot.top
  return Math.min(b.maxY, Math.max(b.minY, y))
}

/** How much of a page can be seen, out of what could be at this zoom. */
export const share = (s: Slot, y: number, room: Room): number =>
  Math.max(0, Math.min(room.h, y + s.top + s.height) - Math.max(room.inset, y + s.top)) / Math.max(1, Math.min(s.height, room.h - room.inset))

/**
 * The page the reader is on. The present one keeps that role while most of it can be seen, so small
 * movements do not flip between two pages.
 */
export function seenPage(slots: Slot[], y: number, room: Room, present: string): string {
  const now = slots.find((s) => s.id === present)
  if (now && share(now, y, room) >= 0.6) return present
  const middle = room.inset + (room.h - room.inset) / 2
  let best = now ?? slots[0], score = -Infinity
  for (const s of slots) {
    const part = share(s, y, room)
    if (!part) continue
    const value = part - Math.abs(y + s.top + s.height / 2 - middle) / (room.h * 2)
    if (value > score) { score = value; best = s }
  }
  return best?.id ?? present
}

/** Pages that can be seen, or nearly, from the one closest to the middle outwards. */
export function nearby(slots: Slot[], y: number, room: Room, margin = 0): Slot[] {
  const middle = room.h / 2, far = (s: Slot) => Math.abs(y + s.top + s.height / 2 - middle)
  return slots.filter((s) => y + s.top < room.h + margin && y + s.top + s.height > -margin).sort((a, b) => far(a) - far(b))
}

/** The page at a point on screen. */
export function slotAt(slots: Slot[], origin: { x: number; y: number }, x: number, y: number): Slot | undefined {
  return slots.find((s) => x >= origin.x + s.left && x <= origin.x + s.left + s.width && y >= origin.y + s.top && y <= origin.y + s.top + s.height)
}
/** The page at a point, or the closest one above or below it. */
export function slotNear(slots: Slot[], originY: number, y: number): Slot {
  return slots.reduce((a, b) => (gapTo(b, originY, y) < gapTo(a, originY, y) ? b : a))
}
const gapTo = (s: Slot, oy: number, y: number) => Math.max(0, oy + s.top - y, y - (oy + s.top + s.height))

/* Names. A page nobody has named is called by its place, wherever it is moved. */

const AUTO = /^page \d+( copy)*$/i
export const pageTitle = (p: Pick<PageDoc, 'name'>): string => (AUTO.test(p.name.trim()) ? '' : p.name.trim())
export const pageLabel = (p: Pick<PageDoc, 'name'>, index: number): string => { const t = pageTitle(p); return t ? `Page ${index + 1}, ${t}` : `Page ${index + 1}` }
/** For lists and file names, where the title alone says enough. */
export const pageName = (p: Pick<PageDoc, 'name'>, index: number): string => pageTitle(p) || `Page ${index + 1}`
