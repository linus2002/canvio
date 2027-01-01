import type { PageDoc, PrintSpec, SerializedObject } from '@/types'
import { shortSides } from './bleed'
import type { ColorCheck } from './color'
import { linesOf } from './geometry'
import { bleedPx, sizeText, toMm, toPx } from './units'

/* What can go wrong in print, judged from plain facts about the pages. Nothing here draws, so it can be tested. */

export interface Box { l: number; t: number; r: number; b: number }
export interface Photo { assetId: string; missing: boolean; /** Pixels of the file, and of the part that is shown. */ file: [number, number]; used: [number, number]; /** Millimetres on paper. */ size: [number, number]; dpi: number; drawing: boolean; bytes: number; mime: string }
/** One element as it will be printed. Places are in design pixels. */
export interface Fact {
  /** The element that can be selected; `own` is the piece of it this is about. */
  id: string
  own: string
  name: string
  nested: boolean
  kind: 'text' | 'photo' | 'line' | 'other'
  box: Box
  text?: { points: number; family: string; color: string | null; words: string }
  photo?: Photo
  /** Thickness of its thinnest line, in points. */
  line?: number
  seeThrough?: boolean
  shadow?: boolean
  /** Parts of an SVG file that print badly. */
  svg?: string[]
}
export interface PageFacts { page: PageDoc; number: number; w: number; h: number; items: Fact[]; backdrop?: Photo }
export interface Facts {
  pages: PageFacts[]
  hidden: number[]
  /** Elements the print file can only hold as a picture, and fonts that cannot go in it. */
  pictures: { page: number; id?: string; name: string; why: string }[]
  refused: [string, string][]
  colors: ColorCheck[]
  /** Most ink the chosen paper takes, in percent. */
  limit: number
  profileMissing?: string
}

export type Level = 'error' | 'warning' | 'info'
export type FixKind = 'extend' | 'add-bleed' | 'inset' | 'remove' | 'black' | 'sort' | 'fill' | 'size' | 'replace' | 'remove-pages' | 'profile'
export interface Item { id: string; own?: string; page: number; name: string; detail?: string; move?: [number, number] }
export interface Problem { rule: string; level: Level; title: string; why: string; page?: number; items: Item[]; fix?: { kind: FixKind; label: string } }

/** The id a background picture goes by in the list. */
export const BACKDROP = 'background'
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const inside = (b: Box, w: number, h: number, by: number) => b.l >= by && b.t >= by && b.r <= w - by && b.b <= h - by
const outside = (b: Box, w: number, h: number) => b.r <= 0 || b.b <= 0 || b.l >= w || b.t >= h
/** Needs more than one ink, so the smallest shift of the paper shows around small letters. */
const mixedDark = (c: ColorCheck) => !c.spot && c.ink[3] > 0.45 && c.ink[0] + c.ink[1] + c.ink[2] > 0.5

/** Pages are taken to be in the wrong order when their own names say so. */
export function misplaced(pages: { name: string }[]): boolean {
  const n = pages.map((p) => Number(/^page (\d+)$/i.exec(p.name.trim())?.[1] ?? NaN)).filter((v) => !Number.isNaN(v))
  const at = (name: string) => pages.findIndex((p) => p.name.trim().toLowerCase() === name), f = at('front'), b = at('back')
  return n.some((v, i) => i > 0 && v < n[i - 1]) || (f >= 0 && b >= 0 && b < f)
}
/** Puts pages with a number in their name in that order, and the front before the back. Others keep their place. */
export function sorted<T extends { name: string }>(pages: T[]): T[] {
  const rank = (p: T) => { const s = p.name.trim().toLowerCase(), n = /^page (\d+)$/.exec(s); return n ? Number(n[1]) : s === 'front' ? 0.1 : s === 'back' ? 0.2 : null }
  const named = pages.filter((p) => rank(p) !== null).sort((a, b) => rank(a)! - rank(b)!)
  return pages.map((p) => (rank(p) === null ? p : named.shift()!))
}

