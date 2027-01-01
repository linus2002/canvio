import type { NavigateFunction } from 'react-router'
import { imageJson } from '@/editor/images/imageJson'
import { designPath } from '@/features/projects/actions'
import { MAX_SIZE, MIN_SIZE } from '@/features/templates/categories'
import { isPicture } from '@/services/assets'
import { blankPage, createDesign, markUsed } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset, DesignMeta } from '@/types'
import { clamp, errorMessage } from '@/utils'

const nameOf = (a: Asset) => a.name.replace(/\.[^.]+$/, '')
export const canStart = (a: Asset): boolean => a.type !== 'font' && a.type !== 'icc'

/** Starts the project that suits a file: slides become a presentation, Word a document, video and sound a video. */
async function begin(a: Asset): Promise<DesignMeta | undefined> {
  const title = nameOf(a)
  if (a.type === 'pptx') {
    const { pages, width, height } = await (await import('./office')).slidesToPages(a)
    if (!pages.length) throw new Error(`${a.name} has no slides`)
    return createDesign({ title, categoryId: 'presentation', width, height, pages })
  }
  if (a.type === 'docx') return (await import('@/features/documents/importDocument')).documentFromAsset(a)
  if (a.type === 'video' || a.type === 'audio') return (await import('@/features/video/starters')).videoFromAssets(title, [a])
  if (a.type === 'pdf') {
    const p = await (await import('@/services/pdf')).pdfToPages(a)
    return createDesign({ title, categoryId: 'custom', width: Math.round(p.width), height: Math.round(p.height), pages: p.pages })
  }
  if (!isPicture(a)) return undefined
  const w = a.width || 1200, h = a.height || 1200, k = Math.min(1, MAX_SIZE / Math.max(w, h))
  const width = clamp(Math.round(w * k), MIN_SIZE, MAX_SIZE), height = clamp(Math.round(h * k), MIN_SIZE, MAX_SIZE)
  return createDesign({ title, categoryId: 'custom', width, height, pages: [{ ...blankPage(), objects: [imageJson(a, { x: 0, y: 0, w: width, h: height }, 'contain')] }] })
}

export async function startFromAsset(go: NavigateFunction, a: Asset): Promise<boolean> {
  try {
    const made = await begin(a)
    if (!made) return false
    markUsed([a.id])
    void go(designPath(made))
    return true
  } catch (e) { toast(errorMessage(e), 'error'); return false }
}
