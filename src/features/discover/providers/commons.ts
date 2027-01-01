import { pictureColors } from '../color'
import type { Ask, Format, Found, FoundType, Licence, Page, Provider } from '../types'
import { SIZE, fits, shapeOf } from './answer'
import { commonsOn } from './server'

/*
 * Wikimedia Commons: free photos, films and recordings, with nothing to sign up for. It asks that programs
 * send one request at a time, say what they are, and wait when it is busy.
 */
const API = 'https://commons.wikimedia.org/w/api.php', PAUSE = 700
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
export class Busy extends Error { constructor(readonly seconds: number) { super('Wikimedia Commons is busy right now. Try again in a moment.') } }

let line: Promise<unknown> = Promise.resolve(), last = 0, restUntil = 0
/** One request after another. A search that is no longer wanted leaves the queue without being sent. */
function inTurn<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const mine = line.catch(() => undefined).then(async () => {
    signal.throwIfAborted()
    if (restUntil > Date.now()) throw new Busy(Math.ceil((restUntil - Date.now()) / 1000))
    await wait(Math.max(0, last + PAUSE - Date.now()))
    signal.throwIfAborted()
    try { return await work() } finally { last = Date.now() }
  })
  line = mine
  return mine
}

interface Info { url: string; width: number; height: number; size: number; mime: string; duration?: number; thumburl?: string; descriptionurl?: string; derivatives?: { src: string; type: string; width?: number; height?: number; transcodekey?: string }[]; extmetadata?: Record<string, { value: string } | undefined> }
interface Answer { error?: { code: string; info: string }; continue?: { gsroffset?: number }; query?: { searchinfo?: { totalhits: number }; pages?: { index: number; title: string; videoinfo?: Info[] }[] } }

const FILES: Partial<Record<FoundType, string>> = { photo: 'filetype:bitmap filew:>1000', background: 'filetype:bitmap filew:>1600', illustration: 'filetype:drawing filesize:<500', video: 'filetype:video', audio: 'filetype:audio' }
/** Photos that reviewers on Commons approved. Topics show these first: they are sharp, well lit, and never a scan. */
const APPROVED = ' haswbstatement:P6731=Q63348069'
/** Much of what is filed as a picture is a photo of a painting or an old print. It stays out unless it is asked for. */
const ART = /\b(paint|art|draw|engrav|print|portrait|museum|poster|map|vintage|histor)/i
/** Newsreels crowd out everything else in films about work or daily life. */
const NEWS = ' -president -minister -senator -congress'
/** Recordings of single words, made for dictionaries. There are hundreds of thousands, and nobody looks for them here. */
const SPOKEN = /^File:(LL-Q\d|[a-z]{2,3}(-[a-z]{2,3})?-[^ ]+\.(ogg|oga|wav|mp3)$)/i

/** Text without the markup it may carry. Nothing in it can run, since the page is never shown. */
const words = (html = ''): string => (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim()
const MIME: Record<string, Format> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'video/webm': 'webm', 'video/mp4': 'mp4' }

export function licenceFrom(m: Info['extmetadata']): Licence | null {
  const name = words(m?.LicenseShortName?.value), url = m?.LicenseUrl?.value.replace(/^http:/, 'https:')
  // Share-alike and non-commercial terms would bind the whole design, so those files are left out.
  if (!name || /\b(SA|NC|ND|GFDL|GPL|LGPL)\b/i.test(name.replace(/-/g, ' '))) return null
  if (/^(CC0|Public domain|PDM|No restrictions)/i.test(name)) return { name: /^CC0/i.test(name) ? 'CC0, public domain' : 'Public domain', url, credit: false }
  return /^CC BY\b/i.test(name) || /^Attribution/i.test(name) ? { name, url, credit: true } : null
}