export function judge(f: Facts, print: PrintSpec, base: { width: number; height: number }): Problem[] {
  const out: Problem[] = [], b = bleedPx(print), safe = toPx(print.safe, print), slack = toPx(0.25, print), unit = print.unit === 'px' ? 'mm' : print.unit
  const add = (p: Problem) => { if (p.items.length || p.page === undefined) out.push(p) }
  const item = (p: PageFacts, x: Fact, detail?: string, move?: [number, number]): Item => ({ id: x.id, own: x.own, page: p.number, name: x.name, detail, move })
  const all = (pick: (x: Fact, p: PageFacts) => Item | null) => f.pages.flatMap((p) => p.items.flatMap((x) => pick(x, p) ?? []))
  const photos = f.pages.flatMap((p) => [...p.items.flatMap((x) => (x.photo ? [{ p, photo: x.photo, it: item(p, x) }] : [])), ...(p.backdrop ? [{ p, photo: p.backdrop, it: { id: BACKDROP, page: p.number, name: 'Background picture' } as Item }] : [])])

  /* Missing things */
  add({ rule: 'missing', level: 'error', title: 'A picture is missing', why: 'The file is no longer in your media library, so an empty grey area would be printed.', page: -1, items: photos.filter((x) => x.photo.missing).map((x) => x.it), fix: { kind: 'replace', label: 'Choose another' } })
  if (f.profileMissing) add({ rule: 'profile', level: 'error', title: 'The colour profile is missing', why: f.profileMissing, items: [], fix: { kind: 'profile', label: 'Use Coated FOGRA39' } })
  const lost = f.refused.filter(([, why]) => /missing/.test(why)), kept = f.refused.filter(([, why]) => !/missing/.test(why)), withFont = (names: [string, string][]) => all((x, p) => { const r = names.find(([n]) => n === x.text?.family); return r ? item(p, x, r[0]) : null })
  add({ rule: 'font-missing', level: 'error', title: 'A font is missing', why: 'The text would be printed in another font. Choose a different font, or upload this one again.', page: -1, items: withFont(lost) })
  add({ rule: 'font', level: 'warning', title: 'A font cannot be put in the file', why: `${kept.map(([n, why]) => `${n}: ${why.charAt(0).toLowerCase()}${why.slice(1)}`).join('. ')}. The text is added as a sharp picture instead, so the print shop cannot change it.`, page: -1, items: withFont(kept) })

  /* Photos */
  const dpi = (v: number) => `${Math.round(v)} dpi`, real = photos.filter((x) => !x.photo.missing && !x.photo.drawing)
  const soft = (x: (typeof real)[number]): Item => ({ ...x.it, detail: dpi(x.photo.dpi) })
  add({ rule: 'dpi-low', level: 'error', title: 'A picture is too small for its place', why: `It will look blurred or blocky. This design asks for ${print.dpi} dpi. Make the picture smaller on the page, or choose one with more pixels.`, page: -1, items: real.filter((x) => x.photo.dpi < print.dpi * 0.5).map(soft), fix: { kind: 'replace', label: 'Find a sharper one' } })
  add({ rule: 'dpi-soft', level: 'warning', title: 'A picture may look a little soft', why: `It has fewer pixels than the ${print.dpi} dpi this design asks for. That is often fine from a distance.`, page: -1, items: real.filter((x) => x.photo.dpi >= print.dpi * 0.5 && x.photo.dpi < print.dpi * 0.8).map(soft), fix: { kind: 'replace', label: 'Find a sharper one' } })
  add({ rule: 'compressed', level: 'info', title: 'A picture was strongly compressed', why: 'The file is very small for its number of pixels, so blocks or smudges may show on paper. Use the original photo if you have it.', page: -1, items: real.filter((x) => { const px = x.photo.file[0] * x.photo.file[1]; return px > 250_000 && x.photo.bytes > 0 && x.photo.bytes / px < (x.photo.mime === 'image/jpeg' ? 0.07 : x.photo.mime === 'image/webp' ? 0.035 : 0) }).map((x) => x.it) })

  /* Edges */
  for (const p of f.pages) {
    const w = p.w, h = p.h, tops = p.page.objects
    if (b > 0) {
      const short = tops.filter((o) => shortSides(o, w, h, b))
      add({ rule: 'bleed', level: 'warning', page: p.number, title: 'Artwork stops before the end of the bleed', why: 'If the cut is a little off, a white line shows at the edge.', items: short.map((o) => ({ id: String(o.id), page: p.number, name: nameIn(p, o) })), fix: { kind: 'extend', label: 'Run it into the bleed' } })
    } else {
      const edge = toPx(3, print), touch = tops.filter((o) => shortSides(o, w, h, edge)), painted = p.page.background.type !== 'color' || !/^#?(fff|ffffff)$/i.test(p.page.background.color)
      if (touch.length || painted) add({ rule: 'no-bleed', level: 'warning', page: p.number, title: 'There is no bleed', why: 'This page has colour up to the edge. Without bleed, a white line can show where it is cut.', items: touch.length ? touch.map((o) => ({ id: String(o.id), page: p.number, name: nameIn(p, o) })) : [{ id: BACKDROP, page: p.number, name: 'Background' }], fix: { kind: 'add-bleed', label: 'Add 3 mm of bleed' } })
    }
    const words = p.items.filter((x) => x.text && !outside(x.box, w, h)), move = (x: Fact): [number, number] | undefined => {
      const o = tops.find((t) => t.id === x.id)
      if (x.nested || o?.locked || x.box.r - x.box.l > w - safe * 2 || x.box.b - x.box.t > h - safe * 2) return undefined
      return [Math.max(0, safe - x.box.l) - Math.max(0, x.box.r - w + safe), Math.max(0, safe - x.box.t) - Math.max(0, x.box.b - h + safe)]
    }
    const inset = (items: Item[]) => (items.some((x) => x.move) ? { kind: 'inset' as const, label: 'Move it inside' } : undefined)
    const cut = words.filter((x) => !inside(x.box, w, h, -slack)).map((x) => item(p, x, undefined, move(x))), close = words.filter((x) => inside(x.box, w, h, -slack) && !inside(x.box, w, h, safe - slack)).map((x) => item(p, x, undefined, move(x)))
    add({ rule: 'text-cut', level: 'error', page: p.number, title: 'Text will be cut off', why: 'Part of it is outside the page.', items: cut, fix: inset(cut) })
    add({ rule: 'text-safe', level: 'warning', page: p.number, title: 'Text is close to the edge', why: `Keep it at least ${sizeText(print.safe, print.safe, unit).split(' × ')[0]} ${unit} from the cut, so that none of it is lost.`, items: close, fix: inset(close) })
    const near = p.items.filter((x) => !x.nested && !x.text && inside(x.box, w, h, slack) && !inside(x.box, w, h, safe - slack) && (x.box.r - x.box.l < w * 0.8 || x.box.b - x.box.t < h * 0.8)).map((x) => item(p, x, undefined, move(x)))
    add({ rule: 'near', level: 'info', page: p.number, title: 'Something ends just inside the edge', why: 'A small gap looks uneven when the cut is a little off. Move it further in, or run it past the edge.', items: near, fix: inset(near) })
    const away = tops.filter((o) => o.visible !== false).filter((o) => { const parts = p.items.filter((x) => x.id === o.id); return parts.length > 0 && parts.every((x) => outside(x.box, w, h)) })
    add({ rule: 'outside', level: 'warning', page: p.number, title: 'Something is off the page', why: 'It will not be on the finished piece. Move it onto the page if it should be.', items: away.map((o) => ({ id: String(o.id), page: p.number, name: nameIn(p, o) })), fix: { kind: 'remove', label: 'Delete it' } })
    const lines = linesOf(print, w, h, p.number % 2 === 1), over = words.filter((x) => lines.some((l) => (l.axis === 'x' ? l.at > x.box.l + slack && l.at < x.box.r - slack : l.at > x.box.t + slack && l.at < x.box.b - slack)))
    add({ rule: 'fold', level: 'warning', page: p.number, title: print.look === 'cover' ? 'Text runs over the edge of the spine' : 'Text runs over a fold', why: 'Letters on a fold are hard to read and the ink can crack there.', items: over.map((x) => item(p, x)) })
  }

  /* Small things */
  add({ rule: 'small', level: 'warning', title: 'Very small text', why: 'Text under 5 points is hard to read on paper.', page: -1, items: all((x, p) => (x.text && x.text.points < 5 ? item(p, x, `${Math.round(x.text.points * 10) / 10} pt`) : null)) })
  add({ rule: 'thin', level: 'warning', title: 'A line may be too thin', why: 'Lines under a quarter of a point can break up or disappear in print.', page: -1, items: all((x, p) => (x.line !== undefined && x.line < 0.24 ? item(p, x, `${Math.round(x.line * 100) / 100} pt`) : null)) })

  /* Colours */
  if (print.color.mode === 'cmyk') {
    const byHex = new Map(f.colors.map((c) => [c.hex, c])), off = f.colors.filter((c) => c.outside && !c.spot), heavy = f.colors.filter((c) => !c.spot && c.ink.reduce((a, v) => a + v, 0) * 100 > f.limit + 1)
    if (off.length) add({ rule: 'gamut', level: 'warning', title: `${plural(off.length, 'colour')} will look duller on paper`, why: 'Screens show brighter colours than printing inks can make. The Colours part of the print settings shows each one next to its printed version.', items: off.map((c) => ({ id: '', page: -1, name: c.hex.toUpperCase(), detail: c.printed })) })
    if (heavy.length) add({ rule: 'ink', level: 'warning', title: 'A colour uses a lot of ink', why: `More than ${f.limit}% ink can smear or dry slowly on this paper.`, items: heavy.map((c) => ({ id: '', page: -1, name: c.hex.toUpperCase(), detail: `${Math.round(c.ink.reduce((a, v) => a + v, 0) * 100)}%` })) })
    add({ rule: 'black', level: 'info', title: 'Small dark text is printed with several inks', why: 'Dark grey needs up to four inks that never line up perfectly, so small letters can look fuzzy. Pure black uses one ink and stays sharp.', page: -1, items: all((x, p) => { const c = x.text?.color && byHex.get(x.text.color); return c && mixedDark(c) && x.text!.points < 14 ? item(p, x, x.text!.color!.toUpperCase()) : null }), fix: { kind: 'black', label: 'Make it pure black' } })
  } else add({ rule: 'rgb', level: 'info', title: 'Colours are not turned into inks', why: 'The file keeps screen colours, and the print shop turns them into inks. Choose CMYK in the print settings to do it here.', items: [] })

  /* Parts a print file holds differently */
  const pics = f.pictures.filter((x) => x.why !== 'letters that cannot be put in the file as text')
  add({ rule: 'picture', level: 'info', title: 'Some elements are added as pictures', why: `They use effects that a print file cannot hold as lines or letters. They stay sharp at ${Math.max(print.dpi, 150)} dpi.`, page: -1, items: pics.map((x) => ({ id: x.id ?? '', page: x.page - 1, name: x.name, detail: x.why })) })
  add({ rule: 'svg', level: 'warning', title: 'A drawing has parts that may print differently', why: 'It is turned into a picture for print. Look at it closely in the preview.', page: -1, items: all((x, p) => (x.svg?.length ? item(p, x, x.svg.join(', ')) : null)) })
  const clear = all((x, p) => (x.seeThrough || x.shadow ? item(p, x, x.shadow ? 'shadow' : 'see-through') : null))
  add({ rule: 'transparency', level: 'info', title: 'The design has see-through parts', why: 'Modern presses print these without trouble. If your print shop asks for a file without transparency, send them the PNG or JPG instead.', page: -1, items: clear })

  /* Pages */
  const size = f.pages.filter((p) => Math.abs(p.w - base.width) > 1 || Math.abs(p.h - base.height) > 1)
  add({ rule: 'size', level: 'error', title: 'A page has another size', why: `The others are ${sizeText(toMm(base.width, print), toMm(base.height, print), unit)}. A print shop cannot print them as one piece.`, page: -1, items: size.map((p) => ({ id: '', page: p.number, name: p.page.name || `Page ${p.number + 1}`, detail: sizeText(toMm(p.w, print), toMm(p.h, print), unit) })), fix: { kind: 'size', label: 'Make them the same' } })
  const blank = f.pages.filter((p) => !p.items.length && p.page.background.type === 'color' && /^#?(fff|ffffff)$/i.test(p.page.background.color)), count = f.pages.length + f.hidden.length
  add({ rule: 'empty', level: blank.length === f.pages.length ? 'error' : 'warning', title: blank.length === f.pages.length ? 'There is nothing to print yet' : 'A page is empty', why: blank.length === f.pages.length ? 'Add text, pictures or a background first.' : 'That is fine if it is meant to be blank.', page: -1, items: blank.map((p) => ({ id: '', page: p.number, name: p.page.name || `Page ${p.number + 1}` })), fix: blank.length < f.pages.length && print.look !== 'booklet' && !(print.look === 'sides' && count <= 2) ? { kind: 'remove-pages', label: 'Delete empty pages' } : undefined })
  if (f.hidden.length) add({ rule: 'hidden', level: 'info', title: `${plural(f.hidden.length, 'page')} will be left out`, why: 'Hidden pages are not in the print file unless you choose them yourself.', items: f.hidden.map((n) => ({ id: '', page: n, name: `Page ${n + 1}` })) })
  if (print.look === 'booklet' && f.pages.length > 1 && f.pages.length % 4) { const more = 4 - (f.pages.length % 4); add({ rule: 'booklet', level: 'warning', title: `A stapled booklet needs ${f.pages.length + more} pages, not ${f.pages.length}`, why: 'Every folded sheet has four pages. Without more pages, some would be blank.', items: [], fix: f.hidden.length ? undefined : { kind: 'fill', label: `Add ${plural(more, 'page')} before the back cover` } }) }
  if (misplaced(f.pages.map((p) => p.page))) add({ rule: 'order', level: 'warning', title: 'The pages may be in the wrong order', why: 'Their names say another order than the one they are printed in.', items: [], fix: { kind: 'sort', label: 'Put them in order' } })

  const order: Record<Level, number> = { error: 0, warning: 1, info: 2 }
  return out.map((p) => (p.page === -1 ? { ...p, page: undefined } : p)).sort((x, y) => order[x.level] - order[y.level])
}
const nameIn = (p: PageFacts, o: SerializedObject): string => p.items.find((x) => x.id === o.id && !x.nested)?.name ?? String(o.name ?? 'Element')

export const tally = (list: Problem[]): Record<Level, number> => ({ error: list.filter((p) => p.level === 'error').length, warning: list.filter((p) => p.level === 'warning').length, info: list.filter((p) => p.level === 'info').length })
/** It only speaks for these checks: a print shop has its own. */
export function verdict(list: Problem[]): { level: Level | 'good'; text: string } {
  const n = tally(list)
  if (n.error) return { level: 'error', text: `${plural(n.error, 'problem')} to fix before printing` }
  if (n.warning) return { level: 'warning', text: `${plural(n.warning, 'thing')} to look at before printing` }
  return { level: 'good', text: "No problems found by CANVIO's checks" }
}

/** The same list as plain text, for the package. */
export function reportText(list: Problem[], title: string, about: string[]): string {
  const names: Record<Level, string> = { error: 'To fix', warning: 'To look at', info: 'Good to know' }
  const part = (l: Level) => { const own = list.filter((p) => p.level === l); return own.length ? [`${names[l]}`, ...own.map((p) => `- ${p.title}${p.page !== undefined ? ` (page ${p.page + 1})` : ''}. ${p.why}${p.items.length ? `\n  ${p.items.slice(0, 40).map((x) => [x.page >= 0 && p.page === undefined ? `page ${x.page + 1}` : '', x.name, x.detail].filter(Boolean).join(', ')).join('\n  ')}` : ''}`), ''] : [] }
  return [`Print check of ${title}`, ...about, '', `${verdict(list).text}.`, '', ...part('error'), ...part('warning'), ...part('info'), 'These are checks by CANVIO. They do not certify the file as PDF/X, and a print shop may check more.', ''].join('\n')
}
