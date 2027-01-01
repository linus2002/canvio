/* Pictures only know how large they are in pixels. This writes how many of them go in an inch, so print programs open them at their real size. */

const table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
const crc = (d: Uint8Array) => { let c = 0xffffffff; for (const b of d) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

export function pngDensity(png: Uint8Array, dpi: number): Uint8Array {
  const per = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), v = new DataView(chunk.buffer)
  v.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4)
  v.setUint32(8, per); v.setUint32(12, per); chunk[16] = 1
  v.setUint32(17, crc(chunk.subarray(4, 17)))
  // The size chunk always comes first and is always as long.
  const at = 8 + 25, out = new Uint8Array(png.length + chunk.length)
  out.set(png.subarray(0, at)); out.set(chunk, at); out.set(png.subarray(at), at + chunk.length)
  return out
}

export function jpegDensity(jpg: Uint8Array, dpi: number): Uint8Array {
  const d = Math.min(65535, Math.round(dpi)), head = Uint8Array.of(0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, d >> 8, d & 255, d >> 8, d & 255, 0, 0)
  const has = jpg[2] === 0xff && jpg[3] === 0xe0 && jpg[6] === 0x4a && jpg[7] === 0x46, rest = jpg.subarray(has ? 4 + ((jpg[4] << 8) | jpg[5]) : 2), out = new Uint8Array(2 + head.length + rest.length)
  out.set([0xff, 0xd8]); out.set(head, 2); out.set(rest, 2 + head.length)
  return out
}
