import type { NavigateFunction } from 'react-router'
import { imageJson } from '@/editor/images/imageJson'
import { designPath, openSharedFile } from '@/features/projects/actions'
import { MAX_SIZE, MIN_SIZE, category } from '@/features/templates/categories'
import { blankPage, createDesign } from '@/stores/library'
import { uploadFiles } from '@/stores/uploads'
import { toast } from '@/stores/ui'
import type { Asset, DesignMeta, PageDoc } from '@/types'
import { clamp, errorMessage } from '@/utils'
import type { Studio } from './studios'

const isPicture = (a: Asset) => a.type === 'image' || a.type === 'svg' || a.type === 'gif'
const nameOf = (file: { name: string }) => file.name.replace(/\.[^.]+$/, '')
/** Page sizes stay inside what the editor can draw, in the picture's own proportions. */
const sizeFor = (a: Asset) => {
  const w = a.width ?? 1200, h = a.height ?? 1200, k = Math.min(1, MAX_SIZE / Math.max(w, h))
  return { width: clamp(Math.round(w * k), MIN_SIZE, MAX_SIZE), height: clamp(Math.round(h * k), MIN_SIZE, MAX_SIZE) }
}

const centred = (a: Asset, w: number, h: number, share = 0.8, n = 1): PageDoc => ({ ...blankPage(n), objects: [imageJson(a, { x: (w * (1 - share)) / 2, y: (h * (1 - share)) / 2, w: w * share, h: h * share }, 'contain')] })

/** Starts a project from files, in the way that suits the studio they were dropped on. */
export async function startFromFiles(go: NavigateFunction, s: Studio, files: File[]): Promise<void> {
  const own = files.find((f) => /\.canvio$/i.test(f.name))
  if (own) return openSharedFile(go, own)
  try {
    const made = await build(s, files)
    if (made) void go(designPath(made))
  } catch (e) { toast(errorMessage(e), 'error') }
}

/** Photos to work on, one on each page, at the size of the first. */
export async function photoProject(pictures: Asset[]): Promise<DesignMeta | undefined> {
  const size = sizeFor(pictures[0]), pages = pictures.map((a, i) => ({ ...centred(a, size.width, size.height, 1, i + 1), name: nameOf(a).slice(0, 60) }))
  const face = await (await import('@/features/transfer/transfer')).thumbnail(pages[0], size, false).catch(() => undefined)
  return createDesign({ title: nameOf(pictures[0]), categoryId: 'photo', kind: 'design', ...size, pages, ...(face ? { extra: { thumbnail: face } } : {}) })
}

async function build(s: Studio, files: File[]): Promise<DesignMeta | undefined> {
  if (s.kind === 'document') return (await import('@/features/documents/importDocument')).documentFromFiles(files)
  if (s.kind === 'sheet') return (await import('@/features/sheets/files/open')).spreadsheetFromFile(files[0])
  const assets = await uploadFiles(files)
  if (!assets.length) return
  const title = nameOf(assets[0])
  if (s.kind === 'email') return (await import('@/features/email/start')).emailFromPictures(title, assets)
  if (s.kind === 'video') return (await import('@/features/video/starters')).videoFromAssets(title, assets)

  const deck = assets.find((a) => a.type === 'pptx')
  if (deck) {
    const d = await (await import('@/features/assets/office')).slidesToPages(deck)
    if (!d.pages.length) throw new Error(`${deck.name} has no slides`)
    return createDesign({ title: nameOf(deck), categoryId: 'presentation', width: d.width, height: d.height, pages: d.pages })
  }
  const pictures = assets.filter(isPicture)
  const pdf = assets.find((a) => a.type === 'pdf')
  if (!pictures.length && !pdf) throw new Error(`Pick pictures to start a ${s.noun}`)
  const first = s.sizes[0] ?? { categoryId: s.categories[0], ...sizeFor(pictures[0] ?? pdf!) }
  const { width, height, categoryId } = first
  const base = { title, categoryId, width, height, kind: s.kind }

  if (pdf && !pictures.length) {
    const p = await (await import('@/services/pdf')).pdfToPages(pdf)
    const k = category(categoryId).width / p.width
    return createDesign({ ...base, width: Math.round(p.width * k), height: Math.round(p.height * k), pages: p.pages })
  }
  switch (s.id) {
    case 'photo': return photoProject(pictures)
    case 'collage': return createDesign({ ...base, pages: [(await import('@/features/collage/layouts')).collagePage(pictures, width, height)] })
    case 'whiteboard': {
      const across = Math.ceil(Math.sqrt(pictures.length))
      return createDesign({ ...base, pages: [{ ...blankPage(), objects: pictures.map((a, i) => imageJson(a, { x: (i % across) * 460, y: Math.floor(i / across) * 460, w: 420, h: 420 }, 'contain')) }] })
    }
    case 'custom': { const size = sizeFor(pictures[0]); return createDesign({ ...base, ...size, pages: pictures.map((a, i) => centred(a, size.width, size.height, 1, i + 1)) }) }
    default: return createDesign({ ...base, pages: pictures.map((a, i) => centred(a, width, height, s.id === 'presentation' ? 0.92 : 0.8, i + 1)) })
  }
}
