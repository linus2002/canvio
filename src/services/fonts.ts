import type { Asset, SerializedObject } from '@/types'
import { blobToDataUrl } from '@/utils'
import { familyFromFile, getAsset } from './assets'

export interface FontInfo {
  family: string
  weights: number[]
  italic: boolean
  style: 'Sans' | 'Serif' | 'Display' | 'Handwriting' | 'Uploaded'
  assetId?: string
}

/** All bundled families are licensed under the SIL Open Font License and served locally. */
export const BUNDLED_FONTS: FontInfo[] = [
  { family: 'Poppins', weights: [400, 500, 600, 700, 800, 900], italic: true, style: 'Sans' },
  { family: 'Montserrat', weights: [400, 500, 600, 700, 800], italic: true, style: 'Sans' },
  { family: 'Nunito', weights: [400, 600, 700, 800], italic: true, style: 'Sans' },
  { family: 'Space Grotesk', weights: [400, 500, 600, 700], italic: false, style: 'Sans' },
  { family: 'Oswald', weights: [400, 500, 600, 700], italic: false, style: 'Sans' },
  { family: 'Playfair Display', weights: [400, 600, 700, 900], italic: true, style: 'Serif' },
  { family: 'Lora', weights: [400, 500, 600, 700], italic: true, style: 'Serif' },
  { family: 'DM Serif Display', weights: [400], italic: true, style: 'Serif' },
  { family: 'Roboto Slab', weights: [400, 500, 700], italic: false, style: 'Serif' },
  { family: 'Bebas Neue', weights: [400], italic: false, style: 'Display' },
  { family: 'Archivo Black', weights: [400], italic: false, style: 'Display' },
  { family: 'Abril Fatface', weights: [400], italic: false, style: 'Display' },
  { family: 'Pacifico', weights: [400], italic: false, style: 'Handwriting' },
  { family: 'Caveat', weights: [400, 600, 700], italic: false, style: 'Handwriting' },
]

const uploaded = new Map<string, FontInfo>()

export const allFonts = (): FontInfo[] => [...uploaded.values(), ...BUNDLED_FONTS]
export const fontInfo = (family: string): FontInfo | undefined => allFonts().find((f) => f.family === family)

export const fontFamily = (a: Pick<Asset, 'name' | 'family'>): string => a.family ?? familyFromFile(a.name)

export async function registerFontAsset(asset: Asset): Promise<string> {
  const family = fontFamily(asset)
  if (uploaded.has(family)) return family
  const file = await getAsset(asset.id)
  if (!file) throw new Error('This font file is missing')
  const { weights = [400], italic = false, variable = false } = asset.font ?? {}
  const face = new FontFace(family, await file.blob.arrayBuffer(), variable ? { weight: `${weights[0]} ${weights.at(-1)}` } : {})
  await face.load()
  document.fonts.add(face)
  // One file is one style, so only a variable font offers a choice of weights.
  uploaded.set(family, { family, weights: variable ? weights : [400], italic: italic && variable, style: 'Uploaded', assetId: asset.id })
  return family
}

let ready: Promise<unknown> | undefined
/** The design faces are only needed once a canvas is drawn, so they load on demand. */
export const loadDesignFonts = (): Promise<unknown> => (ready ??= import('@/assets/design-fonts.css'))

interface FaceUse { family: string; weight: string; style: string; text: string }

export function collectFonts(objects: SerializedObject[], out = new Map<string, FaceUse>()): FaceUse[] {
  for (const o of objects) {
    if (typeof o.fontFamily === 'string') {
      const weight = String(o.fontWeight ?? 400).replace('normal', '400').replace('bold', '700')
      const style = String(o.fontStyle ?? 'normal')
      const key = `${o.fontFamily}|${weight}|${style}`
      const prev = out.get(key)
      out.set(key, { family: o.fontFamily, weight, style, text: (prev?.text ?? '') + String(o.text ?? '') })
    }
    if (o.objects) collectFonts(o.objects, out)
  }
  return [...out.values()]
}

/** Canvas text drawn before its font arrives is measured with a fallback, so always wait. */
export async function ensureFonts(uses: FaceUse[]): Promise<void> {
  await loadDesignFonts()
  // A space is in every script's file, so asking for one would fetch them all.
  await Promise.all(
    uses.map((u) => document.fonts.load(`${u.style} ${u.weight} 24px "${u.family}"`, u.text.replace(/\s/g, '') || 'Aa').catch(() => [])),
  )
}

const inRange = (range: string, text: string): boolean => {
  if (!range) return true
  const spans = range.split(',').map((r) => {
    const [a, b] = r.trim().replace(/^U\+/i, '').split('-')
    return [parseInt(a, 16), parseInt(b ?? a, 16)]
  })
  return [...text].some((ch) => ch !== ' ' && spans.some(([a, b]) => ch.codePointAt(0)! >= a && ch.codePointAt(0)! <= b))
}

/** `@font-face` rules with the font data inlined, so an exported SVG looks the same elsewhere. */
export async function embeddedFontCss(uses: FaceUse[]): Promise<string> {
  await loadDesignFonts()
  const jobs: Promise<string>[] = []
  for (const u of uses) {
    const own = uploaded.get(u.family)
    if (own?.assetId) {
      jobs.push(
        getAsset(own.assetId).then(async (a) =>
          a ? `@font-face{font-family:"${u.family}";src:url(${await blobToDataUrl(a.blob)})}` : ''),
      )
      continue
    }
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule)) continue
        const s = rule.style
        const family = s.getPropertyValue('font-family').replace(/['"]/g, '')
        if (family !== u.family || s.getPropertyValue('font-weight') !== u.weight) continue
        if ((s.getPropertyValue('font-style') || 'normal') !== u.style) continue
        if (!inRange(s.getPropertyValue('unicode-range'), u.text)) continue
        const src = /url\(["']?([^"')]+)/.exec(s.getPropertyValue('src'))?.[1]
        if (!src) continue
        const range = s.getPropertyValue('unicode-range')
        jobs.push(
          fetch(new URL(src, sheet.href ?? location.href)).then(async (r) =>
            `@font-face{font-family:"${u.family}";font-weight:${u.weight};font-style:${u.style};src:url(${await blobToDataUrl(await r.blob())}) format("woff2");${range ? `unicode-range:${range}` : ''}}`),
        )
      }
    }
  }
  return (await Promise.all(jobs)).join('\n')
}
