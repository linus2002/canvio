import { Circle, FabricImage, FabricObject, FabricText, Group, Path, Rect, Textbox, util, type TMat2D } from 'fabric'
import pptxgen from 'pptxgenjs'
import type { CObject } from '@/editor/canvas/fabric'
import { renderPage, reviveObjects } from '@/editor/canvas/render'
import { DesignText } from '@/editor/text/DesignText'
import { TRANSITION_SECONDS } from '@/features/animation/engine'
import { plotSize } from '@/editor/elements/chartSvg'
import { PALETTE } from '@/features/sheets/plot'
import type { ChartSpec, PageDoc, TransitionKind } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import { ExportCancelled, breathe } from './movie'
import type { ExportJob } from './exporters'

type Slide = pptxgen.Slide
/** One slide being written. `k` turns design pixels into inches. */
interface Sheet { deck: pptxgen; slide: Slide; k: number; sharp: number }
type Point = { x: number; y: number }
type Points = NonNullable<pptxgen.ShapeProps['points']>

const PT = 72
const hex = (c: string) => toHex(parseColor(c) ?? { r: 0, g: 0, b: 0 }).slice(1)
const alpha = (c: string) => parseColor(c)?.a ?? 1
const seen = (c: unknown): c is string => typeof c === 'string' && !!c && (parseColor(c)?.a ?? 0) > 0
const turn = (a: number) => ((a % 360) + 360) % 360
const clear = (color: string, opacity: number) => Math.round((1 - alpha(color) * opacity) * 100)

/** What PowerPoint can draw by itself: plain paint, no cut-outs and no blending. */
const plainPaint = (o: FabricObject): boolean => !o.clipPath && (!o.fill || typeof o.fill === 'string') && (!o.stroke || typeof o.stroke === 'string') && o.globalCompositeOperation === 'source-over'
const isPlainText = (o: FabricObject): o is FabricText & CObject =>
  o instanceof FabricText && plainPaint(o) && !(o as CObject).textEffect && !(o as CObject).curve && !o.shadow && !(seen(o.stroke) && o.strokeWidth) && !o.flipX && !o.flipY && Math.abs(o.skewX) < 0.01
const isShape = (o: FabricObject): boolean => (o instanceof Path || o instanceof Rect || o instanceof Circle || o.isType('Polygon', 'Polyline', 'Line', 'Ellipse')) && plainPaint(o)

const line = (o: FabricObject, scale: number, k: number, opacity: number) => seen(o.stroke) && o.strokeWidth
  ? { color: hex(o.stroke), transparency: clear(o.stroke, opacity), width: o.strokeWidth * (o.strokeUniform ? 1 : scale) * k * PT, ...(o.strokeDashArray?.length ? { dashType: (o.strokeDashArray[0] <= o.strokeWidth * 1.2 ? 'sysDot' : 'dash') as 'dash' } : {}) }
  : undefined
const fill = (o: FabricObject, opacity: number) => (seen(o.fill) ? { color: hex(o.fill), transparency: clear(o.fill, opacity) } : undefined)
const shadow = (o: FabricObject, k: number) => {
  const s = o.shadow
  if (!s) return undefined
  return { type: 'outer' as const, color: hex(s.color), opacity: alpha(s.color), blur: Math.min(100, s.blur * k * PT), offset: Math.min(200, Math.hypot(s.offsetX, s.offsetY) * k * PT), angle: Math.round(turn((Math.atan2(s.offsetY, s.offsetX) * 180) / Math.PI)) }
}

