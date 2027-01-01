/* A small JPEG writer for pictures in four inks. Browsers can only write JPEG in RGB. Baseline, all channels at full size. */

const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]
/* The example tables of the JPEG standard (ITU T.81, annex K) for brightness. */
const QUANT = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99]
const DC_COUNT = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], DC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const AC_COUNT = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d]
const AC = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a,
  0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79,
  0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9,
  0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
]

/** Huffman codes as [code, length] by symbol. */
function codes(count: number[], symbols: number[]): { code: Uint16Array; size: Uint8Array } {
  const code = new Uint16Array(256), size = new Uint8Array(256)
  let c = 0, k = 0
  for (let l = 1; l <= 16; l++) { for (let i = 0; i < count[l - 1]; i++) { code[symbols[k]] = c++; size[symbols[k++]] = l } c <<= 1 }
  return { code, size }
}
const COS = Float32Array.from({ length: 64 }, (_, i) => { const u = i >> 3, x = i & 7; return (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16) })

/** `quality` from 1 to 100. `channels` is 4 for ink amounts; 1 and 3 work as well. */
export function encodeJpeg(px: Uint8Array, width: number, height: number, channels: number, quality: number): Uint8Array {
  const q = Math.min(100, Math.max(1, quality)), k = q < 50 ? 5000 / q : 200 - q * 2
  const table = QUANT.map((v) => Math.min(255, Math.max(1, Math.floor((v * k + 50) / 100))))
  let out = new Uint8Array(Math.max(4096, (width * height * channels) >> 3)), at = 0
  const room = (n: number) => { if (at + n > out.length) { const next = new Uint8Array(Math.max(out.length * 2, at + n)); next.set(out); out = next } }
  const put = (...b: number[]) => { room(b.length); for (const v of b) out[at++] = v }
  const block = (marker: number, body: number[]) => put(0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body)
  put(0xff, 0xd8)
  block(0xdb, [0, ...ZIGZAG.map((z) => table[z])])
  block(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, channels, ...Array.from({ length: channels }, (_, c) => [c + 1, 0x11, 0]).flat()])
  block(0xc4, [0x00, ...DC_COUNT, ...DC])
  block(0xc4, [0x10, ...AC_COUNT, ...AC])
  block(0xda, [channels, ...Array.from({ length: channels }, (_, c) => [c + 1, 0]).flat(), 0, 63, 0])
  const dc = codes(DC_COUNT, DC), ac = codes(AC_COUNT, AC)
  let bits = 0, held = 0
  const write = (v: number, n: number) => {
    bits = (bits << n) | (v & ((1 << n) - 1)); held += n
    while (held >= 8) { const b = (bits >> (held - 8)) & 255; out[at++] = b; if (b === 255) out[at++] = 0; held -= 8 }
    bits &= (1 << held) - 1
  }
  const number = (v: number, n: number) => write(v < 0 ? v + (1 << n) - 1 : v, n)
  const size = (v: number) => 32 - Math.clz32(Math.abs(v))
  // Readers take three channels for brightness and two colour differences, so RGB is turned into those.
  const mix = channels === 3 ? [[0.299, 0.587, 0.114, -128], [-0.168736, -0.331264, 0.5, 0], [0.5, -0.418688, -0.081312, 0]] : null
  const last = new Int32Array(channels), cell = new Float32Array(64), half = new Float32Array(64), coded = new Int32Array(64)
  for (let by = 0; by < height; by += 8) {
    for (let bx = 0; bx < width; bx += 8) {
      // No block can take more than this, so the writing below does not have to check.
      room(channels * 512)
      for (let c = 0; c < channels; c++) {
        const m = mix?.[c]
        for (let y = 0; y < 8; y++) {
          const row = Math.min(height - 1, by + y) * width
          for (let x = 0; x < 8; x++) { const i = (row + Math.min(width - 1, bx + x)) * channels; cell[y * 8 + x] = m ? px[i] * m[0] + px[i + 1] * m[1] + px[i + 2] * m[2] + m[3] : px[i + c] - 128 }
        }
        for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += cell[y * 8 + x] * COS[u * 8 + x]; half[y * 8 + u] = s }
        for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += half[y * 8 + u] * COS[v * 8 + y]; coded[v * 8 + u] = Math.round(s / table[v * 8 + u]) }
        const d = coded[0] - last[c]; last[c] = coded[0]
        const ds = size(d)
        write(dc.code[ds], dc.size[ds]); if (ds) number(d, ds)
        let run = 0
        for (let i = 1; i < 64; i++) {
          const v = coded[ZIGZAG[i]]
          if (!v) { run++; continue }
          while (run > 15) { write(ac.code[0xf0], ac.size[0xf0]); run -= 16 }
          const s = size(v), sym = (run << 4) | s
          write(ac.code[sym], ac.size[sym]); number(v, s); run = 0
        }
        if (run) write(ac.code[0], ac.size[0])
      }
    }
  }
  if (held) write(0x7f, 8 - held)
  put(0xff, 0xd9)
  return out.slice(0, at)
}