/** Large scans come as a 1920 wide version, unless somebody asked for large pictures and the original is a sensible size. */
export function fromCommons(title: string, i: Info, type: FoundType, large = false): Found | null {
  const m = i.extmetadata, licence = licenceFrom(m)
  if (!licence || (type === 'audio' && SPOKEN.test(title))) return null
  let file = i.url, format = MIME[i.mime], width = i.width, height = i.height
  if (type === 'audio' && format !== 'mp3' && format !== 'wav') { const d = i.derivatives?.find((x) => x.type.startsWith('audio/mpeg') || /\.mp3$/.test(x.src)); if (!d) return null; file = d.src; format = 'mp3' }
  if (type === 'video') {
    // The original can be hundreds of megabytes. A version of up to 720 lines is plenty for a design.
    const d = (i.derivatives ?? []).filter((x) => /\.webm$/.test(x.src) && (x.height ?? 0) <= 720).sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0]
    if (!d) return null
    file = d.src; format = 'webm'; width = d.width ?? width; height = d.height ?? height
  }
  const picture = type === 'photo' || type === 'background'
  if (type === 'illustration' && (format !== 'svg' || !i.thumburl)) return null
  if (picture) {
    if (!format || format === 'svg' || !i.thumburl) return null
    if (i.width > 1920 && !(large && i.size < 20 * 1024 * 1024) && /\/330px-/.test(i.thumburl)) { file = i.thumburl.replace('/330px-', '/1920px-'); format = format === 'gif' ? 'png' : format; height = Math.round((i.height * 1920) / i.width); width = 1920 }
  }
  if (!format || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(file)) return null
  const small = i.derivatives?.filter((x) => /\.webm$/.test(x.src)).sort((a, b) => (a.height ?? 0) - (b.height ?? 0))[0]?.src
  return {
    id: `commons:${title}`, name: title.replace(/^File:/, '').replace(/\.\w+$/, '').replace(/_/g, ' '), type, group: type === 'audio' ? 'music' : '', tags: words(m?.ImageDescription?.value).slice(0, 200), provider: 'commons',
    thumb: type === 'audio' ? undefined : i.thumburl, preview: picture || type === 'illustration' ? i.thumburl?.replace('/330px-', '/960px-') : type === 'video' ? small ?? file : file, file, author: words(m?.Artist?.value).slice(0, 120) || 'Unknown', page: i.descriptionurl, licence, width, height, duration: i.duration, format,
    look: picture ? 'photo' : type === 'illustration' ? 'flat' : undefined,
    ...(words(m?.Restrictions?.value) ? { note: words(m?.Restrictions?.value) } : {}),
  }
}

