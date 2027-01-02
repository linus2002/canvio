import { classify } from '@/services/assets'
import { openPdf, smaller, unzip } from '@/services/fileInfo'
import { errorMessage, formatBytes } from '@/utils'
import { missingFonts, nearest } from './fonts'
import { type Choice, type Format } from './formats'
import { sniff } from './sniff'

/* Looks at a file before anything is made of it: what it is, what is in it, and what will not come across. Nothing is stored. */

/** The first words, with a space between paragraphs and cells, which textContent would run together. */
const wordsOf = (doc: Document): string => [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,td,th')].filter((e) => !e.querySelector('p,li,td,th')).map((e) => e.textContent?.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 280) || (doc.body.textContent ?? '').trim().slice(0, 280)

export interface Look {
  format?: Format
  size: number
  pages?: number
  /** What one page is called. */
  unit?: 'page' | 'slide'
  width?: number
  height?: number
  duration?: number
  preview?: Blob
  /** A few words from the file, when there is no picture of it. */
  sample?: string
  warnings: string[]
  /** Fonts that are not here, and what would be used instead. */
  fonts: Record<string, string>
  choices: Choice[]
  /** Why it cannot be opened. */
  stop?: string
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
const text = (b: Uint8Array | undefined) => (b ? new TextDecoder().decode(b) : '')
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length
const typefaces = (s: string) => [...s.matchAll(/typeface="([^"+][^"]*)"/g)].map((m) => m[1])
const LIMIT: Partial<Record<string, number>> = { docx: 100, odt: 100, rtf: 100, txt: 8, md: 8, html: 30, xlsx: 50, csv: 50 }

async function picture(file: File, ext: string, out: Look): Promise<void> {
  let blob: Blob = file
  if (['bmp', 'tiff', 'ico', 'heic'].includes(out.format!.id)) {
    const t = await (await import('@/services/pictures')).turnPicture(file, out.format!.id === 'tiff' ? 'tif' : out.format!.id === 'heic' ? 'heic' : ext || out.format!.id)
    blob = t.blob
    if (t.note) out.warnings.push(t.note)
  }
  if (out.format!.id === 'svg') {
    const { cleanSvg } = await import('@/services/svgClean'), doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') throw new Error('The drawing is damaged')
    const words = [...doc.querySelectorAll('text,tspan')].map((t) => t.getAttribute('font-family')?.split(',')[0].replace(/['"]/g, '').trim() ?? '')
    const gone = cleanSvg(doc), svg = doc.documentElement, box = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
    out.width = Math.round(parseFloat(svg.getAttribute('width') ?? '') || box?.[2] || 0) || undefined
    out.height = Math.round(parseFloat(svg.getAttribute('height') ?? '') || box?.[3] || 0) || undefined
    if (gone) out.warnings.push(`${many(gone, 'part')} that could run a program or load something from another website will be taken out.`)
    for (const f of missingFonts(words)) out.fonts[f] = nearest(f)
    out.preview = new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })
    return
  }
  const bmp = await createImageBitmap(blob).catch(() => { throw new Error('The picture is damaged or unreadable') })
  out.width = bmp.width
  out.height = bmp.height
  out.preview = (await smaller(bmp, bmp.width, bmp.height)) ?? blob
  bmp.close()
  if (Math.max(out.width, out.height) > 4096 && out.format!.id !== 'gif') out.warnings.push(`It is ${out.width} x ${out.height}. It is brought down to 4096 on the long side, which is the most the photo tools take.`)
}

async function pdf(file: File, out: Look): Promise<void> {
  const doc = await openPdf(file).catch((e) => { throw new Error(/password/i.test(errorMessage(e)) ? 'This PDF is locked with a password. Open it in the program it came from, save a copy without the password, and import that.' : 'This PDF is damaged and could not be read') })
  try {
    const p = await doc.getPage(1), base = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: 480 / Math.max(base.width, base.height) }), c = document.createElement('canvas')
    Object.assign(out, { pages: doc.numPages, unit: 'page', width: Math.round(base.width / 72 * 25.4), height: Math.round(base.height / 72 * 25.4) })
    c.width = Math.round(v.width)
    c.height = Math.round(v.height)
    await p.render({ canvas: c, viewport: v }).promise
    out.preview = await (await import('@/utils')).canvasToBlob(c, 'image/webp', 0.84)
  } finally { void doc.loadingTask.destroy() }
}

async function slides(file: File, out: Look): Promise<void> {
  const { files } = await unzip(file, (n) => /^ppt\/(slides\/[^/]+\.xml|presentation\.xml)$|^ppt\/theme\/theme1\.xml$|^docProps\/thumbnail\.jpe?g$/.test(n))
  const pages = Object.keys(files).filter((n) => n.startsWith('ppt/slides/')), all = pages.map((n) => text(files[n])).join('\n'), cover = Object.entries(files).find(([n]) => n.startsWith('docProps/'))?.[1]
  Object.assign(out, { pages: pages.length, unit: 'slide', preview: cover && new Blob([cover as BlobPart], { type: 'image/jpeg' }) })
  const size = /<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(text(files['ppt/presentation.xml']))
  if (size) Object.assign(out, { width: Math.round(Number(size[1]) / 9525), height: Math.round(Number(size[2]) / 9525) })
  if (!pages.length) throw new Error('This presentation has no slides')
  const say = (n: number, one: string, more: string, rest: string) => { if (n) out.warnings.push(`${many(n, one, more)} ${rest}`) }
  say(count(all, /<a:tbl>/g), 'table', 'tables', 'will be left out.')
  say(count(all, /drawingml\/2006\/chart"/g), 'chart', 'charts', 'will be left out.')
  say(count(all, /drawingml\/2006\/diagram"/g), 'SmartArt diagram', 'SmartArt diagrams', 'will be left out. In PowerPoint, convert them to shapes first to keep them.')
  say(count(all, /<(a:videoFile|a:audioFile|p14:media)\b/g), 'film or sound', 'films or sounds', 'will be left out. Add them again from your library.')
  const moving = pages.filter((n) => /<p:timing>[\s\S]*?<p:par>/.test(text(files[n]))).length
  if (moving) out.warnings.push(`The animations on ${many(moving, 'slide')} do not come across. Animate the parts again with Animate.`)
  for (const f of missingFonts([...typefaces(all), ...typefaces(text(files['ppt/theme/theme1.xml']).match(/<a:fontScheme[\s\S]*?<\/a:fontScheme>/)?.[0].match(/<a:latin[^>]*>/g)?.join('') ?? '')])) out.fonts[f] = nearest(f)
}

async function document_(file: File, out: Look): Promise<void> {
  const id = out.format!.id
  if (id === 'docx' || id === 'odt') {
    const { files } = await unzip(file, (n) => /^word\/(document|comments)\.xml$|^(content|styles)\.xml$|^docProps\/(app\.xml|thumbnail\.jpe?g)$|^Thumbnails\/thumbnail\.png$/.test(n))
    const main = text(files[id === 'docx' ? 'word/document.xml' : 'content.xml'])
    if (!main) throw new Error('This document is damaged: its text is missing')
    const pages = Number(/<Pages>(\d+)<\/Pages>/.exec(text(files['docProps/app.xml']))?.[1]), cover = Object.entries(files).find(([n]) => /thumbnail/i.test(n))
    if (pages) { out.pages = pages; out.unit = 'page' }
    if (cover) out.preview = new Blob([cover[1] as BlobPart], { type: cover[0].endsWith('png') ? 'image/png' : 'image/jpeg' })
    const boxes = Math.ceil(count(main, /<w:txbxContent>/g) / (/<mc:AlternateContent>/.test(main) ? 2 : 1)), notes = count(text(files['word/comments.xml']), /<w:comment /g)
    if (boxes) out.warnings.push(`${many(boxes, 'text box', 'text boxes')} will be left out. In Word, move that text into the page to keep it.`)
    if (notes) out.warnings.push(`${many(notes, 'comment')} will be left out.`)
    if (/<w:cols [^>]*w:num="[2-9]/.test(main)) out.warnings.push('Text in columns becomes one column.')
    if (/<w:(del|ins) /.test(main)) out.warnings.push('Tracked changes are taken as accepted.')
    if (/<m:oMath[ >]/.test(main)) out.warnings.push('Formulas will be left out.')
    if (/<w:(header|footer)Reference/.test(main)) out.warnings.push('Headers and footers do not come across. Set them again under Page setup.')
    out.sample = [...main.matchAll(/<w:t(?: [^>]*)?>([^<]*)<|<text:(?:p|h|span)[^>]*>([^<]+)</g)].map((m) => m[1] ?? m[2]).join(' ').replace(/&(amp|lt|gt|quot|apos);/g, (_, k: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[k]!).slice(0, 280)
    return
  }
  const raw = await file.slice(0, id === 'rtf' ? 400_000 : 20_000).text()
  if (id === 'rtf') {
    const doc = new DOMParser().parseFromString((await import('@/services/rtf')).rtfToHtml(raw), 'text/html')
    out.sample = wordsOf(doc)
  } else if (id === 'html') {
    const doc = new DOMParser().parseFromString(raw, 'text/html'), away = [...doc.querySelectorAll('img')].filter((i) => !/^data:/i.test(i.getAttribute('src') ?? '')).length
    for (const e of doc.querySelectorAll('script,style')) e.remove()
    out.sample = wordsOf(doc)
    if (away) out.warnings.push(`${many(away, 'picture')} on other websites will be left out. Download and add them yourself.`)
  } else out.sample = raw.slice(0, 280).trim()
}

export async function lookAt(file: File): Promise<Look> {
  const out: Look = { size: file.size, warnings: [], fonts: {}, choices: [] }
  if (!file.size) return { ...out, stop: 'The file is empty. If it is in a cloud folder, wait until it has been downloaded.' }
  const found = await sniff(file, file.name), f = (out.format = found.format)
  if (found.locked) return { ...out, stop: 'It is locked with a password. Open it in the program it came from, save a copy without the password, and import that.' }
  if (found.trouble) return { ...out, format: f ?? found.named, stop: found.trouble }
  if (!f) return { ...out, stop: 'CANVIO does not know this kind of file. See Supported files for what it can open.' }
  if (f.how === 'no') return { ...out, stop: f.instead }
  if (found.named) out.warnings.push(`The name says ${found.named.name}, but it is ${/^[aeiou]|^(HTML|MP|RTF|SVG|XLS)/i.test(f.name) ? 'an' : 'a'} ${f.name} file. It is opened as what it is.`)
  const most = LIMIT[f.id]
  if (most && file.size > most * 1024 * 1024) return { ...out, stop: `It is ${formatBytes(file.size)}. CANVIO opens ${f.name} files up to ${most} MB. Split it up, or save it with smaller pictures.` }
  const rule = f.choices.includes('library') ? classify({ name: `x.${f.ext[0]}`, size: file.size }) : undefined
  if (rule && 'error' in rule) return { ...out, stop: rule.error.replace(/^x\.\w+: (.)/, (_, c: string) => c.toUpperCase()) }
  out.choices = [...f.choices]
  try {
    if (f.group === 'pictures' || f.id === 'svg') await picture(file, '', out)
    else if (f.id === 'pdf') await pdf(file, out)
    else if (f.id === 'pptx') await slides(file, out)
    else if (f.group === 'documents') await document_(file, out)
    else if ((f.group === 'video' || f.group === 'audio') && ['mp4', 'webm', 'mp3', 'wav', 'm4a'].includes(f.id)) {
      const { probeMedia } = await import('@/services/assets'), kind = f.group, m = await probeMedia(file, kind).catch(async (e) => { throw new Error((kind === 'video' && (await (await import('@/features/video/convert')).whyUnplayable(file))) || errorMessage(e)) })
      Object.assign(out, { duration: m.duration, width: m.width, height: m.height, preview: m.poster })
    } else if (f.group === 'fonts') {
      const facts = await (await import('@/services/fileInfo')).fontFacts(new Uint8Array(await file.arrayBuffer())).catch(() => undefined)
      await new FontFace('canvio check', await file.arrayBuffer()).load().catch(() => { throw new Error('This font file is damaged, so no program could use it') })
      if (facts?.name) out.sample = facts.name
    }
  } catch (e) { const why = errorMessage(e); return { ...out, choices: [], stop: why ? why[0].toUpperCase() + why.slice(1) : 'The file is damaged and could not be read' } }
  return out
}
