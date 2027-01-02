import { Parts } from '@/utils/parts'
import type { Progress } from '@/editor/export/movie'

/* Puts a film or a sound into a kind of file every part of CANVIO can use. Picture and sound are copied as they are whenever
   that is possible, so nothing is lost. Runs in a worker. */

export interface ConvertJob { kind: 'convert'; file: Blob }
export interface Converted { blob: Blob; mime: string; ext: string; /** Something the person should know, such as sound that could not be read. */ note?: string }

/** Names people know, for what is inside a file. */
const NAMES: Record<string, string> = {
  avc: 'H.264', hevc: 'H.265 (HEVC)', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', prores: 'Apple ProRes', mpeg4: 'MPEG-4 Visual', mpeg2: 'MPEG-2', ac3: 'Dolby Digital (AC-3)', eac3: 'Dolby Digital Plus (E-AC-3)', dts: 'DTS', alac: 'Apple Lossless',
  apch: 'Apple ProRes', apcn: 'Apple ProRes', apcs: 'Apple ProRes', apco: 'Apple ProRes', ap4h: 'Apple ProRes', ap4x: 'Apple ProRes', mp4v: 'MPEG-4 Visual', 'V_MPEG4/ISO/ASP': 'MPEG-4 Visual', V_MPEG2: 'MPEG-2', V_MPEG1: 'MPEG-1',
  'V_MS/VFW/FOURCC': 'an old Windows format', jpeg: 'Motion JPEG', mjpa: 'Motion JPEG', AVdh: 'Avid DNxHR', AVdn: 'Avid DNxHD', 'ac-3': 'Dolby Digital (AC-3)', 'ec-3': 'Dolby Digital Plus (E-AC-3)', A_AC3: 'Dolby Digital (AC-3)', A_EAC3: 'Dolby Digital Plus (E-AC-3)', A_DTS: 'DTS', A_TRUEHD: 'Dolby TrueHD',
}
type Track = { getCodec: () => Promise<string | null>; getInternalCodecId: () => Promise<string | number | Uint8Array | null> }
export async function codecName(t: Track): Promise<string> {
  const id = (await t.getCodec()) ?? (await t.getInternalCodecId().catch(() => null))
  return (typeof id === 'string' && (NAMES[id] ?? id.slice(0, 24))) || 'a format it does not know'
}
const cannot = (what: string) => `its picture is stored as ${what}, which this browser cannot play. Turn it into an MP4 with H.264 first, for example with the free program HandBrake.`

/** What is wrong with a film that the browser will not play, in words, or null when it cannot be told. */
export async function whyUnplayable(file: Blob): Promise<string | null> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) })
  try {
    const v = (await input.canRead()) ? await input.getPrimaryVideoTrack() : null
    return v && !(await v.canDecode()) ? cannot(await codecName(v)) : null
  } catch { return null } finally { input.dispose() }
}

const COPIES = { mp4: ['aac', 'mp3', 'opus', 'flac'], webm: ['opus', 'vorbis'] }

export async function convert({ file }: ConvertJob, onProgress: Progress): Promise<Converted> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) })
  try {
    if (!(await input.canRead())) throw new Error('the contents do not match the file extension')
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack()
    if (!v && !a) throw new Error('there is no picture or sound in it')
    if (v && !(await v.canDecode())) throw new Error(cannot(await codecName(v)))
    const vc = v && (await v.getCodec()), ac = a && (await a.getCodec()), hears = !!a && (await a.canDecode())
    const webm = v ? vc === 'vp8' : ac === 'opus' || ac === 'vorbis'
    if (!v && !hears) throw new Error(`its sound is stored as ${await codecName(a!)}, which this browser cannot play. Turn it into an MP3 first.`)
    const box = webm ? 'webm' : 'mp4', parts = new Parts()
    const target = new mb.StreamTarget(new WritableStream({ write: (c) => parts.write(c) }), { chunked: true })
    const output = new mb.Output({ format: webm ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: false }), target })
    const keep = !!ac && COPIES[box].includes(ac), shape = hears && !keep ? { numberOfChannels: Math.min(2, a!.numberOfChannels), sampleRate: a!.sampleRate } : null
    const codec = shape && (await mb.getFirstEncodableAudioCodec(webm ? ['opus', 'vorbis'] : ['aac', 'opus'], shape))
    const silent = !!a && (!hears || (!!shape && !codec))
    if (silent && !v) throw new Error('this browser cannot turn its sound into something it can use. Turn it into an MP3 first.')
    const c = await mb.Conversion.init({
      input, output, showWarnings: false,
      video: (t) => (t.id === v?.id ? {} : { discard: true }),
      audio: (t) => (t.id !== a?.id || silent ? { discard: true } : codec ? { codec, bitrate: 192_000, numberOfChannels: shape!.numberOfChannels } : {}),
    })
    if (!c.isValid) throw new Error('it could not be read')
    let told = 0
    c.onProgress = (share) => { if (share - told >= 0.01) { told = share; onProgress(share, '') } }
    await c.execute()
    const mime = `${v ? 'video' : 'audio'}/${box}`
    return { blob: parts.done(mime), mime, ext: v ? box : webm ? 'weba' : 'm4a', ...(silent ? { note: `Added without sound, because its sound is stored as ${await codecName(a!)}, which this browser cannot play` } : {}) }
  } finally { input.dispose() }
}