const kept = new Map<string, Page>()
/** How many pages of approved photos a topic has, once that is known. */
const approvedPages = new Map<string, number>()
const credit = (a: Ask): string => (a.filters.credit === 'free' || a.filters.credit === 'public' ? 'unrestricted' : a.filters.credit === 'credit' ? 'attribution' : 'unrestricted|attribution')
async function ask(a: Ask, page: number, signal: AbortSignal, approved = false): Promise<Page> {
  const u = `${API}?${new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*', maxlag: '5', generator: 'search', gsrnamespace: '6', gsrlimit: String(SIZE), gsroffset: String((page - 1) * SIZE), gsrinfo: 'totalhits',
    gsrsearch: `${(a.filters.backdrop && a.type === 'photo' ? `${a.q} white background` : a.q).replace(/[:"|<>~]/g, ' ')} ${FILES[a.type]} haslicense:${credit(a)}${a.filters.size ? ` filew:>${a.filters.size === 'large' ? 2400 : 1280}` : ''}${a.filters.people === 'without' ? ' -people -portrait -man -woman' : ''}${approved ? APPROVED : a.type === 'photo' && !ART.test(a.q) ? ' -painting -engraving -drawing' : a.type === 'video' && a.topic ? NEWS : ''}`,
    ...(a.sort === 'new' ? { gsrsort: 'create_timestamp_desc' } : {}),
    prop: 'videoinfo', viprop: 'url|size|mime|derivatives|extmetadata', viurlwidth: '330', viextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Restrictions|ImageDescription',
  })}`
  const have = kept.get(u)
  if (have) return have
  const send = () => fetch(u, { signal, headers: { 'Api-User-Agent': 'design-editor/1.0' } })
  let r = await send(), body: Answer | undefined
  // The search now and then has no room for a moment, and answers right after. That is worth a short wait.
  for (const ms of [1200, 2500]) {
    if (!r.ok) break
    body = (await r.json()) as Answer
    if (!/too-busy/.test(body.error?.code ?? '') || r.headers.get('retry-after')) break
    await wait(ms); signal.throwIfAborted(); r = await send(); body = undefined
  }
  const later = Number(r.headers.get('retry-after')) || 5
  if (r.status === 429 || r.status === 503) { restUntil = Date.now() + later * 1000; throw new Busy(later) }
  if (!r.ok) throw new Error('Wikimedia Commons cannot be reached right now.')
  const j = body ?? ((await r.json()) as Answer)
  if (j.error) { if (/busy|maxlag|ratelimited/i.test(`${j.error.code} ${j.error.info}`)) { restUntil = Date.now() + later * 1000; throw new Busy(later) } throw new Error('Wikimedia Commons could not answer this search.') }
  const items = (j.query?.pages ?? []).sort((x, y) => x.index - y.index).map((p) => (p.videoinfo?.[0] ? fromCommons(p.title, p.videoinfo[0], a.type, a.filters.size === 'large') : null)).filter((f): f is Found => !!f)
  const out: Page = { items, more: !!j.continue?.gsroffset && page * SIZE < 9000, total: j.query?.searchinfo?.totalhits ?? 0 }
  kept.set(u, out)
  if (kept.size > 60) kept.delete(kept.keys().next().value!)
  return out
}

export const commons: Provider = {
  id: 'commons', name: 'Wikimedia Commons', about: 'Free photos, drawings, films and recordings', link: 'https://commons.wikimedia.org',
  types: () => (commonsOn() ? ['photo', 'illustration', 'background', 'video', 'audio'] : []), sorts: () => ['new'],
  async search(a, page, signal) {
    // Drawn styles are a matter of whole collections, which Commons does not have.
    if (!a.q || a.filters.moving === 'moving' || a.filters.tier === 'paid' || (a.filters.look && a.filters.look !== 'photo')) return { items: [], more: false, total: 0 }
    // A topic starts with the approved photos and goes on with all the others.
    const key = `${credit(a)} ${a.type} ${a.q}`, fine = !!a.topic && (!a.sort || a.topic === 'newest') && (a.type === 'photo' || a.type === 'background')
    let r: Page
    if (!fine || page > (approvedPages.get(key) ?? Infinity)) r = await inTurn(() => ask(a, page - (fine ? approvedPages.get(key)! : 0), signal), signal)
    else {
      r = await inTurn(() => ask(a, page, signal, true), signal)
      if (!r.more) approvedPages.set(key, page)
      if (!r.items.length) { approvedPages.set(key, page - 1); r = await inTurn(() => ask(a, 1, signal), signal) } else if (!r.more) r = { ...r, more: true, total: undefined }
    }
    // Commons cannot be asked for a shape, so wide and tall are told apart here.
    // Nor for a colour, so the small pictures are looked at here.
    if (a.filters.color) await Promise.all(r.items.map(async (f) => { if (f.thumb) f.colors ??= await pictureColors(f.thumb) }))
    return { ...r, items: r.items.filter((f) => (a.type !== 'background' || a.filters.orientation || shapeOf(f) === 'landscape') && fits(f, a.filters, a.filters.size === 'large' ? ['size'] : [])), ...(a.filters.color || a.filters.orientation || a.filters.format || a.filters.people || a.filters.length ? { total: undefined } : {}) }
  },
}
