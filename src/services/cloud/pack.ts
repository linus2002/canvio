/* Records can hold small pictures, such as a project's cover. They travel as text inside the record. */

const toText = (b: Blob): Promise<string> => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b) })
function toBlob(text: string): Blob {
  const at = text.indexOf(','), type = /^data:([^;,]*)/.exec(text)?.[1] ?? ''
  return new Blob([Uint8Array.from(atob(text.slice(at + 1)), (c) => c.charCodeAt(0))], { type })
}

export async function pack(value: unknown): Promise<unknown> {
  if (value instanceof Blob) return { $blob: await toText(value) }
  if (Array.isArray(value)) return Promise.all(value.map(pack))
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).filter(([, v]) => v !== undefined).map(async ([k, v]) => [k, await pack(v)] as const)))
  return value
}
export function unpack(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unpack)
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>
    if (typeof v.$blob === 'string' && Object.keys(v).length === 1) return toBlob(v.$blob)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]))
  }
  return value
}
/** The same content, whatever order its fields were written in. */
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const x = Object.entries(a).filter(([, v]) => v !== undefined), y = new Map(Object.entries(b).filter(([, v]) => v !== undefined))
  return x.length === y.size && x.every(([k, v]) => y.has(k) && same(v, y.get(k)))
}
