/* The bare structure of a PDF: numbered objects, streams and the table at the end. */

const bytes = new TextEncoder()
export const num = (v: number): string => { const s = (Math.abs(v) < 0.00005 ? 0 : v).toFixed(4); return s.includes('.') ? s.replace(/\.?0+$/, '') : s }
/** Text for dictionaries, as UTF-16 so that every language works. */
export const pdfText = (s: string): string => (/^[\x20-\x7e]*$/.test(s) ? `(${s.replace(/[\\()]/g, '\\$&')})` : `<FEFF${[...Array(s.length).keys()].map((i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase()}>`)
/** A name, such as that of a spot colour, where anything unusual is written as its bytes. */
export const pdfName = (s: string): string => `/${[...bytes.encode(s)].map((b) => (b > 0x20 && b < 0x7f && !'#()<>[]{}/%'.includes(String.fromCharCode(b)) ? String.fromCharCode(b) : `#${b.toString(16).padStart(2, '0')}`)).join('')}`

export class PdfFile {
  private objects: { head: string; stream?: Uint8Array }[] = []

  /** Keeps a number for something that is written later. */
  reserve(): number { return this.objects.push({ head: 'null' }) }
  set(id: number, head: string, stream?: Uint8Array): number { this.objects[id - 1] = { head, stream }; return id }
  add(head: string, stream?: Uint8Array): number { return this.set(this.reserve(), head, stream) }

  build(root: number, info: number, id: string): Blob {
    const parts: Uint8Array[] = []
    let at = 0
    const put = (p: string | Uint8Array) => { const b = typeof p === 'string' ? bytes.encode(p) : p; parts.push(b); at += b.length }
    put('%PDF-1.6\n')
    put(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a))
    const places = this.objects.map((o, i) => {
      const from = at
      if (o.stream) { put(`${i + 1} 0 obj\n${o.head.replace(/>>$/, `/Length ${o.stream.length}>>`)}\nstream\n`); put(o.stream); put('\nendstream\nendobj\n') } else put(`${i + 1} 0 obj\n${o.head}\nendobj\n`)
      return from
    })
    const table = at
    put(`xref\n0 ${places.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`)
    put(`trailer\n<</Size ${places.length + 1}/Root ${root} 0 R/Info ${info} 0 R/ID[<${id}><${id}>]>>\nstartxref\n${table}\n%%EOF\n`)
    return new Blob(parts as BlobPart[], { type: 'application/pdf' })
  }
}
