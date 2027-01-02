import type { AudioCodec, VideoCodec } from 'mediabunny'
import type { Container } from '@/editor/export/movie'
import { codecsFor, soundCodecsFor } from '@/editor/export/fileOptions'
import { runJob } from './mediaJobs'

/* Asks what this computer can make. Browsers take up to half a second to find out, so it happens in a worker, and once per question. */

/** What a file would be: width, height, frames per second and, when chosen, bits per second. */
export type Wanted = [width: number, height: number, fps: number, bitrate?: number]
export interface AbleJob { kind: 'able'; box: Container; wanted: Wanted[] }
export interface Able { video: VideoCodec[][]; sound: AudioCodec[] }

export const findOut = async ({ box, wanted }: Omit<AbleJob, 'kind'>): Promise<Able> => ({ video: await Promise.all(wanted.map((w) => codecsFor(box, ...w))), sound: await soundCodecsFor(box) })

const known = new Map<string, Promise<Able>>()
export function able(box: Container, wanted: Wanted[]): Promise<Able> {
  const key = JSON.stringify([box, wanted])
  let p = known.get(key)
  if (!p) {
    const here = () => findOut({ box, wanted })
    p = typeof Worker === 'undefined' ? here() : runJob<Able>({ kind: 'able', box, wanted }, () => undefined, new AbortController().signal).catch(here)
    known.set(key, p)
  }
  return p
}