/** Freeform outlines, with every point already where it belongs on the slide. */
function addOutline(p: Sheet, o: Path, m: TMat2D, opacity: number): void {
  const at = (x: number, y: number): Point => { const q = util.transformPoint({ x: x - o.pathOffset.x, y: y - o.pathOffset.y }, m); return { x: q.x * p.k, y: q.y * p.k } }
  const steps = util.makePathSimpler(o.path).map((c) => { const pts: Point[] = []; for (let i = 1; i < c.length; i += 2) pts.push(at(Number(c[i]), Number(c[i + 1]))); return { op: String(c[0]), pts } })
  const all = steps.flatMap((s) => s.pts)
  if (all.length < 2) return
  const x = Math.min(...all.map((q) => q.x)), y = Math.min(...all.map((q) => q.y))
  const w = Math.max(0.001, Math.max(...all.map((q) => q.x)) - x), h = Math.max(0.001, Math.max(...all.map((q) => q.y)) - y)
  const rel = (q: Point) => ({ x: Math.max(0, q.x - x), y: Math.max(0, q.y - y) })
  const points = steps.map(({ op, pts }) => {
    const r = pts.map(rel)
    if (op === 'M') return { ...r[0], moveTo: true }
    if (op === 'L') return r[0]
    if (op === 'C') return { ...r[2], curve: { type: 'cubic', x1: r[0].x, y1: r[0].y, x2: r[1].x, y2: r[1].y } }
    if (op === 'Q') return { ...r[1], curve: { type: 'quadratic', x1: r[0].x, y1: r[0].y } }
    return { close: true }
  }) as Points
  const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
  p.slide.addShape('custGeom' as pptxgen.ShapeType, { x, y, w, h, points, fill: fill(o, opacity), line: line(o, scale, p.k, opacity), shadow: shadow(o, p.k), objectName: (o as CObject).name })
}

function addShape(p: Sheet, o: FabricObject, m: TMat2D, opacity: number): void {
  const q = util.qrDecompose(m), straight = Math.abs(q.skewX) < 0.1
  if (straight && (o instanceof Rect || o instanceof Circle)) {
    const w = o.width * Math.abs(q.scaleX), h = o.height * Math.abs(q.scaleY), r = o instanceof Rect ? Math.min(o.rx * Math.abs(q.scaleX), w / 2, h / 2) : 0
    const T = p.deck.ShapeType
    p.slide.addShape(o instanceof Circle ? T.ellipse : r ? T.roundRect : T.rect, {
      x: (q.translateX - w / 2) * p.k, y: (q.translateY - h / 2) * p.k, w: w * p.k, h: h * p.k, rotate: turn(q.angle), ...(r ? { rectRadius: r * p.k } : {}),
      fill: fill(o, opacity), line: line(o, Math.abs(q.scaleX), p.k, opacity), shadow: shadow(o, p.k), objectName: (o as CObject).name,
    })
    return
  }
  if (o instanceof Path) return addOutline(p, o, m, opacity)
  // Other shapes are traced once and handled as an outline.
  const w = o.width / 2, h = o.height / 2
  const pts = (o as FabricObject & { points?: Point[]; pathOffset?: Point }).points, off = (o as FabricObject & { pathOffset?: Point }).pathOffset
  const l = o as FabricObject & { x1?: number; y1?: number; x2?: number; y2?: number; rx?: number; ry?: number }
  const d = pts && off ? `M${pts.map((a) => `${a.x - off.x} ${a.y - off.y}`).join('L')}${o.isType('Polygon') ? 'Z' : ''}`
    : o.isType('Line') ? `M${l.x1! <= l.x2! ? -w : w} ${l.y1! <= l.y2! ? -h : h}L${l.x1! <= l.x2! ? w : -w} ${l.y1! <= l.y2! ? h : -h}`
      : o instanceof Rect ? `M${-w} ${-h}H${w}V${h}H${-w}Z` : `M${-w} 0A${w} ${h} 0 0 1 ${w} 0A${w} ${h} 0 0 1 ${-w} 0Z`
  const traced = new Path(d, { fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth, strokeUniform: o.strokeUniform, strokeDashArray: o.strokeDashArray })
  addOutline(p, traced, util.multiplyTransformMatrices(m, [1, 0, 0, 1, traced.pathOffset.x, traced.pathOffset.y]), opacity)
}

