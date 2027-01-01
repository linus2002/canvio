/** Reads "1-3, 5" as page positions from 0. Returns null when it cannot be read or names a page that is not there. */
export function parsePages(text: string, count: number): number[] | null {
  const parts = text.replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/).filter(Boolean)
  if (!parts.length) return null
  const out = new Set<number>()
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part)
    if (!m) return null
    const a = Number(m[1]), b = Number(m[2] ?? m[1])
    const from = Math.min(a, b), to = Math.max(a, b)
    if (from < 1 || to > count) return null
    for (let i = from; i <= to; i++) out.add(i - 1)
  }
  return [...out].sort((a, b) => a - b)
}

/** The shortest way to write the same pages. */
export function formatPages(positions: number[]): string {
  const list = [...positions].sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < list.length; i++) {
    const from = list[i]
    while (list[i + 1] === list[i] + 1) i++
    out.push(from === list[i] ? `${from + 1}` : `${from + 1}-${list[i] + 1}`)
  }
  return out.join(', ')
}
