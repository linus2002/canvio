import { Group, Path, Rect, StaticCanvas, Textbox, config, type FabricObject } from 'fabric'
import { sizeOf, type Size } from '@/editor/pages/layout'
import { backgroundObject, reviveObjects } from '@/editor/canvas/render'
import { objectName, type CObject } from '@/editor/canvas/fabric'
import { baseOf, blended } from '@/editor/canvas/clipDown'
import { DesignImage } from '@/editor/images/DesignImage'
import { assetUrl } from '@/services/assets'
import { loadDesignFonts } from '@/services/fonts'
import { useLibrary } from '@/stores/library'
import type { PageDoc, PrintSpec } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import { ColorWorker, PROFILE_LIST, engineFor, inkOf, profileData, profileName, spotFor, type Ink } from '../color'
import type { ColorEngine } from '../engine'
import { MARK, bookletSheets, cropMarks, foldsOf, markRoom, targets } from '../geometry'
import { paperOf } from '../products'
import { MM_PER_INCH, bleedPx } from '../units'
import { PdfFile, num, pdfName, pdfText } from './file'
import { Letters } from './letters'
import { NotVector, Recorder, type Matrix, type PdfGradient, type Picture, type Supplies } from './recorder'

/* Writes a design as a PDF for a print shop: real letters and lines, the chosen inks, the cut and the bleed marked in the file. */

export interface PdfJob {
  title: string
  pages: PageDoc[]
  /** Place of each page in the whole design, which says what is a front and what is a back. */
  numbers: number[]
  base: Size
  print: PrintSpec
  marks: boolean
  /** `sheets` puts two pages side by side, in the order a stapled booklet is printed. */
  layout: 'pages' | 'sheets'
  /** From 1 to 100 for photos as JPEG; 0 leaves them uncompressed by eye. */
  quality: number
  signal: AbortSignal
  onProgress: (part: number, label: string) => void
}
export interface PdfReport {
  pages: number
  /** In millimetres: what is cut out, and the whole page of the file. */
  trim: [number, number]
  media: [number, number]
  fonts: string[]
  spots: string[]
  /** Elements that could not stay lines or letters. */
  pictures: { page: number; id?: string; name: string; why: string }[]
  images: number
}

const PT = 72 / MM_PER_INCH
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const pdfBlend = (m: string) => (m === 'source-over' ? 'Normal' : m.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(''))
const WHY: Record<string, string> = { pattern: 'a colour blend on letters or a line', font: 'letters that cannot be put in the file as text', gradient: 'a see-through colour blend', clip: 'an unusual outline', pixels: 'an effect', path: 'an effect', blending: 'an effect' }
const bytes = (s: string) => new TextEncoder().encode(s)
const rest = () => new Promise((r) => setTimeout(r))

/** What one page needs from the file, by name. */
class Shelf {
  fonts = new Set<string>()
  states = new Map<string, number>()
  spaces = new Map<string, number>()
  shadings = new Map<string, number>()
  objects = new Map<string, number>()
}

export async function buildPrintPdf(job: PdfJob): Promise<{ blob: Blob; report: PdfReport }> {
  const { print, signal } = job, { color } = print, ink = color.mode === 'cmyk'
  const worker = new ColorWorker(), stop = () => worker.close()
  signal.addEventListener('abort', stop)
  const limits = { maxCacheSideLimit: config.maxCacheSideLimit, perfLimitSizeTotal: config.perfLimitSizeTotal }
  config.configure({ maxCacheSideLimit: 8192, perfLimitSizeTotal: 64_000_000 })
  try {
    signal.throwIfAborted()
    job.onProgress(0, 'Preparing colours')
    await Promise.all([loadDesignFonts(), worker.start(ink ? color : null)])
    const engine = ink ? await engineFor(color) : null
    const maker = new Maker(job, worker, engine)
    const forms: { ref: number; w: number; h: number }[] = []
    for (const [i, p] of job.pages.entries()) {
      signal.throwIfAborted()
      job.onProgress(0.03 + (0.87 * i) / job.pages.length, `Page ${i + 1} of ${job.pages.length}`)
      await rest()
      const s = sizeOf(p, job.base)
      forms.push({ ref: await maker.page(p, s, job.numbers[i]), w: s.width, h: s.height })
    }
    job.onProgress(0.92, 'Finishing the file')
    return await maker.finish(forms)
  } catch (e) {
    signal.throwIfAborted()
    throw e
  } finally { config.configure(limits); signal.removeEventListener('abort', stop); worker.close() }
}

