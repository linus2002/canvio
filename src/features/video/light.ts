import { create } from 'zustand'
import { assetUrl, getAsset } from '@/services/assets'
import { LIGHT, files, room } from '@/services/storage'
import { useLibrary } from '@/stores/library'
import type { Asset } from '@/types'
import { runJob } from './mediaJobs'

/* Light copies of large films, so the preview stays smooth. They are kept in this browser only, next to the film they belong to. Downloads always use the film itself. */

const KEY = 'canvio-light'
const wished = (): boolean => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export const useLight = create<{ on: boolean; /** The film that is being copied now. */ doing: { name: string; share: number } | null; /** Files whose light copy just became ready. */ ready: string | null }>(() => ({ on: wished(), doing: null, ready: null }))

/** More than full HD, or so many bytes a second that decoding it keeps the computer busy. */
export const isHeavy = (a: Pick<Asset, 'type' | 'width' | 'height' | 'size' | 'duration'>): boolean => a.type === 'video' && ((a.width ?? 0) * (a.height ?? 0) > 1920 * 1080 * 1.05 || (!!a.duration && a.size / a.duration > 3_000_000))

const urls = new Map<string, Promise<string | null>>(), queue: string[] = [], tried = new Set<string>()
let stop: AbortController | null = null

/** Where the preview reads a film: from its light copy when there is one. */
export async function previewUrl(id: string): Promise<string | null> {
  const a = useLight.getState().on ? useLibrary.getState().assets.find((x) => x.id === id) : undefined
  if (!a?.fileRef || !isHeavy(a)) return assetUrl(id)
  const ref = LIGHT + a.fileRef
  let u = urls.get(ref)
  if (!u) { u = files.get(ref).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null); urls.set(ref, u); void u.then((v) => { if (!v) urls.delete(ref) }) }
  return (await u) ?? assetUrl(id)
}

/** Asks for light copies of the large films among these. */
export function wantLight(ids: string[]): void {
  if (!useLight.getState().on) return
  const { assets } = useLibrary.getState()
  for (const id of ids) { const a = assets.find((x) => x.id === id); if (a?.fileRef && isHeavy(a) && !tried.has(id)) { tried.add(id); queue.push(id) } }
  if (!stop) void work()
}
async function work(): Promise<void> {
  const mine = (stop = new AbortController())
  for (let id = queue.shift(); id && !mine.signal.aborted; id = queue.shift()) {
    try {
      const a = useLibrary.getState().assets.find((x) => x.id === id), ref = a?.fileRef && LIGHT + a.fileRef
      if (!ref || (await files.get(ref))) continue
      const space = await room(), file = await getAsset(id)
      // A light copy is a comfort. It never takes the last of the space.
      if (!file || (space && space.free < file.size * 0.5 + 500_000_000)) continue
      useLight.setState({ doing: { name: file.name, share: 0 } })
      const light = await runJob<Blob | null>({ kind: 'lighten', file: file.blob }, (share) => useLight.setState({ doing: { name: file.name, share } }), mine.signal)
      // The film may have been deleted in the meantime.
      if (!light || light.size >= file.size || !useLibrary.getState().assets.some((x) => x.id === id)) continue
      await files.put(ref, light)
      useLight.setState({ ready: id })
    } catch { /* Then the preview simply uses the film itself. */ } finally { if (stop === mine) useLight.setState({ doing: null }) }
  }
  if (stop === mine) stop = null
}

export function setLight(on: boolean): void {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* Private windows may refuse. */ }
  if (!on) { stop?.abort(); stop = null; queue.length = 0 }
  tried.clear()
  useLight.setState({ on, doing: null, ready: null })
}
/** After the copies were deleted, they may be made again. */
export function forgetLight(): void { for (const u of urls.values()) void u.then((v) => v && URL.revokeObjectURL(v)); urls.clear(); tried.clear() }