/** Letters that share a look become one run, so mixed styles stay editable. */
function runs(o: FabricText, size: number, opacity: number): pptxgen.TextProps[] {
  const look = (s: Partial<{ fill: unknown; fontWeight: unknown; fontStyle: string; underline: boolean; linethrough: boolean; fontFamily: string; fontSize: number }>): pptxgen.TextPropsOptions => {
    const color = seen(s.fill ?? o.fill) ? String(s.fill ?? o.fill) : '#000000', weight = Number(s.fontWeight ?? o.fontWeight) || (String(s.fontWeight ?? o.fontWeight) === 'bold' ? 700 : 400)
    return {
      fontFace: s.fontFamily ?? o.fontFamily, fontSize: Math.round(((s.fontSize ?? o.fontSize) / o.fontSize) * size * 10) / 10, bold: weight >= 600, italic: (s.fontStyle ?? o.fontStyle) === 'italic',
      underline: (s.underline ?? o.underline) ? { style: 'sng' } : undefined, strike: (s.linethrough ?? o.linethrough) ? 'sngStrike' : undefined, color: hex(color), transparency: clear(color, opacity),
      charSpacing: (o.charSpacing / 1000) * size, ...(seen(o.textBackgroundColor) ? { highlight: hex(o.textBackgroundColor) } : {}),
    }
  }
  if (!Object.keys(o.styles).length) return [{ text: o.text, options: look({}) }]
  const out: { text: string; key: string; options: pptxgen.TextPropsOptions }[] = []
  const styles = util.stylesToArray(o.styles, o.text)
  let at = 0
  for (const g of o.graphemeSplit(o.text)) {
    const s = styles.find((x) => at >= x.start && at < x.end)?.style ?? {}, key = JSON.stringify(s), last = out.at(-1)
    if (last?.key === key) last.text += g
    else out.push({ text: g, key, options: look(s as object) })
    at++
  }
  return out.map(({ text, options }) => ({ text, options }))
}

function addText(p: Sheet, o: FabricText & CObject, m: TMat2D, opacity: number): void {
  const q = util.qrDecompose(m), sx = Math.abs(q.scaleX), sy = Math.abs(q.scaleY), size = o.fontSize * sy * p.k * PT
  const card = o instanceof DesignText ? o.cardPath() : null
  if (card) addOutline(p, card, util.multiplyTransformMatrices(m, util.composeMatrix({ scaleX: card.scaleX, scaleY: card.scaleY })), opacity)
  const pad = o.card ? o.card.pad * sx : 0
  // Single lines get spare room, so a slightly different font does not wrap them.
  const one = !(o instanceof Textbox) || o.textLines.length === 1 && !o.text.includes('\n')
  const align = o.textAlign.startsWith('justify') ? 'justify' : (o.textAlign as 'left' | 'center' | 'right')
  const w = o.width * sx - pad * 2, h = o.height * sy, room = one ? w * 0.06 + size / PT / p.k * 0.3 : 0
  const shift = align === 'center' ? 0 : align === 'right' ? -room / 2 : room / 2, a = (q.angle * Math.PI) / 180
  const cx = q.translateX + Math.cos(a) * shift, cy = q.translateY + Math.sin(a) * shift
  p.slide.addText(runs(o, size, opacity), {
    x: (cx - (w + room) / 2) * p.k, y: (cy - h / 2) * p.k, w: (w + room) * p.k, h: h * p.k, rotate: turn(q.angle), margin: 0, valign: o.card ? 'middle' : 'top', wrap: !one, align,
    lineSpacingMultiple: o.lineHeight * 0.94, paraSpaceAfter: (o.paragraphSpacing ?? 0) * size, objectName: o.name,
  })
}

/** Anything PowerPoint cannot draw becomes a picture of that one element, which can still be moved and resized. */
async function addPicture(p: Sheet, o: FabricObject): Promise<void> {
  const { angle } = o, at = o.getCenterPoint()
  o.set({ angle: 0 })
  o.setPositionByOrigin(at, 'center', 'center')
  const w = o.getScaledWidth(), h = o.getScaledHeight(), sharp = Math.min(p.sharp, 4000 / Math.max(w, h, 1))
  const c = o.toCanvasElement({ multiplier: sharp })
  const asJpeg = o instanceof FabricImage && !o.clipPath && !o.shadow && o.opacity === 1 && /^data:image\/jpe?g/.test(o.getSrc())
  const data = c.toDataURL(asJpeg ? 'image/jpeg' : 'image/png', 0.92)
  const iw = c.width / sharp, ih = c.height / sharp
  p.slide.addImage({ data, x: (at.x - iw / 2) * p.k, y: (at.y - ih / 2) * p.k, w: iw * p.k, h: ih * p.k, rotate: turn(angle), altText: (o as CObject).name, objectName: (o as CObject).name })
  c.width = c.height = 0
}

