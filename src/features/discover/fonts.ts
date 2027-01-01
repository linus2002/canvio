import { api, BASE } from '@/services/workspace/api'
import { importFile } from '@/services/assets'
import { registerFontAsset } from '@/services/fonts'
import { addAssets, useLibrary } from '@/stores/library'

/* Fonts from the open Google Fonts collection. One that is used becomes a font file of one's own. */

export interface OpenFont { id: string; family: string; category: string; weights: number[]; italic: boolean; variable: boolean; licence: string }
export const findFonts = (q: string, start: number, signal?: AbortSignal): Promise<{ total: number; items: OpenFont[] }> => api('GET', `/library/fonts?${new URLSearchParams({ q, start: String(start) })}`, undefined, { signal })

const file = async (f: OpenFont): Promise<Blob> => {
  const r = await fetch(`${BASE}/library/fonts/${encodeURIComponent(f.id)}?weight=400`).catch(() => null)
  if (!r?.ok) throw new Error('This font cannot be fetched right now. Try again in a moment.')
  return r.blob()
}
const files = new Map<string, Promise<Blob>>()
const get = (f: OpenFont) => { let p = files.get(f.id); if (!p) { p = file(f); files.set(f.id, p); p.catch(() => files.delete(f.id)) } return p }

/** Loads it under a name of its own, only to show what it looks like. */
export const sampleName = (f: OpenFont): string => `Sample ${f.id}`
const samples = new Set<string>()
export async function sampleFont(f: OpenFont): Promise<void> {
  if (samples.has(f.id)) return
  const face = new FontFace(sampleName(f), await (await get(f)).arrayBuffer())
  await face.load()
  document.fonts.add(face)
  samples.add(f.id)
}

/** Adds the font to the media library and makes it ready to use. */
export async function takeFont(f: OpenFont): Promise<string> {
  const have = useLibrary.getState().assets.find((a) => a.origin?.id === `fonts:${f.id}` && !a.trashedAt)
  if (have) return registerFontAsset(have)
  const blob = await get(f)
  const asset = await importFile(new File([blob], `${f.family}.woff2`, { type: 'font/woff2' }), { family: f.family, font: { name: f.family, weights: f.variable ? f.weights : [400], italic: false, variable: f.variable }, origin: { provider: 'fonts', id: `fonts:${f.id}`, name: f.family, page: `https://fontsource.org/fonts/${f.id}`, licence: f.licence, credit: false } })
  addAssets([asset])
  return registerFontAsset(asset)
}
