import { files, local } from '@/services/storage'
import type { Mark } from './deck'
import type { Look } from './layouts'

/* While recording, every few seconds of it are stored right away. So a crash or a closed tab costs seconds, not the recording. */

export type TrackKey = 'screen' | 'camera' | 'mic'
export interface PieceTrack { key: TrackKey; mime: string; /** Seconds after the recording began. */ start: number; sound: 'mic' | 'computer' | null }
/** A new take goes into an existing recording, in the place of the slide that holds this clip. */
export interface Into { id: string; clip: string }
export interface Draft { id: string; at: number; title: string; look: Look; tracks: PieceTrack[]; seconds: number; bytes: number; deck?: { id: string; marks: Mark[] }; into?: Into }

const KEY = 'recording:', PIECE = 'rec-'
const refOf = (id: string, key: TrackKey, n: number) => `${PIECE}${id}-${key}-${n}`
/** The recording a stored piece belongs to, or null for any other file. */
export const pieceOf = (ref: string): string | null => /^rec-(.+)-(?:screen|camera|mic)-\d+$/.exec(ref)?.[1] ?? null
const lockOf = (id: string) => `canvio-recording-${id}`

export const savePiece = (id: string, key: TrackKey, n: number, blob: Blob): Promise<void> => files.put(refOf(id, key, n), blob)
export const saveDraft = (d: Draft): Promise<void> => local.put('settings', { ...d, id: KEY + d.id })

export async function readPieces(id: string, key: TrackKey): Promise<Blob[]> {
  const out: Blob[] = []
  for (let n = 0; ; n++) { const b = await files.get(refOf(id, key, n)); if (!b) return out; out.push(b) }
}
export async function dropPieces(id: string, key: TrackKey): Promise<void> {
  // From the end, so what is left after an interruption still starts at the beginning and is found again.
  let n = 0
  while (await files.get(refOf(id, key, n))) n++
  while (n--) await files.remove(refOf(id, key, n))
}
export async function dropDraft(id: string): Promise<void> {
  for (const key of ['screen', 'camera', 'mic'] as const) await dropPieces(id, key)
  await local.remove('settings', KEY + id)
}

/** Held for as long as this window works on a recording, so another one does not take it for an interrupted one. The browser lets go by itself after a crash. */
export async function holdDraft(id: string): Promise<(() => void) | null> {
  if (!navigator.locks) return () => undefined
  return new Promise((resolve) => {
    void navigator.locks.request(lockOf(id), { ifAvailable: true }, (lock) => (lock ? new Promise<void>((done) => resolve(done)) : (resolve(null), undefined))).catch(() => resolve(() => undefined))
  })
}

/** Every recording that is not a project yet. */
export const drafts = async (): Promise<Draft[]> => (await local.list<Draft>('settings')).filter((d) => d.id.startsWith(KEY)).map((d) => ({ ...d, id: d.id.slice(KEY.length) }))
/** Recordings that were never finished, and that no open window is working on. */
export async function interrupted(): Promise<Draft[]> {
  const all = await drafts()
  const held = new Set((await navigator.locks?.query())?.held?.map((l) => l.name))
  return all.filter((d) => !held.has(lockOf(d.id))).sort((a, b) => b.at - a.at)
}
