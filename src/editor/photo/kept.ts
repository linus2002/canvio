import { loadImageElement } from '@/services/assets'
import { local } from '@/services/storage'
import { canvasToBlob } from '@/utils'
import type { Backing, Lab, Lie } from './lab'
import { blank, type Mask } from './masks'

/* Work in the photo workspace is not in the design until Done. Until then the last state of it is kept in this browser,
   so a closed tab or a flat battery costs a second of work and not the retouching. */

interface About { design: string; object: string; asset: string; cut?: string; name: string }
/** The pictures sit on the record itself, because that is where the storage looks for files. */
interface Kept extends About { id: string; at: number; tab: string; lie: Lie; backing?: Backing; recut: boolean; picture?: Blob; keep?: Blob; layers: number; [layer: `layer${number}`]: Blob }
export interface Earlier { picture?: HTMLCanvasElement; lie: Lie; /** Left out when what stays of the photo was not changed. */ keep?: Mask | null; backing?: Backing; layers: Mask[] }

const KEY = 'photo:', MONTH = 30 * 86400e3, PAUSE = 1200
const canvasOf = async (b: Blob): Promise<HTMLCanvasElement> => {
  const url = URL.createObjectURL(b)
  try {
    const img = await loadImageElement(url), c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0)
    return c
  } finally { URL.revokeObjectURL(url) }
}
const maskOf = async (b: Blob): Promise<Mask> => { const c = await canvasOf(b), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, m = blank(c.width, c.height); for (let i = 0; i < m.d.length; i++) m.d[i] = d[i * 4]; return m }

const forget = (design: string): Promise<void> => local.remove('settings', KEY + design)

/** Keeps the work on a photo while it goes on. Call what it returns when the work is over: `true` forgets what was kept. */
export function keepWork(lab: Lab, about: About, tab: () => string): (over: boolean) => void {
  let heard = lab.edits, timer: ReturnType<typeof setTimeout> | undefined, painted = -1, picture: Blob | undefined, ended = false, line = Promise.resolve()
  const save = async (): Promise<void> => {
    if (ended) return
    if (lab.busy) return later()
    if (!lab.changed) return forget(about.design)
    // Everything is read at once; only then does the slow part begin.
    const k: Kept = { ...about, id: KEY + about.design, at: Date.now(), tab: tab(), lie: lab.lie, backing: lab.rebacked ? lab.backing : undefined, recut: lab.recut, layers: lab.layers.length }
    const masks: [`layer${number}` | 'keep', Promise<Blob>][] = lab.layers.map((m, i) => [`layer${i}`, canvasToBlob(lab.grey(m))])
    if (lab.recut && lab.keep) masks.push(['keep', canvasToBlob(lab.grey(lab.keep))])
    const at = lab.paints
    if (!lab.repainted) picture = undefined
    else if (painted !== at || !picture) { picture = await canvasToBlob(lab.picture(), lab.seeThrough() ? 'image/png' : 'image/jpeg', 0.98); painted = at }
    for (const [name, b] of masks) k[name as 'keep'] = await b
    if (!ended) await local.put('settings', { ...k, picture })
  }
  // A browser without room for it still has the work itself on the screen, and asks before the tab is closed.
  const now = () => { clearTimeout(timer); timer = undefined; line = line.then(save).catch(() => undefined) }
  const later = () => { clearTimeout(timer); timer = setTimeout(now, PAUSE) }
  const off = lab.subscribe(() => { if (lab.edits !== heard) { heard = lab.edits; later() } })
  const away = () => { if (timer && document.hidden) now() }
  document.addEventListener('visibilitychange', away)
  return (over) => {
    if (ended) return
    ended = true
    off(); clearTimeout(timer); document.removeEventListener('visibilitychange', away)
    if (over) void line.then(() => forget(about.design)).catch(() => undefined)
  }
}

const read = async (design: string): Promise<Kept | undefined> => {
  const k = await local.get<Kept>('settings', KEY + design).catch(() => undefined)
  if (k && Date.now() - k.at > MONTH) { await forget(design); return }
  return k
}
/** The photo of a design that somebody was working on when the work was interrupted. */
export const unfinished = async (design: string): Promise<(About & { tab: string }) | undefined> => read(design)

/** That work, for the same photo as it is in the design now. */
export async function earlier(design: string, object: string, asset: string, cut: string | undefined): Promise<Earlier | undefined> {
  const k = await read(design)
  if (!k || k.object !== object || k.asset !== asset || k.cut !== cut) return
  const layers: Mask[] = []
  for (let i = 0; i < k.layers; i++) layers.push(await maskOf(k[`layer${i}`]))
  return { lie: k.lie, backing: k.backing, layers, ...(k.picture ? { picture: await canvasOf(k.picture) } : {}), ...(k.recut ? { keep: k.keep ? await maskOf(k.keep) : null } : {}) }
}
