import { useEffect, useRef, useState } from 'react'
import { assetUrl, thumbUrl } from '@/services/assets'
import { category } from '@/features/templates/categories'
import { useOtherTab } from '@/stores/library'
import type { Template } from '@/features/templates/types'
import type { Asset, PageDoc } from '@/types'
import { canvasToBlob } from '@/utils'

// The drawing engine is large, so the home page appears first and loads it for the previews.
const renderPage: typeof import('@/editor/canvas/render').renderPage = async (...a) => (await import('@/editor/canvas/render')).renderPage(...a)

export function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export function useAssetUrl(id: string | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let live = true
    setUrl(undefined)
    if (id) void assetUrl(id).then((u) => live && setUrl(u ?? undefined))
    return () => { live = false }
  }, [id])
  return url
}

/** The small preview of a file, or nothing for files that have no picture. */
export function useThumb(asset: Asset | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  const key = asset && `${asset.id} ${asset.thumbRef ?? ''}`
  const latest = useRef(asset)
  latest.current = asset
  useEffect(() => {
    let live = true
    setUrl(undefined)
    if (latest.current) void thumbUrl(latest.current).then((u) => live && setUrl(u ?? undefined), () => undefined)
    return () => { live = false }
  }, [key])
  return url
}

/** One preview at a time, so a wall of templates never blocks scrolling. */
const oneByOne = () => {
  let queue: Promise<unknown> = Promise.resolve()
  return <T,>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(() => new Promise((r) => setTimeout(r))).then(job)
    queue = next.catch(() => undefined)
    return next
  }
}
const inLine = oneByOne(), inPageLine = oneByOne()

const previews = new Map<string, Promise<string>>()

export function templatePreview(t: Template, page = 0): Promise<string> {
  const key = `${t.id}:${page}`
  let p = previews.get(key)
  if (!p) {
    const { width, height } = category(t.categoryId)
    p = inLine(async () => {
      const c = await renderPage(t.build()[page], width, height, Math.min(1, 560 / Math.max(width, height)))
      return URL.createObjectURL(await canvasToBlob(c, 'image/webp', 0.88))
    })
    previews.set(key, p)
    p.catch(() => previews.delete(key))
  }
  return p
}

/** Renders once the element first comes near the viewport. */
export function useTemplatePreview(t: Template, page = 0) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let live = true
    setUrl(undefined)
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      templatePreview(t, page).then((u) => live && setUrl(u), () => undefined)
    }, { rootMargin: '300px' })
    if (ref.current) io.observe(ref.current)
    return () => { live = false; io.disconnect() }
  }, [t, page])
  return { ref, url }
}

/* Pages are immutable, so a page object is its own cache key. */
const thumbs = new WeakMap<PageDoc, string>()

/** True once the element has come near the visible part of the window or its list. */
export function useNear<T extends HTMLElement>(margin = '300px'): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null), [near, setNear] = useState(false)
  useEffect(() => {
    if (near || !ref.current) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true) }, { rootMargin: margin })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [near, margin])
  return [ref, near]
}

/** Pictures of pages, also one at a time. `on` can wait until the picture is about to be seen. */
export function usePageThumb(page: PageDoc, w: number, h: number, delay = 350, on = true): string | undefined {
  const [url, setUrl] = useState(() => thumbs.get(page))
  useEffect(() => {
    const hit = thumbs.get(page)
    if (hit) return setUrl(hit)
    if (!on) return
    let live = true
    const timer = setTimeout(async () => {
      try {
        // The open page is already drawn, so its picture is copied instead of rendered from scratch.
        const open = (await import('@/editor/canvas/EditorController')).editorOrNull()
        const c = open?.snapshot(page, 260) ?? await inPageLine(async () => (live ? renderPage(page, w, h, Math.min(1, 260 / Math.max(w, h))) : null))
        if (!c) return
        const u = c.toDataURL('image/webp', 0.8)
        thumbs.set(page, u)
        if (live) setUrl(u)
      } catch { /* The strip shows a blank page until the next change. */ }
    }, delay)
    return () => { live = false; clearTimeout(timer) }
  }, [page, w, h, delay, on])
  return url
}

export function useTitle(title: string): void {
  useEffect(() => { document.title = title ? `${title} | Canvio` : 'Canvio' }, [title])
}

/** Goes up when another tab saved this project and nothing here is waiting, so the page reads it again. */
export function useAgain(id: string, calm: () => boolean): number {
  const n = useOtherTab((s) => s.saved[id] ?? 0), [again, setAgain] = useState(0), last = useRef(n), ready = useRef(calm)
  ready.current = calm
  useEffect(() => { if (n !== last.current) { last.current = n; if (ready.current()) setAgain((x) => x + 1) } }, [n])
  return again
}