/** A PowerPoint chart with its own data sheet. */
function addChart(p: Sheet, o: FabricObject, s: ChartSpec): void {
  const q = util.qrDecompose(o.calcTransformMatrix()), sx = Math.abs(q.scaleX), size = Math.max(6, Math.round((Math.min(s.width, s.height * 1.5) / 28) * sx * p.k * PT))
  const c = o.getCenterPoint(), w = s.width * sx, h = s.height * Math.abs(q.scaleY)
  const labels = s.rows.map((r) => r.label), text = hex(s.textColor), round = s.kind === 'pie' || s.kind === 'donut', pair = s.kind === 'compare'
  if (s.plot) return addPlot(p, o, s, { x: (c.x - w / 2) * p.k, y: (c.y - h / 2) * p.k, w: w * p.k, h: h * p.k }, sx)
  const data = [{ name: pair ? (s.series?.[0] ?? 'First') : 'Value', labels, values: s.rows.map((r) => Math.max(0, r.value)) }, ...(pair ? [{ name: s.series?.[1] ?? 'Second', labels, values: s.rows.map((r) => Math.max(0, r.other ?? 0)) }] : [])]
  const T = p.deck.ChartType, type = s.kind === 'pie' ? T.pie : s.kind === 'donut' ? T.doughnut : s.kind === 'line' ? T.line : s.kind === 'area' ? T.area : T.bar
  p.slide.addChart(type, data, {
    x: (c.x - w / 2) * p.k, y: (c.y - h / 2) * p.k, w: w * p.k, h: h * p.k, altText: (o as CObject).name ?? 'Chart',
    chartColors: (round ? s.rows.map((_, i) => s.colors[i % s.colors.length]) : s.colors.slice(0, pair ? 2 : 1)).map(hex), barDir: s.kind === 'bar' ? 'bar' : 'col', barGapWidthPct: 65, holeSize: 58,
    catAxisLabelFontFace: 'Poppins', valAxisLabelFontFace: 'Poppins', catAxisLabelFontSize: size, valAxisLabelFontSize: size, catAxisLabelColor: text, valAxisLabelColor: text, catAxisOrientation: (s.kind === 'bar' ? 'maxMin' : 'minMax') as 'minMax',
    valAxisHidden: s.kind === 'bar', valGridLine: s.kind === 'bar' ? { style: 'none' } : { color: 'D9D9D9', size: 0.75 }, catGridLine: { style: 'none' }, valAxisMinVal: 0,
    showValue: s.showValues && !round, showPercent: s.showValues && round, dataLabelFontFace: 'Poppins', dataLabelFontSize: size, dataLabelColor: round ? 'FFFFFF' : text, dataLabelFontBold: true, dataLabelPosition: round || s.kind === 'area' ? undefined : s.kind === 'line' ? 't' : 'outEnd',
    showLegend: round || pair, legendPos: pair ? 't' : 'r', legendFontFace: 'Poppins', legendFontSize: size, legendColor: text, lineSize: 3, lineDataSymbolSize: 8, chartColorsOpacity: s.kind === 'area' ? 40 : undefined,
  })
}

