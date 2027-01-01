import type { AiProvider } from '@/features/ai/provider'
import { getAsset } from '@/services/assets'
import type { VideoDoc } from '@/types'
import { openMix } from './mixer'
import { speechWav } from './soundOnly'
import type { Cue } from './subtitles'
import { duration, sounds } from './timeline'

/* Sends what is said to the connected service and turns its answer into subtitles. Nothing here makes up words. */

const STRETCH = 240
/** The voice of a recording when there is one, so music does not get in the way. */
export function voices(doc: VideoDoc) {
  const all = sounds(doc), mics = new Set(doc.tracks?.filter((t) => t.take === 'mic').map((t) => t.id)), own = new Set(doc.audio.filter((a) => mics.has(a.track ?? '')).map((a) => a.id)), voice = all.filter((s) => own.has(s.id))
  return voice.length ? voice : all
}

export async function hear(doc: VideoDoc, ai: AiProvider, signal: AbortSignal, onProgress: (share: number) => void = () => undefined): Promise<Cue[]> {
  const list = voices(doc), mb = await import('mediabunny'), inputs = new Map<string, InstanceType<typeof mb.Input>>(), long = duration(doc), cues: Cue[] = []
  const mix = await openMix(list, async (id, name) => {
    let input = inputs.get(id)
    if (!input) {
      const a = await getAsset(id)
      if (!a) throw new Error(`${name} is missing from your uploads`)
      inputs.set(id, (input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(a.blob) })))
    }
    return input
  })
  if (!mix) throw new Error('Nothing in this video makes a sound')
  try {
    for (let at = 0; at < long; at += STRETCH) {
      onProgress(at / long)
      const seconds = Math.min(STRETCH, long - at), wav = await speechWav(mix, at, seconds)
      signal.throwIfAborted()
      for (const c of await ai.transcribe(new Blob([wav], { type: 'audio/wav' }), signal)) if (c.start < seconds) cues.push({ start: at + c.start, end: at + Math.min(c.end, seconds), text: c.text })
    }
    return cues
  } finally { await mix.close(); inputs.forEach((i) => i.dispose()) }
}