/** Goes through the pages like a download does, without making a file: which elements would become pictures, and which fonts cannot be used. */
export async function tryPages(job: Pick<PdfJob, 'pages' | 'numbers' | 'base' | 'print' | 'signal'>, look: (objects: FabricObject[], index: number) => void): Promise<{ pictures: PdfReport['pictures']; refused: [string, string][] }> {
  await loadDesignFonts()
  const maker = new Maker({ ...job, title: '', marks: false, layout: 'pages', quality: 0, onProgress: () => undefined }, null, job.print.color.mode === 'cmyk' ? await engineFor(job.print.color) : null)
  for (const [i, p] of job.pages.entries()) {
    job.signal.throwIfAborted()
    await rest()
    await maker.look(p, sizeOf(p, job.base), job.numbers[i], (objects) => look(objects, i))
  }
  return maker.found
}

class Maker {
  private file = new PdfFile()
  private letters = new Letters()
  private sharedSpaces = new Map<string, number>()
  /** What a piece of content uses is found by the names in it, so nothing lists more than it needs. */
  private shelves: { id: number; shelf: Shelf; names: Set<string> }[] = []
  private report: PdfReport
  private own = new WeakSet<object>()
  private count = 0
  private bleed: number
  private vectors: Set<string> | null = null

  /** Without a worker it only looks: nothing is painted or written. */
  constructor(private job: PdfJob, private maybe: ColorWorker | null, private engine: ColorEngine | null) {
    this.bleed = bleedPx(job.print)
    this.report = { pages: 0, trim: [0, 0], media: [0, 0], fonts: [], spots: [], pictures: [], images: 0 }
    if (!maybe) this.srgb = 1
  }
  private get worker(): ColorWorker { return this.maybe! }
  get found(): { pictures: PdfReport['pictures']; refused: [string, string][] } { return { pictures: this.report.pictures, refused: [...this.letters.refused] } }

  async look(page: PageDoc, size: Size, number: number, see: (objects: FabricObject[]) => void): Promise<void> {
    const objects = await reviveObjects(page.objects), canvas = new StaticCanvas(document.createElement('canvas'), { width: 1, height: 1, renderOnAddRemove: false, enableRetinaScaling: false, skipOffscreen: false })
    canvas.add(...objects)
    try {
      see(objects)
      await this.fontsOf(objects)
      const rec = new Recorder(this.supplies(new Shelf(), []))
      for (const o of objects) this.draw(rec, o, { canvas, size, number })
      this.bodies = []
    } finally { void canvas.dispose() }
  }

  private ink(rgb: [number, number, number], large: boolean): Ink { return inkOf(this.engine!, this.job.print.color, rgb, large) }

  /** A colour space of its own for a special ink, with what to use when a printer does not have it. */
  private separation(name: string, stand: string): number {
    const known = this.sharedSpaces.get(name)
    if (known) return known
    const fn = this.file.add(`<</FunctionType 2/Domain[0 1]/C0[0 0 0 0]/C1[${stand}]/N 1>>`)
    const id = this.file.add(`[/Separation ${pdfName(name)}/DeviceCMYK ${fn} 0 R]`)
    this.sharedSpaces.set(name, id)
    return id
  }
  private srgb: number | null = null
  private async screenSpace(): Promise<number> {
    if (this.srgb) return this.srgb
    const data = await profileData('srgb'), p = this.file.add('<</N 3/Alternate/DeviceRGB/Filter/FlateDecode>>', await this.worker.pack(data))
    return (this.srgb = this.file.add(`[/ICCBased ${p} 0 R]`))
  }

