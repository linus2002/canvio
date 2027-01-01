import { FabricImage, FabricText, Group, Textbox, type FabricObject, util } from 'fabric'
import { kindOf, objectName, type CObject } from '@/editor/canvas/fabric'
import { coverCrop } from '@/editor/background/place'
import { sizeOf } from '@/editor/pages/layout'
import { getAsset } from '@/services/assets'
import { useLibrary } from '@/stores/library'
import type { Asset, PageDoc, PrintSpec } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import { checkColors, profileData } from './color'
import { colorsUsed } from './inks'
import { judge, type Box, type Fact, type Facts, type PageFacts, type Photo, type Problem } from './preflight'
import { bleedPx, toMm } from './units'

/* Reads from the real elements what the print checks need to know. */

const box = (pts: { x: number; y: number }[]): Box => ({ l: Math.min(...pts.map((p) => p.x)), t: Math.min(...pts.map((p) => p.y)), r: Math.max(...pts.map((p) => p.x)), b: Math.max(...pts.map((p) => p.y)) })
const around = (o: FabricObject): Box => { o.setCoords(); const r = o.getBoundingRect(); return { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height } }

/** Where the letters are. A text box is often much wider than what is written in it. */
function wordsBox(o: FabricText): Box {
  if (o.path || !o.text.trim()) return around(o)
  const at = o as unknown as { _textLines: string[][]; _getLineLeftOffset(i: number): number }, spans = at._textLines.flatMap((line, i) => { const width = o.getLineWidth(i); return line.join('').trim() ? [[at._getLineLeftOffset(i), at._getLineLeftOffset(i) + width]] : [] })
  if (!spans.length) return around(o)
  // Lines are taller than letters, so the empty part above the first and below the last line is left out.
  const l = Math.min(...spans.map((s) => s[0])) - o.width / 2, r = Math.max(...spans.map((s) => s[1])) - o.width / 2, gap = Math.min(o.height / 3, o.fontSize * 0.18), m = o.calcTransformMatrix()
  return box([[l, -o.height / 2 + gap], [r, -o.height / 2 + gap], [r, o.height / 2 - gap], [l, o.height / 2 - gap]].map(([x, y]) => util.transformPoint({ x, y }, m)))
}

/** Parts of SVG files that print shops have trouble with. */
const ODD: [RegExp, string][] = [[/<(?:filter|fe[A-Z]\w+)\b/, 'effects'], [/<foreignObject\b/, 'web content'], [/<image\b/, 'pictures inside it'], [/<text\b/, 'text that needs its font'], [/mix-blend-mode/, 'blended colours']]
const oddities = new Map<string, Promise<string[]>>()
function oddIn(a: Asset): Promise<string[]> {
  const known = oddities.get(a.id)
  if (known) return known
  const look = (async () => { const full = await getAsset(a.id), svg = full ? await full.blob.text() : ''; return ODD.filter(([find]) => find.test(svg)).map(([, name]) => name) })().catch(() => [])
  oddities.set(a.id, look)
  return look
}

