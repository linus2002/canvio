import { useEffect, useState } from 'react'
import { useAssetUrl, useNear, useThumb } from '@/hooks'
import { useLibrary } from '@/stores/library'
import type { SerializedObject } from '@/types'
import { canvasToBlob, cx } from '@/utils'
import type { Found } from './types'

/* Pictures of what was found. Diagrams and mockups are drawn by the editor itself, once, when they come into view. */

const drawn = new Map<string, Promise<string>>()
async function draw(key: string): Promise<string> {
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
  const [{ renderPage }, { blankPage }] = await Promise.all([import('@/editor/canvas/render'), import('@/stores/library')])
  let objects: SerializedObject[], width: number, height: number, dx = 0, dy = 0
  if (kind === 'board') {
    objects = (await import('@/editor/board/cards')).BOARD_BLOCKS.find((b) => b.id === id)!.build()
    // Boards have no page of their own, so the picture is as large as what is on them.
    const box = objects.map((o) => ({ l: Number(o.left ?? 0), t: Number(o.top ?? 0), w: Number(o.width ?? 0) * Number(o.scaleX ?? 1), h: Number(o.height ?? 0) * Number(o.scaleY ?? 1), cx: o.originX === 'center', cy: o.originY === 'center' })).map((b) => ({ l: b.l - (b.cx ? b.w / 2 : 0), t: b.t - (b.cy ? b.h / 2 : 0), w: b.w, h: b.h }))
    dx = 24 - Math.min(...box.map((b) => b.l)); dy = 24 - Math.min(...box.map((b) => b.t))
    width = Math.max(...box.map((b) => b.l + b.w)) + dx + 24; height = Math.max(...box.map((b) => b.t + b.h)) + dy + 24
    objects = objects.map((o) => ({ ...o, left: Number(o.left ?? 0) + dx, top: Number(o.top ?? 0) + dy }))
  } else {
    const item = kind === 'mockup' ? (await import('@/editor/elements/mockups')).MOCKUPS.find((m) => m.id === id)! : (await import('@/features/infographic/blocks')).block(id)!
    objects = item.build(); width = item.width; height = item.height
  }
  return URL.createObjectURL(await canvasToBlob(await renderPage({ ...blankPage(), background: { type: 'color', color: '#ffffff' }, objects } as never, width, height, 360 / Math.max(width, height)), 'image/webp', 0.9))
}
const isDrawn = (t?: string) => !!t && /^(block|board|mockup):/.test(t)

export function Preview({ f, large, className }: { f: Found; large?: boolean; className?: string }) {
  const [ref, near] = useNear<HTMLSpanElement>(), [url, setUrl] = useState<string>(), [failed, setFailed] = useState(false), own = isDrawn(f.thumb)
  useEffect(() => {
    if (!own || !near) return
    let live = true, p = drawn.get(f.thumb!)
    if (!p) { p = draw(f.thumb!); drawn.set(f.thumb!, p); p.catch(() => drawn.delete(f.thumb!)) }
    p.then((u) => live && setUrl(u), () => live && setFailed(true))
    return () => { live = false }
  }, [own, near, f.thumb])
  // Somebody's own files have a small picture in the media library.
  const mine = useLibrary((s) => (f.asset ? s.assets.find((a) => a.id === f.asset) : undefined)), small = useThumb(near ? mine : undefined), full = useAssetUrl(large && mine && mine.type !== 'video' ? mine.id : undefined)
  const src = f.asset ? full ?? small : own ? url : f.svg ? `data:image/svg+xml,${encodeURIComponent(f.svg)}` : large ? f.preview ?? f.thumb : f.thumb
  return (
    <span ref={ref} className={cx('grid size-full place-items-center overflow-hidden', className)}>
      {failed ? <span aria-hidden className="px-2 text-center text-xs text-soft">No preview</span> : src && <img src={src} alt={large ? f.name : ''} loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => setFailed(true)} className={f.type === 'photo' || f.type === 'video' ? 'size-full object-cover' : 'size-full object-contain'} />}
    </span>
  )
}