  private supplies(shelf: Shelf, later: { id: number; p: Picture }[]): Supplies {
    const { print } = this.job, name = (map: Map<string, number>, prefix: string, key: string, make: () => number) => { const full = `${prefix}${key}`; if (!map.has(full)) map.set(full, make()); return full }
    return {
      area: (10 / MM_PER_INCH) * print.ppi,
      color: (rgb, stroke, large) => {
        const spot = spotFor(print.color, toHex({ r: rgb[0], g: rgb[1], b: rgb[2] }))
        if (this.engine && spot) {
          const key = name(shelf.spaces, 'S', String(print.color.spots.indexOf(spot)), () => this.separation(spot.name, this.ink(rgb, false).map(num).join(' ')))
          if (!this.report.spots.includes(spot.name)) this.report.spots.push(spot.name)
          return stroke ? `/${key} CS 1 SCN` : `/${key} cs 1 scn`
        }
        if (this.engine) return `${this.ink(rgb, large).map(num).join(' ')} ${stroke ? 'K' : 'k'}`
        shelf.spaces.set('RGB', this.srgb!)
        return `/RGB ${stroke ? 'CS' : 'cs'} ${rgb.map((v) => num(v / 255)).join(' ')} ${stroke ? 'SCN' : 'scn'}`
      },
      alpha: (fill, stroke, blend = '') => `/${name(shelf.states, 'G', `${Math.round(fill * 1000)}_${Math.round(stroke * 1000)}${blend}`, () => this.file.add(`<</Type/ExtGState/ca ${num(fill)}/CA ${num(stroke)}${blend && `/BM/${blend}`}>>`))}`,
      gradient: (g) => `/${name(shelf.shadings, 'H', String(++this.count), () => this.shading(g))}`,
      picture: (p) => { const id = this.file.reserve(); later.push({ id, p }); return `/${name(shelf.objects, 'I', String(++this.count), () => id)}` },
      letters: (style, text) => this.letters.write(style, text, shelf.fonts),
      form: (body) => { const id = this.file.reserve(); this.bodies.push({ id, body }); return `/${name(shelf.objects, 'X', String(++this.count), () => id)}` },
    }
  }
  private bodies: { id: number; body: string }[] = []
  private resources(shelf: Shelf, body: string): number {
    const id = this.file.reserve()
    this.shelves.push({ id, shelf, names: new Set([...body.matchAll(/\/([A-Za-z]\w*)/g)].map((m) => m[1])) })
    return id
  }

