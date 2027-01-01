import { BUNDLED_FONTS } from '@/services/fonts'
import type { EmailDoc } from '@/types'
import { blobToDataUrl, safeFileName } from '@/utils'
import { picKey, renderEmail, webFonts, type PicUse } from './html'
import { SERVICES, asWritten, fill, forPerson, forService, type Person, type Service, type Tagger } from './merge'
import { nameOfPerson } from './people'
import { exportPictures, type Ready } from './pictures'
import { renderText } from './plainText'

/* Files made from an email. Nothing here sends anything. */

export type Tags = 'written' | Service
export const taggerOf = (t: Tags): Tagger => (t === 'written' ? asWritten : forService(t))
/** `folder` needs the pictures next to the page, `inside` makes one large file, `web` uses the address they were put at. */
export type Where = 'folder' | 'inside' | 'web'
export interface Built { html: string; text: string; subject: string }

export const googleFonts = (doc: EmailDoc): string[] => webFonts(doc).filter((f) => BUNDLED_FONTS.some((b) => b.family === f))
/** The address of the folder with pictures, without a slash at its end. Empty when it is not one. */
export function pictureBase(v: string | undefined): string {
  const t = (v ?? '').trim()
  try { const u = new URL(/^[a-z]+:/i.test(t) ? t : `https://${t}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.search && !u.hash ? u.href.replace(/\/+$/, '') : '' } catch { return '' }
}
export function build(doc: EmailDoc, tag: Tagger, picture: (u: PicUse) => string): Built {
  return { html: renderEmail(doc, { picture, tag, google: googleFonts(doc) }), text: renderText(doc, tag), subject: fill(doc, doc.subject, tag, 'subject') }
}
const GONE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
export const inFolder = (ready: Map<string, Ready>, base: string) => (u: PicUse): string => { const r = ready.get(picKey(u)); return r ? `${base}/${encodeURIComponent(r.name)}` : GONE }
async function inside(ready: Map<string, Ready>): Promise<(u: PicUse) => string> {
  const urls = new Map(await Promise.all([...ready].map(async ([k, r]) => [k, await blobToDataUrl(r.blob)] as const)))
  return (u) => urls.get(picKey(u)) ?? GONE
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
type Entries = Record<string, Uint8Array>
async function zip(entries: Entries): Promise<Blob> {
  const { zip: make } = await import('fflate')
  // Pictures are already as small as they get. Off the main thread, so the page stays alive.
  const files = Object.fromEntries(Object.entries(entries).map(([n, d]) => [n, [d, { level: /\.(png|jpe?g|gif)$/.test(n) ? 0 : 6 }]])) as Parameters<typeof make>[0]
  return new Promise((ok, no) => make(files, (e, data) => (e ? no(e) : ok(new Blob([data as BlobPart], { type: 'application/zip' })))))
}
const utf8 = (s: string) => new TextEncoder().encode(s)
const picturesOf = async (ready: Map<string, Ready>, into = 'images/'): Promise<Entries> => Object.fromEntries(await Promise.all([...ready.values()].map(async (r) => [into + r.name, await bytes(r.blob)] as const)))

export interface Job { doc: EmailDoc; title: string; tags: Tags; where: Where; signal: AbortSignal; onProgress: (share: number, label: string) => void }
async function picturesReady({ doc, signal, onProgress }: Job): Promise<Map<string, Ready>> {
  const ready = await exportPictures(doc, (s) => { signal.throwIfAborted(); onProgress(s * 0.8, 'Preparing the pictures') })
  signal.throwIfAborted()
  return ready
}
async function page(j: Job, ready: Map<string, Ready>): Promise<Built> {
  const base = pictureBase(j.doc.pictures)
  if (j.where === 'web' && !base) throw new Error('Type the web address of the folder with the pictures first')
  return build(j.doc, taggerOf(j.tags), j.where === 'inside' ? await inside(ready) : inFolder(ready, j.where === 'web' ? base : 'images'))
}

export async function htmlFile(j: Job): Promise<Blob> { return new Blob([(await page(j, await picturesReady(j))).html], { type: 'text/html;charset=utf-8' }) }
/** The source as text, to paste in a sending service. */
export async function htmlSource(j: Job): Promise<string> { return (await page(j, await picturesReady(j))).html }

function readme({ title, tags, where, doc }: Job, subject: string): string {
  return [
    title, '',
    'index.html   The email. Open it in a browser to look at it.', 'images       The pictures it uses.', 'email.txt    The same words without layout, for readers that show plain text.', '',
    `Subject:      ${subject}`, ...(doc.preview ? [`Preview text: ${doc.preview}`] : []), '',
    where === 'web' ? `The email loads its pictures from ${pictureBase(doc.pictures)}. Put the files from the images folder there before you send it.` : 'Some sending services take this zip file and place the pictures for you. Otherwise put the pictures on your website and use their addresses.',
    tags === 'written' ? 'Fields look like {{first_name|there}}. Replace them with the fields of your sending service.' : `Fields are written the way ${SERVICES[tags].name} reads them. ${SERVICES[tags].note}`,
    '', 'Send a test to yourself first, and look at it in the email programs your readers use.', ...(doc.marketing ? ['Check that the unsubscribe link works and that you may write to everyone on your list.'] : []), '',
  ].join('\r\n')
}
export async function packageZip(j: Job): Promise<Blob> {
  const ready = await picturesReady(j), b = await page(j, ready)
  j.onProgress(0.9, 'Packing the files')
  return zip({ 'index.html': utf8(b.html), 'email.txt': utf8(b.text), 'readme.txt': utf8(readme(j, b.subject)), ...(j.where === 'inside' ? {} : await picturesOf(ready)) })
}
export async function picturesZip(j: Job): Promise<Blob> {
  const ready = await picturesReady(j)
  if (!ready.size) throw new Error('This email has no pictures')
  return zip(await picturesOf(ready, ''))
}

/* One message in the format mail programs open (.eml), with the pictures attached to it. */

/** Base64 in lines of 76, as mail wants it. */
const lines64 = (d: Uint8Array): string => { let s = ''; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000)); return btoa(s).replace(/.{76}/g, '$&\r\n') }
/** Header text with letters outside ASCII, in parts short enough for every mail program. */
export function headerText(v: string): string {
  const t = v.replace(/[\r\n]+/g, ' ').trim()
  // oxlint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(t) && t.length < 70 && !t.includes('=?')) return t
  const parts: string[] = []
  let now = ''
  for (const c of t) { if (utf8(now + c).length > 42) { parts.push(now); now = '' } now += c }
  return [...parts, now].map((p) => `=?UTF-8?B?${lines64(utf8(p))}?=`).join('\r\n ')
}
export interface Attached { cid: string; name: string; mime: string; data: Uint8Array }
export function message(b: Built, files: Attached[], to = '', now = new Date()): string {
  const mark = (n: number) => `canvio_${n}_${now.getTime().toString(36)}`, [outer, inner] = [mark(1), mark(2)]
  const part = (type: string, text: string) => [`Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', lines64(utf8(text)), ''].join('\r\n')
  return [
    // Outlook opens a message marked like this as a draft, ready to send.
    'X-Unsent: 1', ...(/^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(to) ? [`To: ${to}`] : []), `Subject: ${headerText(b.subject)}`, `Date: ${now.toUTCString().replace('GMT', '+0000')}`, 'MIME-Version: 1.0', `Content-Type: multipart/related; boundary="${outer}"; type="multipart/alternative"`, '',
    `--${outer}`, `Content-Type: multipart/alternative; boundary="${inner}"`, '', `--${inner}`, part('text/plain', b.text), `--${inner}`, part('text/html', b.html), `--${inner}--`, '',
    ...files.flatMap((f) => [`--${outer}`, `Content-Type: ${f.mime}; name="${f.name}"`, 'Content-Transfer-Encoding: base64', `Content-ID: <${f.cid}>`, `Content-Disposition: inline; filename="${f.name}"`, '', lines64(f.data), '']), `--${outer}--`, '',
  ].join('\r\n')
}
/** The pictures as parts of a message, and where the page finds them. */
export async function attached(ready: Map<string, Ready>): Promise<{ files: Attached[]; at: (u: PicUse) => string }> {
  const list = await Promise.all([...ready].map(async ([key, r], i) => ({ key, cid: `picture${i + 1}@email`, name: r.name.replace(/[^\w.-]/g, '-'), mime: r.mime, data: await bytes(r.blob) })))
  return { files: list, at: (u) => { const f = list.find((x) => x.key === picKey(u)); return f ? `cid:${f.cid}` : GONE } }
}
export async function testMessage(j: Job, person: Person): Promise<Blob> {
  const { files, at } = await attached(await picturesReady(j))
  return new Blob([message(build(j.doc, forPerson(person), at), files)], { type: 'message/rfc822' })
}

export const MOST_FILES = 1000
/** One page for every person, which share one folder of pictures. */
export async function forEveryone(j: Job, people: Person[]): Promise<Blob> {
  const ready = await picturesReady(j), base = pictureBase(j.doc.pictures), at = inFolder(ready, j.where === 'web' && base ? base : '../images'), out: Entries = await picturesOf(ready), list = people.slice(0, MOST_FILES)
  for (const [i, p] of list.entries()) {
    if (i % 20 === 0) { j.signal.throwIfAborted(); j.onProgress(0.8 + 0.15 * (i / list.length), `Writing ${i + 1} of ${list.length}`); await new Promise((r) => setTimeout(r)) }
    const b = build(j.doc, forPerson(p), at), name = `${String(i + 1).padStart(4, '0')} ${safeFileName(nameOfPerson(p, i)).slice(0, 60)}`
    out[`emails/${name}.html`] = utf8(b.html)
    out[`text/${name}.txt`] = utf8(`Subject: ${b.subject}\r\n\r\n${b.text}`)
  }
  j.onProgress(0.97, 'Packing the files')
  return zip(out)
}

/** What a sending service gets: pictures travel along when it keeps them, otherwise they are read from the web. */
export async function forSending(j: Job, kind: 'template' | 'test', pictures: 'kept' | 'attached' | 'web', person: Person): Promise<Built & { files: { cid: string; name: string; mime: string; data: string }[] }> {
  const ready = await picturesReady(j), along = pictures === 'kept' || (pictures === 'attached' && kind === 'test'), tag = kind === 'test' ? forPerson(person) : taggerOf(j.tags), base = pictureBase(j.doc.pictures)
  if (!along && ready.size && !base) throw new Error('This service reads the pictures from the web. Put them on your website and fill in the address of their folder.')
  if (!along) return { ...build(j.doc, tag, inFolder(ready, base)), files: [] }
  const { files, at } = await attached(ready)
  return { ...build(j.doc, tag, at), files: files.map((f) => ({ cid: f.cid, name: f.name, mime: f.mime, data: lines64(f.data).replace(/\r\n/g, '') })) }
}
