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