  /** Blends are worked out on screen and then turned into inks step by step, so they look the same in between. */
  private shading(g: PdfGradient): number {
    const stops = [...g.stops].sort((a, b) => a.at - b.at).map((s) => ({ at: Math.min(1, Math.max(0, s.at)), c: parseColor(s.color) }))
    if (!stops.length || stops.some((s) => !s.c || s.c.a < 1)) throw new NotVector('gradient')
    const N = 256, rgb = new Uint8Array(N * 3)
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), j = stops.findIndex((s) => s.at >= t), b = stops[j < 0 ? stops.length - 1 : j], a = j > 0 ? stops[j - 1] : b, f = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1
      rgb.set([a.c!.r + (b.c!.r - a.c!.r) * f, a.c!.g + (b.c!.g - a.c!.g) * f, a.c!.b + (b.c!.b - a.c!.b) * f].map(Math.round), i * 3)
    }
    const data = this.engine ? this.engine.cmyk(rgb) : rgb, n = this.engine ? 4 : 3
    const fn = this.file.add(`<</FunctionType 0/Domain[0 1]/Range[${Array(n).fill('0 1').join(' ')}]/Size[${N}]/BitsPerSample 8>>`, data)
    return this.file.add(`<</ShadingType ${g.kind === 'linear' ? 2 : 3}/ColorSpace ${this.engine ? '/DeviceCMYK' : `${this.srgb} 0 R`}/Coords[${g.coords.map(num).join(' ')}]/Function ${fn} 0 R/Extend[true true]>>`)
  }

  /** Addresses of pictures that are drawings, which can be drawn at any size. */
  private async drawings(): Promise<Set<string>> {
    if (this.vectors) return this.vectors
    const ids = new Set(JSON.stringify(this.job.pages).match(/(?<="assetId":")[^"]+/g) ?? [])
    const list = useLibrary.getState().assets.filter((a) => ids.has(a.id) && a.mime === 'image/svg+xml')
    return (this.vectors = new Set((await Promise.all(list.map((a) => assetUrl(a.id)))).filter((u): u is string => !!u)))
  }

  async page(page: PageDoc, size: Size, number: number): Promise<number> {
    if (!this.engine) await this.screenSpace()
    const shelf = new Shelf(), later: { id: number; p: Picture }[] = []
    const [objects, bg] = await Promise.all([reviveObjects(page.objects), backgroundObject(page.background, size.width, size.height, this.bleed)])
    const canvas = new StaticCanvas(document.createElement('canvas'), { width: 1, height: 1, renderOnAddRemove: false, enableRetinaScaling: false, skipOffscreen: false })
    canvas.add(bg, ...objects)
    try {
      await this.fontsOf([bg, ...objects])
      const rec = new Recorder(this.supplies(shelf, later)), at = { canvas, size, number }
      for (const o of [bg, ...objects]) { this.draw(rec, o, at); this.job.signal.throwIfAborted() }
      const drawings = await this.drawings()
      for (const { id, p } of later) { await this.picture(id, p, drawings); this.job.signal.throwIfAborted() }
      const b = this.bleed, box = `[${[-b, -b, size.width + b, size.height + b].map(num).join(' ')}]`, space = this.engine ? '/DeviceCMYK' : `${this.srgb} 0 R`
      for (const { id, body } of this.bodies) this.file.set(id, `<</Type/XObject/Subtype/Form/BBox${box}/Resources ${this.resources(shelf, body)} 0 R/Group<</S/Transparency/CS ${space}/I true>>/Filter/FlateDecode>>`, await this.worker.pack(bytes(body)))
      this.bodies = []
      return this.file.add(`<</Type/XObject/Subtype/Form/BBox${box}/Resources ${this.resources(shelf, rec.text)} 0 R/Filter/FlateDecode>>`, await this.worker.pack(bytes(rec.text)))
    } finally { void canvas.dispose() }
  }

  private async fontsOf(list: FabricObject[]): Promise<void> {
    for (const o of list) {
      if (o instanceof Group) await this.fontsOf(o.getObjects())
      if (!(o instanceof Textbox)) continue
      const styles = new Map<string, { family: string; weight: number; italic: boolean }>(), add = (s: { fontFamily?: string; fontWeight?: string | number; fontStyle?: string }) => {
        const w = s.fontWeight ?? o.fontWeight, f = { family: s.fontFamily ?? o.fontFamily, weight: w === 'bold' ? 700 : w === 'normal' ? 400 : Number(w) || 400, italic: (s.fontStyle ?? o.fontStyle) !== 'normal' && (s.fontStyle ?? o.fontStyle) !== '' }
        styles.set(JSON.stringify(f), f)
      }
      add({})
      for (const line of Object.values(o.styles ?? {})) for (const s of Object.values(line)) add(s)
      for (const s of styles.values()) await this.letters.prepare(s, o.text)
    }
  }

  private draw(rec: Recorder, o: FabricObject, at: { canvas: StaticCanvas; size: Size; number: number }): void {
    if (!o.visible || o.opacity <= 0 || o.excludeFromExport) return
    // The shadow is faded on its own, so it shows through a see-through element as it does on the screen.
    // PDF knows the same ways of mixing as the screen, under slightly different names.
    const mix = blended(o) ? pdfBlend(o.globalCompositeOperation) : undefined
    const fade = (draw: () => void) => { if (o.opacity < 1 || mix) rec.faded(o.opacity, draw, mix); else draw() }
    if (o.shadow) fade(() => this.shadow(rec, o, at))
    fade(() => this.shape(rec, o, at))
  }

  private shape(rec: Recorder, o: FabricObject, at: { canvas: StaticCanvas; size: Size; number: number }): void {
    const mark = rec.mark(), { shadow } = o, clipPath = o.clipPath as FabricObject | undefined
    try {
      if (baseOf(o)) throw new NotVector('clip')
      rec.save()
      rec.transform(...(o.calcOwnMatrix() as Matrix))
      if (o instanceof Group) {
        if (clipPath) this.clip(rec, clipPath)
        ;(o as unknown as { _renderBackground(c: unknown): void })._renderBackground(rec)
        for (const child of o.getObjects()) this.draw(rec, child, at)
      } else {
        o.shadow = null
        const ctx = rec as unknown as CanvasRenderingContext2D, edge = o instanceof DesignImage ? o.outline : null, { stroke } = o
        if (clipPath) { rec.save(); this.clip(rec, clipPath); o.clipPath = undefined; if (edge) o.stroke = null }
        o.drawObject(ctx, false, {} as never)
        if (clipPath) { rec.restore(); o.clipPath = clipPath; o.stroke = stroke }
        if (edge) this.edge(rec, o, edge)
      }
      rec.restore()
    } catch (e) {
      if (!(e instanceof NotVector)) throw e
      o.clipPath = clipPath; o.shadow = shadow
      rec.rewind(mark)
      this.asPicture(rec, o, at, e.message)
    } finally { o.shadow = shadow; o.clipPath = clipPath }
  }

  private clip(rec: Recorder, c: FabricObject): void {
    if (c.inverted || c.absolutePositioned || !(c instanceof Path || c instanceof Rect) || c.clipPath) throw new NotVector('clip')
    const before = rec.getTransform()
    rec.tracing = true
    try {
      rec.transform(...(c.calcOwnMatrix() as Matrix))
      rec.beginPath()
      ;(c as unknown as { _render(x: unknown): void })._render(rec)
    } finally { rec.tracing = false; rec.setMatrix(before) }
    rec.clip()
  }

  /** The border of a masked photo, which follows the mask. */
  private edge(rec: Recorder, o: FabricObject, d: string): void {
    const k = o.strokeUniform ? o.getObjectScaling() : { x: 1, y: 1 }, line = new Path(d, { strokeWidth: 0 })
    rec.save()
    rec.beginPath()
    for (const [op, ...v] of line.path as [string, ...number[]][]) {
      if (op === 'M') rec.moveTo(v[0], v[1]); else if (op === 'L') rec.lineTo(v[0], v[1]); else if (op === 'C') rec.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]); else if (op === 'Q') rec.quadraticCurveTo(v[0], v[1], v[2], v[3]); else rec.closePath()
    }
    rec.scale(1 / k.x, 1 / k.y)
    Object.assign(rec, { lineWidth: o.strokeWidth, lineCap: o.strokeLineCap, lineJoin: o.strokeLineJoin, miterLimit: o.strokeMiterLimit, lineDashOffset: o.strokeDashOffset, strokeStyle: o.stroke })
    if (o.strokeDashArray?.length) rec.setLineDash(o.strokeDashArray)
    rec.stroke()
    rec.restore()
  }

  /** An element alone, without its shadow, at a sharpness in dots per inch. `spread` leaves room around it. */
  private paint(o: FabricObject, at: { canvas: StaticCanvas; size: Size }, dpi: number, spread = 0): { image: HTMLCanvasElement; x: number; y: number; w: number; h: number; s: number } | null {
    o.setCoords()
    const r = o.getBoundingRect(), b = this.bleed + spread, x = Math.max(-b, r.left - 2), y = Math.max(-b, r.top - 2)
    const w = Math.min(at.size.width + b, r.left + r.width + 2) - x, h = Math.min(at.size.height + b, r.top + r.height + 2) - y
    if (w <= 0 || h <= 0) return null
    const s = Math.min(dpi / this.job.print.ppi, 8000 / Math.max(w, h)), image = document.createElement('canvas')
    image.width = Math.max(1, Math.ceil(w * s)); image.height = Math.max(1, Math.ceil(h * s))
    const ctx = image.getContext('2d')!, { shadow, opacity } = o, above: [FabricObject, number][] = []
    for (let g: FabricObject | undefined = o.group; g; g = g.group) above.push([g, g.opacity])
    at.canvas.setViewportTransform([s, 0, 0, s, 0, 0])
    try {
      o.shadow = null; o.opacity = 1
      for (const [g] of above) g.opacity = 1
      ctx.setTransform(s, 0, 0, s, -x * s, -y * s)
      o.render(ctx)
    } finally { o.shadow = shadow; o.opacity = opacity; for (const [g, v] of above) g.opacity = v }
    this.own.add(image)
    return { image, x, y, w: image.width / s, h: image.height / s, s }
  }

  private place(rec: Recorder, image: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
    const before = rec.getTransform()
    rec.setMatrix(IDENTITY)
    rec.drawImage(image, x, y, w, h)
    rec.setMatrix(before)
  }

  private asPicture(rec: Recorder, o: FabricObject, at: { canvas: StaticCanvas; size: Size; number: number }, why: string): void {
    if (this.maybe) {
      const p = this.paint(o, at, Math.max(this.job.print.dpi, 150))
      if (!p) return
      this.place(rec, p.image, p.x, p.y, p.w, p.h)
    }
    this.report.pictures.push({ page: at.number + 1, id: (o as CObject).id, name: objectName(o as CObject), why: WHY[why] ?? 'an effect' })
  }

  /** Shadows are soft pictures in every print file. They are added under the element, which itself stays sharp. */
  private shadow(rec: Recorder, o: FabricObject, at: { canvas: StaticCanvas; size: Size; number: number }): void {
    if (!this.maybe) return
    const sh = o.shadow!, k = sh.nonScaling ? { x: 1, y: 1 } : o.getObjectScaling(), blur = (sh.blur * (k.x + k.y)) / 2, dx = sh.offsetX * k.x, dy = sh.offsetY * k.y
    const p = this.paint(o, at, Math.min(150, this.job.print.dpi), blur + Math.max(Math.abs(dx), Math.abs(dy)))
    if (!p) return
    const pad = Math.ceil(blur * 1.5 * p.s) + 2, out = document.createElement('canvas'), far = p.image.width + pad * 2 + 10
    out.width = p.image.width + pad * 2; out.height = p.image.height + pad * 2
    const g = out.getContext('2d')!
    // The element itself is drawn out of sight; only its shadow falls on the picture.
    g.shadowColor = sh.color; g.shadowBlur = blur * p.s; g.shadowOffsetX = far; g.shadowOffsetY = 0
    g.drawImage(p.image, pad - far, pad)
    this.own.add(out)
    this.place(rec, out, p.x - pad / p.s + dx, p.y - pad / p.s + dy, out.width / p.s, out.height / p.s)
  }

  private async picture(id: number, p: Picture, drawings: Set<string>): Promise<void> {
    const { print, quality } = this.job, wanted = (px: number) => (px / print.ppi) * print.dpi, src = p.from instanceof HTMLImageElement ? p.from.src : ''
    const drawn = src.startsWith('data:image/svg') || drawings.has(src), own = this.own.has(p.from as object)
    // Never more than the photo has, and no more than the press can show.
    const fit = (have: number, want: number) => Math.min(9000, Math.max(1, Math.round(drawn ? want : own || have <= want * 1.5 ? have : want)))
    const c = document.createElement('canvas')
    c.width = fit(Math.abs(p.sw), wanted(p.w)); c.height = fit(Math.abs(p.sh), wanted(p.h))
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.imageSmoothingQuality = 'high'
    g.drawImage(p.from, p.sx, p.sy, p.sw, p.sh, 0, 0, c.width, c.height)
    const photo = !own && !drawn, done = await this.worker.image(g.getImageData(0, 0, c.width, c.height), photo ? quality : 0)
    if (photo) this.report.images++
    const { width, height } = c
    c.width = 0
    const mask = done.mask && this.file.add(`<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode>>`, done.mask)
    this.file.set(id, `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace ${done.channels === 4 ? '/DeviceCMYK' : `${this.srgb} 0 R`}/BitsPerComponent 8/Filter/${done.filter}${mask ? `/SMask ${mask} 0 R` : ''}>>`, done.data)
  }

  /* Pages of the file */

  async finish(forms: { ref: number; w: number; h: number }[]): Promise<{ blob: Blob; report: PdfReport }> {
    const { job, file } = this, { print } = job, { color } = print, pages: number[] = [], tree = file.reserve()
    const room = job.marks ? markRoom(print) : print.bleed
    const info: FontUse = { style: { family: 'Poppins', weight: 400, italic: false }, used: new Set() }
    const stamp = new Date()
    if (job.marks && print.marks.info) await this.letters.prepare(info.style, `${job.title} Aa`)
    const sheets = job.layout === 'sheets' ? bookletSheets(forms.length) : null
    const faces = sheets ? sheets.map(([a, b], i) => ({ parts: [a, b], label: `Sheet ${Math.floor(i / 2) + 1}, ${i % 2 ? 'inside' : 'outside'}`, number: i })) : forms.map((_, i) => ({ parts: [i], label: `Page ${job.numbers[i] + 1}`, number: job.numbers[i] }))
    const shelf = new Shelf(), rec = new Recorder(this.supplies(shelf, []))
    forms.forEach((f, i) => shelf.objects.set(`P${i}`, f.ref))
    // Every plate prints its marks, so the printer can see whether the inks are lined up.
    shelf.spaces.set('All', this.separation('All', '1 1 1 1'))
    for (const face of faces) {
      const own = forms[face.parts.find((p) => p !== null)!], { w, h } = paperOf({ width: own.w, height: own.h }, print), W = w * face.parts.length
      const media = [W + room * 2, h + room * 2], body: string[] = [], X = room * PT, Y = (room + h) * PT, kx = (w * PT) / own.w, ky = (h * PT) / own.h
      face.parts.forEach((i, side) => {
        if (i === null) return
        // Next to the fold, a page ends at the fold: its bleed there would cover the page beside it.
        const two = face.parts.length === 2, b = print.bleed, left = two && side === 1 ? w : side * w - b, right = two && side === 0 ? w : (side + 1) * w + b
        body.push(`q ${[left, -b, right - left, h + b * 2].map((v, j) => num((j === 0 ? v + room : j === 1 ? v + room : v) * PT)).join(' ')} re W n ${num5(kx)} 0 0 ${num5(-ky)} ${num(X + side * w * PT)} ${num(Y)} cm /P${i} Do Q`)
      })
      if (job.marks) body.push(this.marks(rec, W, h, room, face.label, stamp, sheets ? [w] : foldsOf(print, w, h, face.number % 2 === 1).filter((l) => l.axis === 'x').map((l) => l.at), sheets ? [] : foldsOf(print, w, h, face.number % 2 === 1).filter((l) => l.axis === 'y').map((l) => l.at), info))
      const box = (d: number) => `[${[room - d, room - d, room + W + d, room + h + d].map((v) => num(v * PT)).join(' ')}]`
      const words = body.join('\n'), content = file.add('<</Filter/FlateDecode>>', await this.worker.pack(bytes(words)))
      pages.push(file.add(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${num(media[0] * PT)} ${num(media[1] * PT)}]/BleedBox${box(print.bleed)}/TrimBox${box(0)}/Resources ${this.resources(shelf, words)} 0 R/Contents ${content} 0 R/Group<</S/Transparency/CS ${this.engine ? '/DeviceCMYK' : `${this.srgb} 0 R`}/I true>>>>`))
      if (!this.report.pages++) Object.assign(this.report, { trim: [W, h], media })
    }
    const fonts = await this.letters.finish(file, (d) => this.worker.pack(d))
    const list = (m: Iterable<[string, number | undefined]>, names: Set<string>) => [...m].filter(([n, v]) => v && names.has(n)).map(([n, v]) => `/${n} ${v} 0 R`).join('')
    for (const { id, shelf: s, names } of this.shelves) file.set(id, `<</Font<<${list([...s.fonts].map((f) => [f, fonts.get(f)] as [string, number | undefined]), names)}>>/ExtGState<<${list(s.states, names)}>>/ColorSpace<<${list(s.spaces, names)}>>/Shading<<${list(s.shadings, names)}>>/XObject<<${list(s.objects, names)}>>>>`)
    file.set(tree, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((p) => `${p} 0 R`).join(' ')}]>>`)
    const root = file.reserve()
    let intent = ''
    if (this.engine) {
      const known = PROFILE_LIST.find((p) => p.id === color.profile), name = profileName(color)
      const profile = file.add('<</N 4/Alternate/DeviceCMYK/Filter/FlateDecode>>', await this.worker.pack(await profileData(color.profile)))
      intent = `/OutputIntents[<</Type/OutputIntent/S/GTS_PDFX/OutputConditionIdentifier${pdfText(known?.condition ?? 'Custom')}${known ? '/RegistryName(http://www.color.org)' : ''}/OutputCondition${pdfText(known?.outline ?? name)}/Info${pdfText(known?.outline ?? name)}/DestOutputProfile ${profile} 0 R>>]`
    }
    const iso = stamp.toISOString().slice(0, 19), when = `(D:${iso.replace(/[-T:]/g, '')}Z)`, id = crypto.randomUUID().replace(/-/g, '').toUpperCase()
    const xmp = file.add('<</Type/Metadata/Subtype/XML>>', bytes(metadata(job.title, `${iso}Z`, id)))
    file.set(root, `<</Type/Catalog/Pages ${tree} 0 R/Metadata ${xmp} 0 R${intent}/ViewerPreferences<</PrintScaling/None/DisplayDocTitle true>>>>`)
    const about = file.add(`<</Title${pdfText(job.title)}/Creator(CANVIO)/Producer(CANVIO)/CreationDate${when}/ModDate${when}/Trapped/False>>`)
    this.report.fonts = this.letters.names
    return { blob: file.build(root, about, id), report: this.report }
  }

  /** Everything outside the cut, in millimetres from the top left of the trimmed page. */
  private marks(rec: Recorder, w: number, h: number, room: number, label: string, stamp: Date, across: number[], down: number[], info: FontUse): string {
    const { print, title } = this.job, m = print.marks, out = [`q ${num5(PT)} 0 0 ${num5(-PT)} ${num(room * PT)} ${num((room + h) * PT)} cm /All CS 1 SCN /All cs 1 scn ${num(MARK.weight)} w`], from = Math.max(print.bleed, MARK.gap), to = from + MARK.length
    const line = (a: number, b: number, c: number, d: number) => out.push(`${num(a)} ${num(b)} m ${num(c)} ${num(d)} l S`)
    if (m.crop) {
      for (const l of cropMarks(w, h, print.bleed)) line(...l)
      if (across.length || down.length) {
        out.push('[1 0.7] 0 d')
        for (const x of across) { line(x, -to, x, -from); line(x, h + from, x, h + to) }
        for (const y of down) { line(-to, y, -from, y); line(w + from, y, w + to, y) }
        out.push('[] 0 d')
      }
    }
    if (m.registration) for (const [x, y] of targets(w, h, print.bleed)) {
      const r = 1.5, k = r * 0.5523
      out.push(`${num(x + r)} ${num(y)} m ${[[r, k, k, r, 0, r], [-k, r, -r, k, -r, 0], [-r, -k, -k, -r, 0, -r], [k, -r, r, -k, r, 0]].map((c) => `${c.map((v, i) => num(v + (i % 2 ? y : x))).join(' ')} c`).join(' ')} S`)
      line(x - 2.5, y, x + 2.5, y); line(x, y - 2.5, x, y + 2.5)
    }
    if (m.bars) {
      const inks = this.engine ? ['1 0 0 0 k', '0 1 0 0 k', '0 0 1 0 k', '0 0 0 1 k', '0.5 0 0 0 k', '0 0.5 0 0 k', '0 0 0.5 0 k', '0 0 0 0.5 k', '1 1 0 0 k', '0 1 1 0 k', '1 0 1 0 k'] : ['1 0 0 rg', '0 1 0 rg', '0 0 1 rg', '0 g', '0.5 g']
      const wide = Math.min(4, (w / 2 - 8) / inks.length)
      if (wide > 1) inks.forEach((c, i) => out.push(`q ${c} ${num(3 + i * wide)} ${num(-from - 4.5)} ${num(wide)} 4 re f Q`))
    }
    if (m.info) {
      const size = 2, max = w / 2 - 8, words = `${title}  ${label}  ${stamp.toISOString().slice(0, 10)}  ${this.engine ? profileName(print.color) : 'sRGB'}`
      const keep = rec.mark(), measure = (t: string) => { rec.font = `normal 400 20px "Poppins"`; return (rec.measureText(t).width / 20) * size }
      let t = this.letters.write(info.style, words, info.used) ? words : words.replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '?')
      while (t.length > 4 && measure(t) > max) t = t.replace(/\s*\S+$/, '') || t.slice(0, -2)
      if (max > 6) {
        const runs = this.letters.write(info.style, t, info.used)
        // All marks share one shelf, filled by the recorder's supplies.
        if (runs) { rec.font = `normal 400 ${size}px "Poppins"`; rec.fillStyle = '#000000'; rec.fillText(t, 3, h + from + 3.5); out.push(rec.text) }
      }
      rec.rewind(keep)
    }
    out.push('Q')
    return out.join('\n')
  }
}
interface FontUse { style: { family: string; weight: number; italic: boolean }; used: Set<string> }
const num5 = (v: number): string => v.toFixed(7).replace(/\.?0+$/, '') || '0'
const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const metadata = (title: string, when: string, id: string) => `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/">
<dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${when}</xmp:CreateDate><xmp:ModifyDate>${when}</xmp:ModifyDate><xmp:MetadataDate>${when}</xmp:MetadataDate><xmp:CreatorTool>CANVIO</xmp:CreatorTool><pdf:Producer>CANVIO</pdf:Producer><pdf:Trapped>False</pdf:Trapped>
<xmpMM:DocumentID>uuid:${id}</xmpMM:DocumentID><xmpMM:InstanceID>uuid:${id}</xmpMM:InstanceID><xmpMM:RenditionClass>default</xmpMM:RenditionClass><xmpMM:VersionID>1</xmpMM:VersionID>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`

