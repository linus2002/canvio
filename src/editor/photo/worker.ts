import { byColour, feather, grow, refine, resized, smoothEdge, type Mask, type Pic } from './masks'
import { enlarge, findSubject, setCard } from './models'
import { fill, heal, softBackdrop, type Patch } from './retouch'

/* The slow work, away from the page so that stays quick. */

export type Job =
  | { do: 'subject'; img: Pic }
  | { do: 'colour'; img: Pic; x: number; y: number; tolerance: number; joined: boolean }
  | { do: 'edge'; mask: Mask; how: 'feather' | 'grow' | 'smooth'; px: number }
  | { do: 'refine'; img: Pic; mask: Mask; px: number }
  | { do: 'heal' | 'fill'; img: Pic; mask: Mask; /** For room around a photo. */ along?: boolean; keepOut?: Mask }
  | { do: 'backdrop'; img: Pic; mask: Mask; amount: number }
  | { do: 'enlarge'; img: Pic; times: 2 | 4 }
export type Made<J extends Job> = J['do'] extends 'heal' | 'fill' ? Patch | null : J['do'] extends 'backdrop' | 'enlarge' ? Pic : Mask

async function work(j: Job, step: (share: number) => void): Promise<Mask | Pic | Patch | null> {
  switch (j.do) {
    case 'subject': { const m = await findSubject(j.img), { width, height } = j.img; return refine(j.img, resized(m, width, height), Math.max(4, Math.max(width, height) * 0.012)) }
    case 'colour': return byColour(j.img, j.x, j.y, j.tolerance, j.joined)
    case 'edge': return j.how === 'feather' ? feather(j.mask, j.px) : j.how === 'grow' ? grow(j.mask, j.px) : smoothEdge(j.mask, j.px)
    case 'refine': return refine(j.img, j.mask, j.px)
    case 'heal': return heal(j.img, j.mask)
    case 'fill': return fill(j.img, j.mask, step, j.along, j.keepOut)
    case 'backdrop': return softBackdrop(j.img, j.mask, j.amount)
    case 'enlarge': return enlarge(j.img, j.times, step)
  }
}
const scope = self as unknown as { onmessage: (e: MessageEvent<{ id: number; job: Job; noCard: boolean }>) => void; postMessage(m: unknown, move?: Transferable[]): void }
setCard({ lost: () => scope.postMessage({ lost: true }) })
scope.onmessage = async ({ data: { id, job, noCard } }) => {
  if (noCard) setCard({ off: true })
  try {
    let last = 0
    const made = await work(job, (share) => { if (share - last > 0.01 || share >= 1) { last = share; scope.postMessage({ id, share }) } })
    const bytes = made && ('d' in made ? made.d : made.data)
    scope.postMessage({ id, made }, bytes ? [bytes.buffer as ArrayBuffer] : [])
  } catch (e) { scope.postMessage({ id, error: e instanceof Error ? e.message : String(e) }) }
}
