import { pageColors, recolorPage } from '@/features/ai/recolor'
import type { BrandKit, BrandStyle, FontRole, PageDoc, SerializedObject, VideoDoc } from '@/types'
import { uid } from '@/utils'
import { contrast, luminance, normalizeHex, readableOn } from '@/utils/color'

/* Puts a brand on existing work. Everything here takes a page and gives back a changed copy, so one undo takes it all back. */

type Any = SerializedObject & Record<string, unknown>
const isText = (o: Any) => o.type === 'Textbox' || o.kind === 'text'
const inside = (o: Any) => (o.objects as Any[] | undefined) ?? []

function eachText(list: Any[], fn: (o: Any, size: number) => void, scale = 1): void {
  for (const o of list) {
    const k = scale * Number(o.scaleY ?? 1)
    if (isText(o)) fn(o, Number(o.fontSize ?? 16) * k)
    else eachText(inside(o), fn, k)
  }
}

/** Reads the part each text plays from its size: the biggest is a heading, the smallest reading text. */
export function textRoles(page: Pick<PageDoc, 'objects'>, shortSide: number): Map<string, FontRole> {
  const sizes: { id: string; size: number }[] = []
  eachText(page.objects as Any[], (o, size) => sizes.push({ id: String(o.id), size }))
  const top = Math.max(0, ...sizes.map((s) => s.size))
  return new Map(sizes.map(({ id, size }) => {
    const share = size / Math.max(1, shortSide)
    // A page with only small text has no heading.
    const role: FontRole = size >= top * 0.72 && share > 0.042 ? 'heading' : share > 0.034 || (size >= top * 0.45 && share > 0.028) ? 'subheading' : 'body'
    return [id, role]
  }))
}

export function applyFonts(page: PageDoc, fonts: BrandKit['fonts'], weights: BrandKit['weights'], shortSide: number): PageDoc {
  const next = structuredClone(page), roles = textRoles(next, shortSide)
  eachText(next.objects as Any[], (o) => {
    const role = roles.get(String(o.id)) ?? 'body'
    o.fontFamily = fonts[role]
    o.fontWeight = weights[role]
    // Letters that were styled on their own follow the new font, and keep their colour, size and slant.
    const styles = o.styles as { style?: Record<string, unknown> }[] | Record<string, Record<string, Record<string, unknown>>> | undefined
    const each = Array.isArray(styles) ? styles.map((s) => s.style) : Object.values(styles ?? {}).flatMap((l) => Object.values(l))
    for (const s of each) if (s) delete s.fontFamily
  })
  return next
}

export const replaceColor = (page: PageDoc, from: string, to: string): PageDoc => recolorPage(page, new Map([[normalizeHex(from) ?? from, to]]))

/** Each colour in use goes to the brand colour that is nearest in lightness, so light stays light and text stays readable. */
export function brandMap(used: string[], kit: Pick<BrandKit, 'colors'>): Map<string, string> {
  const brand = [...new Set(kit.colors.map((c) => normalizeHex(c)).filter((c): c is string => !!c))]
  const map = new Map<string, string>()
  if (!brand.length) return map
  const uses = new Map(brand.map((b) => [b, 0]))
  for (const c of used) {
    if (brand.includes(c)) { uses.set(c, uses.get(c)! + 1); continue }
    // White and black only move to a brand colour that is just as light or dark.
    const edge = luminance(c) > 0.93 || luminance(c) < 0.012
    const near = brand.map((b) => ({ b, d: Math.abs(Math.sqrt(luminance(b)) - Math.sqrt(luminance(c))) + uses.get(b)! * 0.06 })).sort((x, y) => x.d - y.d)[0]
    if (edge && near.d > 0.22) continue
    map.set(c, near.b)
    uses.set(near.b, uses.get(near.b)! + 1)
  }
  return map
}
export const applyColors = (page: PageDoc, kit: Pick<BrandKit, 'colors'>, used = pageColors(page)): PageDoc => recolorPage(page, brandMap(used, kit))

/** Colours by role, for a saved style: background, headings, reading text, and everything drawn in the accent. */
export function applyStyle(page: PageDoc, style: BrandStyle, weights: BrandKit['weights'], shortSide: number): PageDoc {
  const next = applyFonts(page, style.fonts, weights, shortSide), roles = textRoles(next, shortSide)
  const plain = next.background.type === 'color' || next.background.type === 'gradient'
  if (plain) next.background = { ...next.background, type: 'color', color: style.colors.background } as PageDoc['background']
  const paint = (list: Any[]) => {
    for (const o of list) {
      if (isText(o)) {
        const c = roles.get(String(o.id)) === 'body' ? style.colors.body : style.colors.heading
        // Text on its own coloured label keeps to what can be read there.
        o.fill = typeof o.textBackgroundColor === 'string' && o.textBackgroundColor ? readableOn(o.textBackgroundColor) : c
      } else if (o.kind === 'shape' && typeof o.fill === 'string' && normalizeHex(o.fill) && !/^(#fff(fff)?|transparent)$/i.test(o.fill)) o.fill = style.colors.accent
      else if (o.kind === 'line' && typeof o.stroke === 'string') o.stroke = style.colors.accent
      else paint(inside(o))
    }
  }
  paint(next.objects as Any[])
  return next
}

/** A first style made from the kit's own roles, with text that can be read on the background. */
export function styleFromKit(k: BrandKit, name: string): BrandStyle {
  const background = k.roles.background[0] ?? '#ffffff'
  const readable = (c: string | undefined) => (c && contrast(c, background) >= 4.5 ? c : undefined)
  const body = readable(k.roles.text[0]) ?? readableOn(background)
  return { id: uid(), name, fonts: { ...k.fonts }, colors: { background, heading: readable(k.roles.primary[0]) ?? body, body, accent: k.roles.accent[0] ?? k.roles.primary[0] ?? body } }
}

/** Videos have text and shapes on tracks instead of pages. */
export function brandVideo(doc: VideoDoc, kit: Pick<BrandKit, 'fonts' | 'weights'>, what: 'fonts' | BrandStyle): VideoDoc {
  const style = what === 'fonts' ? null : what, fonts = style?.fonts ?? kit.fonts
  return {
    ...doc,
    background: style ? style.colors.background : doc.background,
    clips: style ? doc.clips.map((c) => (c.kind === 'color' ? { ...c, color: style.colors.background } : c)) : doc.clips,
    overlays: doc.overlays.map((o) => {
      if (o.kind === 'shape') return style ? { ...o, color: style.colors.accent } : o
      if (o.kind !== 'text') return o
      const role: FontRole = o.role === 'subtitle' ? 'body' : o.role === 'lower-third' ? 'subheading' : (o.fontSize ?? 60) >= 80 ? 'heading' : 'subheading'
      const color = style ? (o.background ? readableOn(style.colors.accent) : role === 'body' ? style.colors.body : style.colors.heading) : o.color
      // Subtitles lie over moving pictures, so they keep their own colours.
      return { ...o, fontFamily: fonts[role], fontWeight: kit.weights[role], ...(style && o.role !== 'subtitle' ? { color, background: o.background ? style.colors.accent : o.background } : {}) }
    }),
  }
}
