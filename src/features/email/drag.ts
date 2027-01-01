import { mayGo, isSection, listAt, type Spot } from './model'
import type { EmailBlock } from '@/types'

/* Dragging over the email. What is dragged is kept here, because a browser only tells it once it is dropped. */

export type Dragged = { kind: 'new'; section: boolean; make: () => EmailBlock } | { kind: 'move'; block: EmailBlock }
let now: Dragged | null = null
export const dragged = (): Dragged | null => now
export const dragStart = (d: Dragged) => (e: React.DragEvent): void => {
  now = d
  e.dataTransfer.setData('text/plain', '')
  e.dataTransfer.effectAllowed = 'copyMove'
}
export const dragEnd = (): void => { now = null }

export interface Line { x: number; y: number; w: number }
export interface Target { spot: Spot; line: Line }
/** Where a drop at this point would put something, and where to draw the line for it. */
export function targetAt(canvas: HTMLElement, blocks: EmailBlock[], y: number, over: Element | null, section: boolean): Target {
  const box = canvas.getBoundingClientRect(), rectOf = (id: string) => canvas.querySelector(`[data-block="${id}"]`)?.getBoundingClientRect()
  const pick = (list: EmailBlock[], parent: string | null, col: number, area: DOMRect): Target => {
    let index = list.length, at = list.length ? 0 : area.top + area.height / 2
    for (let i = 0; i < list.length; i++) {
      const r = rectOf(list[i].id)
      if (!r) continue
      if (y < r.top + r.height / 2) { index = i; at = r.top; break }
      at = r.bottom
    }
    return { spot: { parent, col, index }, line: { x: area.left - box.left, y: at - box.top, w: area.width } }
  }
  const zone = section ? null : over?.closest<HTMLElement>('[data-col]')
  if (zone && canvas.contains(zone)) {
    const [id, n] = zone.dataset.col!.split(':'), whole = rectOf(id)
    // The very edge of a section means before or after it.
    if (!whole || (y > whole.top + 7 && y < whole.bottom - 7)) return pick(listAt(blocks, { parent: id, col: Number(n) }), id, Number(n), zone.getBoundingClientRect())
  }
  return pick(blocks, null, 0, box)
}
export const fits = (d: Dragged, t: Target): boolean => d.kind === 'new' ? !(t.spot.parent && d.section) : mayGo(d.block, t.spot) && t.spot.parent !== d.block.id
export const isSectionDrag = (d: Dragged | null): boolean => !!d && (d.kind === 'new' ? d.section : isSection(d.block))
