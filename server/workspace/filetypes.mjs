/** What a file really is, from its first bytes. The name and the type a browser claims prove nothing. */
const starts = (b, ...bytes) => bytes.every((x, i) => x === null || b[i] === x)
const ascii = (b, at, s) => b.subarray(at, at + s.length).toString('latin1') === s
const media = (b) => ascii(b, 4, 'ftyp')
const CHECKS = {
  'image/png': (b) => starts(b, 0x89, 0x50, 0x4e, 0x47), 'image/jpeg': (b) => starts(b, 0xff, 0xd8, 0xff), 'image/gif': (b) => ascii(b, 0, 'GIF8'), 'image/webp': (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP'),
  'image/svg+xml': (b) => /^(?:\uFEFF)?\s*<(?:\?xml|!--|!DOCTYPE|svg)/i.test(b.toString('utf8')),
  'video/mp4': media, 'audio/mp4': media, 'audio/x-m4a': media, 'video/webm': (b) => starts(b, 0x1a, 0x45, 0xdf, 0xa3), 'audio/webm': (b) => starts(b, 0x1a, 0x45, 0xdf, 0xa3),
  'audio/mpeg': (b) => ascii(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), 'audio/wav': (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WAVE'),
  'application/pdf': (b) => b.subarray(0, 1024).includes('%PDF-'),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (b) => ascii(b, 0, 'PK'), 'application/vnd.openxmlformats-officedocument.presentationml.presentation': (b) => ascii(b, 0, 'PK'),
  'font/woff2': (b) => ascii(b, 0, 'wOF2'), 'font/woff': (b) => ascii(b, 0, 'wOFF'), 'font/ttf': (b) => starts(b, 0, 1, 0, 0) || ascii(b, 0, 'true'), 'font/otf': (b) => ascii(b, 0, 'OTTO') || starts(b, 0, 1, 0, 0),
  'application/vnd.iccprofile': (b) => ascii(b, 36, 'acsp'),
}
const SAME = { 'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/mp3': 'audio/mpeg', 'image/jpg': 'image/jpeg' }
export const HEAD = 1024
export const knownType = (mime) => (SAME[mime] ?? mime) in CHECKS
export const matches = (mime, head) => !!CHECKS[SAME[mime] ?? mime]?.(head)
