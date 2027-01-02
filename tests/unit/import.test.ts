import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { nearest } from '@/features/import/fonts'
import { ACCEPT, CHOICES, FORMATS, byName, pagesOf } from '@/features/import/formats'
import { sniff, zipList, zipTrouble } from '@/features/import/sniff'
import { rtfToHtml } from '@/services/rtf'

const file = (...parts: (string | Uint8Array | number[])[]) => new Blob(parts.map((p) => (Array.isArray(p) ? new Uint8Array(p) : p)) as BlobPart[])
const sample = (name: string) => new Blob([readFileSync(new URL(`../files/${name}`, import.meta.url))])
const zip = (names: string[]) => new Blob([zipSync(Object.fromEntries(names.map((n) => [n, strToU8('x')]))) as BlobPart])

describe('the list of formats', () => {
  it('has every ending once, and says what to do with what it cannot open', () => {
    const ext = FORMATS.flatMap((f) => f.ext)
    expect(new Set(ext).size).toBe(ext.length)
    expect(new Set(FORMATS.map((f) => f.id)).size).toBe(FORMATS.length)
    for (const f of FORMATS) {
      expect(f.note.length, f.id).toBeGreaterThan(8)
      if (f.how === 'no') { expect(f.instead, f.id).toBeTruthy(); expect(f.choices).toEqual([]) } else { expect(f.choices.length, f.id).toBeGreaterThan(0); for (const c of f.choices) expect(CHOICES[c]).toBeTruthy() }
    }
    expect(ACCEPT.split(',')).toContain('.pptx')
    expect(byName('My.Holiday.HEIC')?.id).toBe('heic')
  })
  it('reads page numbers', () => {
    expect(pagesOf('', 3)).toEqual([1, 2, 3])
    expect(pagesOf('1-3, 7', 9)).toEqual([1, 2, 3, 7])
    expect(pagesOf('5, 2 2', 9)).toEqual([2, 5])
    expect(pagesOf('4-', 6)).toEqual([4, 5, 6])
    expect(pagesOf('2–3', 6)).toEqual([2, 3])
    for (const bad of ['0', '3-1', 'two', '8', '1;;x', '-3']) expect(pagesOf(bad, 6), bad).toBeNull()
  })
})

describe('what a file really is', () => {
  const id = async (b: Blob, name: string) => (await sniff(b, name)).format?.id
  it('goes by the bytes', async () => {
    expect(await id(sample('photo.heic'), 'photo.heic')).toBe('heic')
    expect(await id(sample('scan.tif'), 'scan.tif')).toBe('tiff')
    expect(await id(sample('drawing.bmp'), 'drawing.bmp')).toBe('bmp')
    expect(await id(sample('icon.ico'), 'icon.ico')).toBe('ico')
    expect(await id(sample('plan.rtf'), 'plan.rtf')).toBe('rtf')
    expect(await id(sample('report.odt'), 'report.odt')).toBe('odt')
    expect(await id(file('%PDF-1.7\n'), 'a.pdf')).toBe('pdf')
    expect(await id(zip(['word/document.xml', '[Content_Types].xml']), 'a.docx')).toBe('docx')
    expect(await id(zip(['ppt/presentation.xml']), 'a.pptx')).toBe('pptx')
    expect(await id(zip(['document.json', 'meta.json']), 'a.sketch')).toBe('sketch')
    expect(await id(file('<?xml version="1.0"?>\n<!-- made by x -->\n<svg xmlns="http://www.w3.org/2000/svg"/>'), 'a.svg')).toBe('svg')
    expect(await id(file('name,number\nrose,12'), 'a.csv')).toBe('csv')
  })
  it('notices a wrong name', async () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]
    const r = await sniff(file(png), 'holiday.jpg')
    expect([r.format?.id, r.named?.id]).toEqual(['png', 'jpg'])
    expect((await sniff(file([1, 2, 3, 4, 0, 5, 6]), 'a.pdf')).trouble).toMatch(/not those of a PDF/)
    expect((await sniff(file('hello there'), 'a.docx')).trouble).toMatch(/contents are text/)
    expect((await sniff(file([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), 'invoice.pdf')).format).toBeUndefined()
  })
  it('says when an Office file is locked, or is the old kind', async () => {
    const ole = (word: string) => { const b = new Uint8Array(1536), v = new DataView(b.buffer); b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); v.setUint16(30, 9, true); v.setUint32(48, 0, true); [...word].forEach((c, i) => v.setUint16(512 + i * 2, c.charCodeAt(0), true)); return new Blob([b]) }
    expect((await sniff(ole('EncryptedPackage'), 'a.docx')).locked).toBe(true)
    expect(await id(ole('WordDocument'), 'a.doc')).toBe('doc')
    expect(await id(ole('PowerPoint Document'), 'a.ppt')).toBe('ppt')
    expect(await id(ole('Workbook'), 'a.xls')).toBe('xls')
  })
  it('does not unpack a file that is made to fill up a computer', async () => {
    const list = await zipList(new Blob([zipSync({ 'word/document.xml': new Uint8Array(60 * 1024 * 1024) }, { level: 9 }) as BlobPart]))
    expect(list[0]).toMatchObject({ name: 'word/document.xml', size: 60 * 1024 * 1024 })
    expect(zipTrouble(list)).toMatch(/far more/)
    expect(zipTrouble([{ name: 'a', size: 900_000, packed: 200_000 }])).toBeUndefined()
    await expect(zipList(file('PK\u0003\u0004 cut off'))).rejects.toThrow(/damaged/)
  })
})

describe('rich text', () => {
  const html = rtfToHtml(readFileSync(new URL('../files/plan.rtf', import.meta.url), 'latin1'))
  it('keeps headings, emphasis, lists, tables, links and pictures', () => {
    expect(html).toContain('<h1>')
    expect(html).toContain('<strong>roses</strong>')
    expect(html).toContain('<em>tulips</em>')
    expect(html).toContain('<span style="color:#ff0000">red</span>')
    expect(html).toContain('Caf\u00e9 \u20ac 20.')
    expect(html).toMatch(/<ul><li><p>Water twice a week<\/p><\/li><li><p>Cut in autumn<\/p><\/li><\/ul>/)
    expect(html).toContain('<p style="text-align:center">Centred line</p>')
    expect(html).toContain('<a href="https://example.com/">our page</a>')
    expect(html).toMatch(/<table><tr><td><p>Plant<\/p><\/td><td><p>Number<\/p><\/td><\/tr><tr><td><p>Rose<\/p><\/td>/)
    expect(html).toContain('<img alt="" src="data:image/png;base64,iVBOR')
    expect(html).not.toMatch(/Secret title|Arial|Normal/)
  })
  it('lets nothing through that could run', () => {
    expect(rtfToHtml('{\\rtf1 <script>alert(1)</script>\\par}')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
    expect(rtfToHtml('{\\rtf1 {\\field{\\*\\fldinst HYPERLINK "javascript:alert(1)"}{\\fldrslt x}}\\par}')).toBe('<p>x</p>')
    expect(rtfToHtml('{\\rtf1 broken {{{ \\b')).toContain('broken')
  })
})

it('finds the nearest font', () => {
  expect(['Arial', 'Times New Roman', 'Arial Narrow', 'Comic Sans MS', 'Gotham', 'Calibri', 'Unheard Of'].map(nearest)).toEqual(['Poppins', 'Lora', 'Oswald', 'Caveat', 'Montserrat', 'Nunito', 'Poppins'])
})