export async function readPages(pages: PageDoc[], numbers: number[], base: { width: number; height: number }, print: PrintSpec, signal: AbortSignal): Promise<Facts> {
  const { tryPages } = await import('./pdf/build'), out: PageFacts[] = [], assets = new Map(useLibrary.getState().assets.map((a) => [a.id, a])), later: Promise<void>[] = []
  let profileMissing: string | undefined, colors: Facts['colors'] = []
  // Without the profile nothing could be worked out in inks, so the rest is judged without it.
  let used = print
  if (print.color.mode === 'cmyk') {
    try { await profileData(print.color.profile); colors = await checkColors(colorsUsed(pages).map((c) => c.hex), print.color) } catch (e) { profileMissing = e instanceof Error ? e.message : String(e); used = { ...print, color: { ...print.color, mode: 'rgb' } } }
  }
  const points = (px: number) => (px / print.ppi) * 72
  const photoOf = (assetId: string, usedPx: [number, number], shownPx: [number, number]): Photo => {
    const a = assets.get(assetId)
    return { assetId, missing: !a, file: [a?.width ?? usedPx[0], a?.height ?? usedPx[1]], used: [Math.round(usedPx[0]), Math.round(usedPx[1])], size: [toMm(shownPx[0], print), toMm(shownPx[1], print)], dpi: Math.min(usedPx[0] / shownPx[0], usedPx[1] / shownPx[1]) * print.ppi, drawing: a?.mime === 'image/svg+xml', bytes: a?.size ?? 0, mime: a?.mime ?? '' }
  }
  const { pictures, refused } = await tryPages({ pages, numbers, base, print: used, signal }, (objects, i) => {
    const page = pages[i], s = sizeOf(page, base), facts: PageFacts = { page, number: numbers[i], w: s.width, h: s.height, items: [] }
    const read = (o: FabricObject, top: string, nested: boolean): void => {
      if (!o.visible || o.opacity <= 0 || o.excludeFromExport) return
      const c = o as CObject, f: Fact = { id: top, own: c.id ?? top, name: objectName(c), nested, kind: 'other', box: around(o) }
      if (o.opacity < 1) f.seeThrough = true
      if (o.shadow) f.shadow = true
      const scale = o.getObjectScaling()
      if (o instanceof FabricText) {
        if (!o.text.trim()) return
        const fill = typeof o.fill === 'string' ? parseColor(o.fill) : null, sizes = [o.fontSize, ...(o instanceof Textbox ? Object.values(o.styles ?? {}).flatMap((l) => Object.values(l).map((st) => Number((st as { fontSize?: number }).fontSize) || o.fontSize)) : [])]
        Object.assign(f, { kind: 'text', box: wordsBox(o), text: { points: points(Math.min(...sizes) * Math.abs(scale.y)), family: o.fontFamily, color: fill ? toHex(fill).slice(0, 7).toLowerCase() : null, words: o.text } } satisfies Partial<Fact>)
      } else if (o instanceof FabricImage && c.assetId) {
        f.kind = 'photo'
        f.photo = photoOf(c.assetId, [o.width, o.height], [o.width * Math.abs(scale.x), o.height * Math.abs(scale.y)])
        const a = assets.get(c.assetId)
        if (a?.mime === 'image/svg+xml') later.push(oddIn(a).then((list) => { if (list.length) f.svg = list }))
      } else if (kindOf(c) === 'line') f.kind = 'line'
      if (o.stroke && o.strokeWidth > 0 && !(o instanceof FabricText)) f.line = points(o.strokeWidth * (o.strokeUniform ? 1 : Math.min(Math.abs(scale.x), Math.abs(scale.y))))
      if (o instanceof Group) {
        const first = facts.items.length
        for (const child of o.getObjects()) read(child, top, true)
        // A group is as large as what can be seen in it, and it stands for its pieces when one is off the page.
        if (facts.items.length > first && !f.seeThrough && !f.shadow) return
      }
      facts.items.push(f)
    }
    for (const o of objects) read(o, (o as CObject).id ?? '', false)
    const bg = page.background
    if (bg.type === 'image') {
      const a = assets.get(bg.assetId), b = bleedPx(print), w = s.width + b * 2, h = s.height + b * 2, crop = a?.width && a.height ? coverCrop(a.width, a.height, w, h, bg.zoom, bg.x, bg.y) : null
      facts.backdrop = photoOf(bg.assetId, crop ? [crop.width, crop.height] : [w, h], [w, h])
    }
    out.push(facts)
  })
  await Promise.all(later)
  signal.throwIfAborted()
  return { pages: out, hidden: [], pictures, refused, colors, limit: print.color.profile === 'fogra47' ? 300 : 330, profileMissing }
}

export interface Report { problems: Problem[]; facts: Facts }
/** The whole check of a design, hidden pages aside. */
export async function inspect(pages: PageDoc[], base: { width: number; height: number; print?: PrintSpec }, signal: AbortSignal): Promise<Report> {
  const print = base.print!, shown = pages.flatMap((p, i) => (p.hidden ? [] : [i])), facts = await readPages(shown.map((i) => pages[i]), shown, base, print, signal)
  facts.hidden = pages.flatMap((p, i) => (p.hidden ? [i] : []))
  return { problems: judge(facts, print, base), facts }
}