/** A chart from a spreadsheet, with all its series. */
function addPlot(p: Sheet, o: FabricObject, s: ChartSpec, at: { x: number; y: number; w: number; h: number }, sx: number): void {
  const g = s.plot!, T = p.deck.ChartType, round = g.kind === 'pie' || g.kind === 'donut', text = hex(s.textColor), size = Math.max(6, Math.round(plotSize(s) * sx * p.k * PT))
  const type = ({ pie: T.pie, donut: T.doughnut, line: T.line, area: T.area, radar: T.radar } as unknown as Record<string, typeof T.bar>)[g.kind] ?? T.bar, list = round ? g.series.slice(0, 1) : g.series
  const color = (i: number) => hex(g.colors[i] ?? PALETTE[i] ?? '#a79fb3'), below = g.series.some((x) => x.values.some((v) => v !== null && v < 0)), pos = ({ top: 't', bottom: 'b', right: 'r' } as const)[g.legend as 'top'] ?? 'b'
  p.slide.addChart(type, list.map((x) => ({ name: x.name, labels: g.labels, values: x.values as number[] })), {
    ...at, altText: (o as CObject).name ?? (g.title || 'Chart'), showTitle: !!g.title, title: g.title || undefined, titleFontFace: 'Poppins', titleFontSize: Math.round(size * 1.3), titleColor: text,
    chartColors: (round ? g.labels : list).map((_, i) => color(i)), barDir: g.kind === 'bar' ? 'bar' : 'col', barGrouping: g.stacked ? 'stacked' : 'clustered', barGapWidthPct: 65, holeSize: 58, radarStyle: 'marker',
    catAxisLabelFontFace: 'Poppins', valAxisLabelFontFace: 'Poppins', catAxisLabelFontSize: size, valAxisLabelFontSize: size, catAxisLabelColor: text, valAxisLabelColor: text, catAxisOrientation: (g.kind === 'bar' ? 'maxMin' : 'minMax') as 'minMax',
    valAxisLabelFormatCode: g.nf && g.nf !== 'General' ? g.nf : undefined, valGridLine: { color: 'D9D9D9', size: 0.75 }, catGridLine: { style: 'none' }, valAxisMinVal: g.min ?? (below || g.kind === 'line' ? undefined : 0), valAxisMaxVal: g.max,
    showCatAxisTitle: !!g.xTitle, catAxisTitle: g.xTitle, catAxisTitleFontFace: 'Poppins', catAxisTitleFontSize: size, catAxisTitleColor: text, showValAxisTitle: !!g.yTitle, valAxisTitle: g.yTitle, valAxisTitleFontFace: 'Poppins', valAxisTitleFontSize: size, valAxisTitleColor: text,
    showValue: !!g.values && !round, showPercent: !!g.values && round, dataLabelFontFace: 'Poppins', dataLabelFontSize: size, dataLabelColor: round ? 'FFFFFF' : text, dataLabelFormatCode: round ? '0%' : g.nf && g.nf !== 'General' ? g.nf : undefined,
    showLegend: g.legend !== 'none' && (round || list.length > 1), legendPos: pos, legendFontFace: 'Poppins', legendFontSize: size, legendColor: text, lineSize: 2, lineSmooth: !!g.smooth, lineDataSymbolSize: 6, chartColorsOpacity: g.kind === 'area' ? 40 : undefined,
  })
}
/** PowerPoint charts of two kinds at once, and scatter plots, come out differently. Those stay pictures. */
const asChart = (s: ChartSpec): boolean => (s.plot ? s.plot.kind !== 'combo' && s.plot.kind !== 'scatter' && s.plot.labels.length > 0 && s.plot.series.length > 0 : s.kind !== 'progress')

const hasShadow = (o: FabricObject): boolean => !!o.shadow || (o instanceof Group && o.getObjects().some(hasShadow))
/** Groups whose every part PowerPoint can draw. Very detailed artwork stays one picture. */
const drawable = (o: FabricObject, left = { n: 60 }): boolean => {
  if (--left.n < 0 || o.clipPath) return false
  return o instanceof Group ? !hasShadow(o) && o.getObjects().every((x) => !x.visible || drawable(x, left)) : isPlainText(o) || isShape(o)
}

