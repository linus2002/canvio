import { strFromU8, unzipSync } from 'fflate'

const MOST_PARTS = 5000, MOST_BYTES = 350_000_000
export type Parts = Map<string, () => string>
/** Opens an office file. A small file that would unfold into something enormous is refused before it is unpacked. */
export function unpack(bytes: Uint8Array): Parts {
  let n = 0, total = 0, found: Record<string, Uint8Array>
  const tooBig = () => { throw new Error('This file is too large to open here.') }
  try {
    found = unzipSync(bytes, { filter: (f) => {
      if (++n > MOST_PARTS) tooBig()
      if (!/\.(xml|rels)$/i.test(f.name)) return false
      if ((total += f.originalSize) > MOST_BYTES) tooBig()
      return true
    } })
  } catch (e) { throw e instanceof Error && /too large/.test(e.message) ? e : new Error('This file is damaged, or it is not a spreadsheet.') }
  const out: Parts = new Map()
  for (const [name, b] of Object.entries(found)) out.set(name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), () => {
    const wide = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null
    return wide ? new TextDecoder(wide).decode(b) : strFromU8(b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b)
  })
  return out
}
/** Follows a link from one part to another, such as `../drawings/drawing1.xml`. */
export function resolve(from: string, to: string): string {
  if (to[0] === '/') return to.slice(1).toLowerCase()
  const out = from.split('/').slice(0, -1)
  for (const p of to.split('/')) if (p === '..') out.pop(); else if (p !== '.') out.push(p)
  return out.join('/').toLowerCase()
}
