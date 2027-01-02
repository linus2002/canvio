import type { VideoDoc, VideoTrack } from '@/types'

export interface Cue { start: number; end: number; text: string }

const stamp = (s: string): number => {
  const [sec, ...up] = s.replace(',', '.').split(':').reverse().map(Number)
  return sec + (up[0] ?? 0) * 60 + (up[1] ?? 0) * 3600
}

/** Reads SubRip (.srt) and WebVTT (.vtt) files. Styling tags are dropped; anything that is not a cue is ignored. */
export function parseSubtitles(file: string): Cue[] {
  const cues: Cue[] = []
  for (const block of file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/)) {
    const lines = block.split('\n')
    const i = lines.findIndex((l) => l.includes('-->'))
    const m = i >= 0 && /((?:\d+:)?\d+:\d+(?:[.,]\d+)?)\s*-->\s*((?:\d+:)?\d+:\d+(?:[.,]\d+)?)/.exec(lines[i])
    if (!m) continue
    const text = lines.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim()
    const start = stamp(m[1]), end = stamp(m[2])
    if (text && end > start) cues.push({ start, end, text })
  }
  return cues.sort((a, b) => a.start - b.start)
}

const time = (t: number, dot: string) => { const ms = Math.round(t * 1000), two = (v: number) => String(Math.floor(v)).padStart(2, '0'); return `${two(ms / 3_600_000)}:${two((ms / 60_000) % 60)}:${two((ms / 1000) % 60)}${dot}${String(ms % 1000).padStart(3, '0')}` }
/** The rows that hold subtitles, one for each set or language. */
export const subtitleTracks = (doc: VideoDoc): VideoTrack[] => (doc.tracks ?? []).filter((t) => t.subtitles || doc.overlays.some((o) => o.track === t.id && o.role === 'subtitle'))
/** Every subtitle that can be seen, in order, or all of one row whether it is shown or not. */
export function cuesOf(doc: VideoDoc, track?: string): Cue[] {
  const hidden = new Set(doc.tracks?.filter((t) => t.hidden).map((t) => t.id))
  return doc.overlays.filter((o) => o.role === 'subtitle' && o.text?.trim() && (track ? o.track === track : !hidden.has(o.track ?? ''))).map((o) => ({ start: o.start, end: o.end, text: o.text!.trim() })).sort((a, b) => a.start - b.start)
}
export type SubtitleFormat = 'srt' | 'vtt'
export function writeSubtitles(cues: Cue[], format: SubtitleFormat): string {
  const vtt = format === 'vtt', dot = vtt ? '.' : ','
  // An empty line ends a subtitle, so the ones inside a text go.
  const safe = (s: string) => { const t = s.replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').replace(/-->/g, '->'); return vtt ? t.replace(/&/g, '&amp;').replace(/</g, '&lt;') : t }
  return (vtt ? 'WEBVTT\n\n' : '') + cues.map((c, i) => `${vtt ? '' : `${i + 1}\n`}${time(c.start, dot)} --> ${time(c.end, dot)}\n${safe(c.text)}\n`).join('\n')
}