async function addObject(p: Sheet, o: FabricObject, opacity = 1): Promise<void> {
  if (!o.visible) return
  const c = o as CObject, m = o.calcTransformMatrix(), seenAt = opacity * o.opacity
  if (c.kind === 'chart' && c.chart && asChart(c.chart) && Math.abs(turn(o.angle)) < 0.1 && seenAt === 1) return addChart(p, o, c.chart)
  if (isPlainText(o)) return addText(p, o, m, seenAt)
  if (isShape(o)) return addShape(p, o, m, seenAt)
  if (o instanceof Group && (c.kind === 'group' || drawable(o)) && !o.clipPath && !o.shadow && !(c.kind === 'graphic' && !drawable(o))) {
    for (const x of o.getObjects()) {
      if (isPlainText(x) || isShape(x) || x instanceof Group) await addObject(p, x, seenAt)
      else await addLoose(p, x, seenAt)
    }
    return
  }
  await addPicture(p, o)
}

/** A picture inside a group, taken out at its place on the page. */
async function addLoose(p: Sheet, o: FabricObject, opacity: number): Promise<void> {
  if (!o.visible) return
  const m = o.calcTransformMatrix(), copy = await o.clone(), q = util.qrDecompose(m)
  copy.set({ ...q, flipX: false, flipY: false, opacity: opacity * o.opacity })
  copy.setPositionByOrigin(new (o.getCenterPoint().constructor as new (x: number, y: number) => ReturnType<FabricObject['getCenterPoint']>)(q.translateX, q.translateY), 'center', 'center')
  await addPicture(p, copy)
}

const JOINS: Partial<Record<TransitionKind, string>> = { fade: '<p:fade/>', dip: '<p:fade thruBlk="1"/>', slide: '<p:cover dir="l"/>', push: '<p:push dir="l"/>', wipe: '<p:wipe dir="r"/>', zoom: '<p:zoom dir="in"/>' }

/** Transitions are not part of the writer's vocabulary, so they are added to the finished slides. */
async function addTransitions(file: Blob, pages: PageDoc[]): Promise<Blob> {
  if (!pages.some((p) => JOINS[p.transition])) return file
  const { strFromU8, strToU8, unzipSync, zipSync } = await import('fflate')
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()))
  pages.forEach((p, i) => {
    const name = `ppt/slides/slide${i + 1}.xml`, join = JOINS[p.transition]
    if (!join || !parts[name]) return
    const ms = Math.round((p.transitionDuration ?? TRANSITION_SECONDS) * 1000), speed = ms < 600 ? 'fast' : ms < 1200 ? 'med' : 'slow'
    const xml = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="${speed}" p14:dur="${ms}">${join}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${speed}">${join}</p:transition></mc:Fallback></mc:AlternateContent>`
    parts[name] = strToU8(strFromU8(parts[name]).replace(/(<\/p:clrMapOvr>)/, `$1${xml}`))
  })
  return new Blob([zipSync(parts, { level: 6 }) as Uint8Array<ArrayBuffer>], { type: file.type })
}

export async function buildPptx(job: ExportJob): Promise<Blob> {
  const deck = new pptxgen()
  const W = 13.333, k = W / job.width, H = job.height * k
  deck.defineLayout({ name: 'canvio', width: W, height: H })
  deck.layout = 'canvio'
  deck.title = job.title
  for (const [i, page] of job.pages.entries()) {
    if (job.signal.aborted) throw new ExportCancelled()
    job.onProgress(i / job.pages.length, `Slide ${i + 1} of ${job.pages.length}`)
    await breathe()
    const slide = deck.addSlide()
    if (page.background.type === 'color' && (page.background.opacity ?? 1) >= 1) slide.background = { color: hex(page.background.color) }
    else {
      const bg = await renderPage({ objects: [], background: page.background }, job.width, job.height, Math.min(1, 1920 / job.width))
      slide.background = { data: bg.toDataURL('image/jpeg', 0.92) }
    }
    if (page.hidden) slide.hidden = true
    if (page.notes) slide.addNotes(page.notes)
    const objects = await reviveObjects(page.objects)
    for (const o of objects) await addObject({ deck, slide, k, sharp: Math.max(1, Math.min(2, job.scale)) }, o)
    objects.forEach((o) => o.dispose())
  }
  return addTransitions((await deck.write({ outputType: 'blob' })) as Blob, job.pages)
}
