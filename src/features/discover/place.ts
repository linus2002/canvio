import type { Point } from 'fabric'
import { api, BASE } from '@/services/workspace/api'
import { importFile } from '@/services/assets'
import { addAssets, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset } from '@/types'
import { errorMessage } from '@/utils'
import { useWorkspace } from '@/features/assets/workspace'
import { recall, providerOf } from './feed'
import { inMemory, noteUse } from './memory'
import { countUse } from './providers/server'
import type { Format, Found, SourceInfo } from './types'

/* Putting something that was found to use. */

const MIME: Record<Format, string> = { svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav' }
/** A recoloured drawing has `~` and its colours behind the id, so it is not taken for the original. */
export const plainId = (id: string): string => id.split('~')[0]
export const sourceOf = (f: Found): SourceInfo | undefined => (f.provider === 'canvio' || f.provider === 'uploads' ? undefined : { provider: f.provider, id: plainId(f.id), name: f.name, author: f.author, authorUrl: f.authorUrl, page: f.page, licence: f.licence.name, licenceUrl: f.licence.url, credit: f.licence.credit })
const originOf = (f: Found) => { const s = sourceOf(f); return s && { ...s, id: f.id } }
export const findFound = (id: string): Found | undefined => recall(id) ?? inMemory(id)

/** The pieces of these can be coloured one by one. The others are kept as one picture, so they look right. */
export const editable = (svg: string): boolean => !/<(mask|filter|clipPath|use|animate\w*|text|pattern|symbol|image|style)\b/.test(svg)

async function bytes(f: Found): Promise<Blob> {
  if (f.svg) return new Blob([f.svg], { type: 'image/svg+xml' })
  if (f.file?.startsWith('sound:')) return (await import('./sounds')).soundFile(f.file.slice(6))
  const url = f.seal ? `${BASE}/library/file?${new URLSearchParams({ url: f.file!, seal: f.seal })}` : f.file!
  const r = await fetch(url).catch(() => null)
  if (!r?.ok) throw new Error(`${providerOf(f.provider).name} did not send the file. Try again in a moment.`)
  return r.blob()
}

const busy = new Map<string, Promise<Asset>>()
/** The file in the media library. The same find is only ever stored once. */
export function keep(f: Found): Promise<Asset> {
  const same = f.id === plainId(f.id), have = same ? useLibrary.getState().assets.find((a) => (f.asset ? a.id === f.asset : a.origin?.id === f.id) && !a.trashedAt) : undefined
  if (have) return Promise.resolve(have)
  if (f.asset) return Promise.reject(new Error('This file is no longer in your media library.'))
  let p = busy.get(f.id)
  if (!p) {
    p = (async () => {
      const blob = await bytes(f), name = `${f.name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'File'}.${f.format}`
      const asset = await importFile(new File([blob], name, { type: MIME[f.format] }), { origin: originOf(f), tags: f.tags ? [] : undefined }, { same: (hash) => useLibrary.getState().assets.find((a) => a.hash === hash && !a.trashedAt) })
      if (!useLibrary.getState().assets.some((a) => a.id === asset.id)) addAssets([asset])
      if (f.used) void api('POST', '/library/used', { used: f.used.url, seal: f.used.seal }).catch(() => undefined)
      return asset
    })().finally(() => busy.delete(f.id))
    busy.set(f.id, p)
  }
  return p
}

/** What the open studio does with this: put it in the work, or only keep it. */
export function canPlace(f: Found): boolean {
  if (useWorkspace.getState().workspace?.found) return f.type !== 'audio'
  const w = useWorkspace.getState().workspace, type = f.type === 'audio' || f.type === 'video' ? f.type : f.format === 'svg' ? 'svg' : 'image'
  return !!w && !(f.insert && !f.svg && !f.thumb?.startsWith('data:')) && w.accepts({ type } as Asset)
}

/** What is remembered is the piece itself, not the colours it was given once. */
const used = (f: Found) => { const id = plainId(f.id), it = id === f.id ? f : { ...(findFound(id) ?? f), id }; noteUse(it); countUse(it) }
/** Fills the page behind everything with this picture. */
export async function makeBackground(f: Found): Promise<void> {
  const { editor } = await import('@/editor/canvas/EditorController'), a = await keep(f)
  await editor().setBackground({ type: 'image', assetId: a.id, opacity: 1 })
  editor().commit()
  used(f)
}
/** Adds it to whatever is open. Resolves to false when it could only be kept in the library. */
export async function putToUse(f: Found, at?: Point): Promise<boolean> {
  const w = useWorkspace.getState().workspace
  try {
    if (w?.found && canPlace(f)) { await w.found(f, at); used(f); return true }
    // Other studios take files. CANVIO's own drawings become one on the way.
    const file = f.insert && f.thumb?.startsWith('data:image/svg+xml,') ? { ...f, svg: decodeURIComponent(f.thumb.slice(19)) } : f
    const asset = await keep(file)
    if (w && w.accepts(asset)) { await w.insert([asset], at); used(f); return true }
    toast(`${f.name} is in your media library`, 'success')
  } catch (e) { toast(errorMessage(e), 'error') }
  return false
}

/** How the design editor does it. */
export async function placeInDesign(f: Found, at?: Point): Promise<void> {
  const [{ editor }, { insert }] = await Promise.all([import('@/editor/canvas/EditorController'), import('@/editor/elements/insert')])
  if (f.insert) return insert(f.insert, at)
  if (f.type === 'background') { const a = await keep(f); return insert({ type: 'backdrop', background: { type: 'image', assetId: a.id, opacity: 1 } }) }
  if (f.svg && editable(f.svg)) {
    const [{ svgToObject }, { useEditor }] = await Promise.all([import('@/editor/canvas/render'), import('@/stores/editor')])
    const { width, height } = useEditor.getState(), share = f.type === 'icon' ? 0.16 : f.type === 'sticker' ? 0.24 : 0.34, ratio = (f.width ?? 1) / (f.height ?? 1)
    const o = await svgToObject(f.svg, Math.min(width, height) * share * Math.min(1, ratio), { kind: 'graphic', name: f.name, source: sourceOf(f) })
    return editor().add(o, at)
  }
  const { placeAssets } = await import('@/editor/canvas/placeAssets')
  await placeAssets([await keep(f)], at)
}

/* Credits */

export const creditLine = (s: SourceInfo): string => `"${s.name}" by ${s.author || 'unknown'}, ${s.licence}${s.page ? `, ${s.page}` : ''}`
/** Work can come from anywhere, so what it says about itself is checked first. */
const whole = (s?: SourceInfo): s is SourceInfo => !!s && typeof s === 'object' && [s.id, s.name, s.licence].every((x) => typeof x === 'string')

/**
 * Everything from outside that is in the work, each named once, those that must be credited first. The
 * work can be pages, a document or a timeline: they all name their files as `assetId`.
 */
export function sourcesIn(work: unknown, assets: Asset[]): SourceInfo[] {
  const out = new Map<string, SourceInfo>(), origin = new Map(assets.filter((a) => a.origin).map((a) => [a.id, a.origin!]))
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (!v || typeof v !== 'object') return
    const o = v as { source?: SourceInfo; assetId?: string }, s = whole(o.source) ? o.source : origin.get(String(o.assetId ?? ''))
    if (whole(s)) out.set(plainId(s.id), s)
    for (const x of Object.values(v)) if (x && typeof x === 'object') walk(x)
  }
  walk(work)
  return [...out.values()].sort((a, b) => Number(b.credit) - Number(a.credit) || a.name.localeCompare(b.name))
}
