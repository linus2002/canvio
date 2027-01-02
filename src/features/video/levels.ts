import { create } from 'zustand'
import { getAsset } from '@/services/assets'
import type { Levels } from './loudness'
import { runJob } from './mediaJobs'

/* How loud the files of the open video are, for waveforms and for music that makes room for a voice. Measured once per file, one at a time, out of the way. */

export const useLevels = create<{ map: Levels }>(() => ({ map: new Map() }))
const queue: string[] = [], known = new Set<string>()
let busy = false

/** Asks for files to be measured. The store tells when they are. */
export function wantLevels(ids: string[]): void {
  for (const id of ids) if (!known.has(id)) { known.add(id); queue.push(id) }
  if (!busy) void work()
}
async function work(): Promise<void> {
  busy = true
  for (let id = queue.shift(); id; id = queue.shift()) {
    const a = await getAsset(id).catch(() => undefined)
    // A file that cannot be measured simply has no waveform.
    const l = a ? await runJob<Float32Array | null>({ kind: 'levels', file: a.blob }, () => undefined, new AbortController().signal).catch(() => null) : null
    useLevels.setState(({ map }) => ({ map: new Map(map).set(id!, l) }))
  }
  busy = false
}
/** Waits until one file is measured. */
export const levelsOf = (id: string): Promise<Float32Array | null> => {
  wantLevels([id])
  const now = () => useLevels.getState().map.get(id)
  return new Promise((done) => {
    const v = now()
    if (v !== undefined) return done(v)
    const off = useLevels.subscribe(() => { const x = now(); if (x !== undefined) { off(); done(x) } })
  })
}
