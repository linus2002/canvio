import { describe, expect, it } from 'vitest'
import { withDetails, withoutCamera } from '@/editor/export/details'

const bytes = async (b: Blob) => Buffer.from(await b.arrayBuffer()), file = (type: string, b: ArrayLike<number>) => new Blob([Uint8Array.from(b)], { type })
const word = (s: string) => [...Buffer.from(s, 'latin1')]
const d = { dpi: 300, title: 'Zomer & zon', author: 'Ana Šimić', copyright: '© 2026 Ana' }
/** The smallest PNG there is: one see-through pixel. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const seg = (m: number, data: number[]) => [0xff, m, (data.length + 2) >> 8, (data.length + 2) & 255, ...data]
const place = word('GPS 52.37 4.89'), profile = word('ICC_PROFILE\0the colours')
/** Camera details with a list of one: how the photo is turned. */
const camera = (turn: number) => [...word('Exif\0\0II'), 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0, ...place]
const jpg = (turn: number) => [0xff, 0xd8, ...seg(0xe0, [...word('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...seg(0xe1, camera(turn)), ...seg(0xe2, profile), ...seg(0xed, place), ...seg(0xfe, place), ...seg(0xdb, [1, 2, 3]), 0xff, 0xda, 0, 2, 9, 8, 0xff, 0, 7, 0xff, 0xd9, ...place]
const riff = (...c: [string, number[]][]) => { const body = [...word('WEBP'), ...c.flatMap(([t, v]) => [...word(t), v.length, 0, 0, 0, ...v, ...(v.length % 2 ? [0] : [])])]; return [...word('RIFF'), body.length, 0, 0, 0, ...body] }

describe('details of a picture file', () => {
  it('a PNG says how large it prints and who made it, in any language', async () => {
    const b = await bytes(await withDetails(file('image/png', PNG), d, 1, 1)), at = b.indexOf('pHYs')
    expect([b.readUInt32BE(at + 4), b[at + 12]]).toEqual([11811, 1])
    for (const s of ['Zomer & zon', 'Ana Šimić', '© 2026 Ana']) expect(b.includes(Buffer.from(s))).toBe(true)
    // Every part still has the right checksum, or programs would call the file broken.
    const { crc32 } = await import('node:zlib')
    for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); expect(b.readUInt32BE(i + 8 + n)).toBe(crc32(b.subarray(i + 4, i + 8 + n))); i += n + 12 }
  })
  it('a JPG keeps its picture and gets one head of each kind', async () => {
    const b = await bytes(await withDetails(file('image/jpeg', jpg(1)), d, 10, 10))
    expect(b.subarray(6, 10).toString()).toBe('JFIF'); expect([b[13], b.readUInt16BE(14), b.readUInt16BE(16)]).toEqual([1, 300, 300])
    expect(b.toString('latin1').match(/JFIF/g)).toHaveLength(1)
    expect(b.includes(Buffer.from('<rdf:li>Ana Šimić</rdf:li>'))).toBe(true); expect(b.includes('Zomer &#38; zon')).toBe(true)
    expect(b.includes(Buffer.from([0xff, 0xda, 0, 2, 9, 8, 0xff, 0, 7, 0xff, 0xd9]))).toBe(true)
  })
  it('a WebP keeps see-through parts when it gets a longer head', async () => {
    const b = await bytes(await withDetails(file('image/webp', riff(['VP8L', [0x2f, 0, 0, 0, 0x10, 5]])), d, 300, 200))
    expect(b.readUInt32LE(4)).toBe(b.length - 8)
    expect(b.subarray(12, 16).toString()).toBe('VP8X'); expect(b[20]).toBe(0x1c); expect([b.readUIntLE(24, 3), b.readUIntLE(27, 3)]).toEqual([299, 199])
    expect([b.includes('EXIF'), b.includes('XMP '), b.includes('VP8L')]).toEqual([true, true, true])
  })
  it('nothing to say leaves the file as it was', async () => { const f = file('image/png', PNG); expect(await withDetails(f, {}, 1, 1)).toBe(f) })
})

describe('what a camera wrote', () => {
  it('goes from a JPG, with everything after the picture', async () => {
    const b = await bytes(await withoutCamera(file('image/jpeg', jpg(1))))
    expect(b.includes('GPS')).toBe(false); expect(b.includes('Exif')).toBe(false); expect(b.includes('ICC_PROFILE')).toBe(true)
    expect([...b.subarray(-11)]).toEqual([0xff, 0xda, 0, 2, 9, 8, 0xff, 0, 7, 0xff, 0xd9])
  })
  it('but a photo that was held sideways still knows it', async () => {
    const once = await withoutCamera(file('image/jpeg', jpg(6))), b = await bytes(once)
    expect(b.includes('GPS')).toBe(false); expect(b.includes('Exif')).toBe(true)
    expect(await bytes(await withoutCamera(once))).toEqual(b)
  })
  it('goes from PNG and WebP too', async () => {
    const p = await bytes(await withoutCamera(await withDetails(file('image/png', PNG), { title: 'GPS' }, 1, 1)))
    expect(p).toEqual(PNG)
    const w = await bytes(await withoutCamera(file('image/webp', riff(['VP8X', [0x1c, 0, 0, 0, 1, 0, 0, 1, 0, 0]], ['VP8L', [0x2f, 1]], ['EXIF', place], ['XMP ', place]))))
    expect(w.includes('GPS')).toBe(false); expect(w[20]).toBe(0x10); expect(w.readUInt32LE(4)).toBe(w.length - 8)
  })
  it('a file that is not what it says is left alone', async () => { const f = file('image/jpeg', [1, 2, 3]); expect(await withoutCamera(f)).toBe(f) })
})
