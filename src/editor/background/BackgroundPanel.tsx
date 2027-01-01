import { useWork } from '@/stores/work'
import { useMemo, useState } from 'react'
import { Button, Segmented, Slider } from '@/components/ui'
import { ColorBoard, GradientBoard, PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { UploadButton } from '@/features/uploads/DropZone'
import { AssetFace } from '@/features/uploads/MediaGrid'
import { IMAGE_ACCEPT } from '@/services/assets'
import { useEditor } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import type { Asset, Background } from '@/types'
import { cx } from '@/utils'
import { PATTERNS, getPattern, patternUrl } from './patterns'
import { coverCrop } from './place'

type Kind = Background['type']
const percent = (v: number) => `${Math.round(v * 100)}%`
const usable = (a: Asset) => !a.hidden && (a.type === 'image' || a.type === 'svg' || a.type === 'gif')

function PhotoOptions({ bg, put }: { bg: Extract<Background, { type: 'image' }>; put: (bg: Background) => void }) {
  const asset = useLibrary((s) => s.assets.find((a) => a.id === bg.assetId))
  const width = useEditor((s) => s.width), height = useEditor((s) => s.height)
  const zoom = bg.zoom ?? 1
  const crop = asset?.width && asset.height ? coverCrop(asset.width, asset.height, width, height, zoom) : null
  const roomX = !!crop && asset!.width! - crop.width > 1, roomY = !!crop && asset!.height! - crop.height > 1
  return (
    <div className="space-y-3">
      <Slider label="Zoom" min={1} max={4} step={0.01} value={zoom} resetTo={1} format={percent} onChange={(v) => put({ ...bg, zoom: v })} />
      {roomX && <Slider label="Left to right" min={0} max={1} step={0.005} value={bg.x ?? 0.5} resetTo={0.5} format={percent} onChange={(x) => put({ ...bg, x })} />}
      {roomY && <Slider label="Top to bottom" min={0} max={1} step={0.005} value={bg.y ?? 0.5} resetTo={0.5} format={percent} onChange={(y) => put({ ...bg, y })} />}
      <p className="text-xs text-soft">{roomX || roomY ? 'You can also drag the picture on the page.' : 'The picture fits the page exactly. Zoom in to move it.'}</p>
    </div>
  )
}

/** Everything behind the elements of one page. While it is open, the canvas only moves the background. */
export function BackgroundPanel() {
  const bg = useEditor((s) => s.pages.find((p) => p.id === s.pageId)?.background) ?? { type: 'color', color: '#ffffff' }
  const pageId = useEditor((s) => s.pageId)
  const several = useEditor((s) => s.pages.length > 1)
  const { assets } = useWork()
  const [tab, setTab] = useState<{ page: string; kind: Kind }>({ page: pageId, kind: bg.type })
  const [all, setAll] = useState(false)
  // Another page opens on its own kind of background.
  const kind = tab.page === pageId ? tab.kind : bg.type
  const photos = useMemo(() => assets.filter(usable), [assets])
  const put = (next: Background) => void editor().setBackground(next)
  /** Opacity belongs to the background it was set for, so a new kind starts solid. */
  const fade = (type: Kind) => (bg.type === type && bg.opacity !== undefined ? { opacity: bg.opacity } : {})
  const pickPhoto = (a: Asset | undefined) => a && put({ type: 'image', assetId: a.id, opacity: bg.type === 'image' ? bg.opacity : 1 })

  return (
    <div className="space-y-5">
      <Segmented label="Background type" value={kind} onChange={(k) => setTab({ page: pageId, kind: k })} options={[{ value: 'color', label: 'Solid' }, { value: 'gradient', label: 'Gradient' }, { value: 'image', label: 'Image' }, { value: 'pattern', label: 'Pattern' }]} />

      {kind === 'color' && <ColorBoard value={bg.type === 'color' ? bg.color : null} onChange={(color) => put({ type: 'color', color, ...fade('color') })} />}

      {kind === 'gradient' && <GradientBoard value={bg.type === 'gradient' ? bg : { type: 'gradient', angle: 45, stops: [{ offset: 0, color: '#7100D6' }, { offset: 1, color: '#B5E3C8' }] }} onChange={(p) => p.type === 'gradient' && put({ type: 'gradient', angle: p.angle, stops: p.stops, ...fade('gradient') })} />}

      {kind === 'image' && <>
        <UploadButton variant="outline" className="w-full" multiple={false} accept={IMAGE_ACCEPT} label={bg.type === 'image' ? 'Upload a replacement' : 'Upload an image'} onDone={(a) => pickPhoto(a.find(usable))} />
        {bg.type === 'image' && <PhotoOptions bg={bg} put={put} />}
        {photos.length > 0 && <section><h3 className="mb-2 text-[13px] font-medium">Your images</h3><div className="grid grid-cols-3 gap-2">{photos.slice(0, 60).map((a) => {
          const on = bg.type === 'image' && bg.assetId === a.id
          return <button key={a.id} type="button" aria-pressed={on} aria-label={`Use ${a.name} as the background`} title={a.name} onClick={() => pickPhoto(a)} className={cx('aspect-square overflow-hidden rounded-lg bg-ground ring-1 ring-inset ring-ink/6', on && 'outline-2 outline-offset-2 outline-brand')}><AssetFace asset={a} className="!object-cover" /></button>
        })}</div></section>}
      </>}

      {kind === 'pattern' && <>
        <div className="grid grid-cols-4 gap-2">{PATTERNS.map((p) => {
          const on = bg.type === 'pattern' && bg.pattern === p.id
          return <button key={p.id} type="button" aria-pressed={on} aria-label={p.name} title={p.name} onClick={() => put({ type: 'pattern', pattern: p.id, colors: p.colors, size: bg.type === 'pattern' ? bg.size : 10, ...fade('pattern') })} className={cx('aspect-square overflow-hidden rounded-lg ring-1 ring-inset ring-ink/10', on && 'outline-2 outline-offset-2 outline-brand')}><img src={patternUrl(p.id, p.colors, 40, 80, 80)} alt="" className="size-full" draggable={false} /></button>
        })}</div>
        {bg.type === 'pattern' && <>
          <Slider label="Pattern size" min={2} max={40} step={0.5} value={bg.size} format={(v) => `${v}%`} onChange={(size) => put({ ...bg, size })} />
          <div className="flex items-center justify-between text-[13px]">Colours<span className="flex">{getPattern(bg.pattern).colors.map((d, i) => <PaintButton key={i} solidOnly label={i ? `Pattern colour ${i}` : 'Pattern base colour'} value={{ type: 'color', color: bg.colors[i] ?? d }} onChange={(p) => p?.type === 'color' && put({ ...bg, colors: getPattern(bg.pattern).colors.map((c, j) => (j === i ? p.color : (bg.colors[j] ?? c))) })} />)}</span></div>
        </>}
      </>}

      <section className="space-y-4 border-t border-line pt-5">
        <Slider label="Opacity" min={0.05} max={1} step={0.05} value={bg.opacity ?? 1} resetTo={1} format={percent} onChange={(opacity) => put({ ...bg, opacity })} />
        {several && <Button size="sm" className="w-full" onClick={() => { void editor().setBackground(bg, true); setAll(true); setTimeout(() => setAll(false), 1600) }}>{all ? 'Applied to all pages' : 'Use on all pages'}</Button>}
      </section>
    </div>
  )
}
