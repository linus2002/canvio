import { Shuffle } from 'lucide-react'
import { Button, Slider } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { placeAssets } from '@/editor/canvas/placeAssets'
import { COLLAGE_DEFAULTS, COLLAGE_LAYOUTS } from '@/features/collage/layouts'
import { UploadButton } from '@/features/uploads/DropZone'
import { useEditor } from '@/stores/editor'
import type { SerializedObject } from '@/types'
import { cx } from '@/utils'
import { Group } from './parts'

const isPhoto = (o: SerializedObject) => o.kind === 'image' && !o.locked

/** Zoom and position of the selected photo inside its place. */
function PhotoView() {
  const view = useEditor((s) => s.selection?.image?.view)
  if (!view) return <p className="mb-6 rounded-lg bg-ground p-3 text-xs text-soft">Select a photo to zoom and move it inside its place. Drag one photo onto another to swap them.</p>
  const put = (p: Partial<typeof view>) => editor().setPhotoView({ ...view, ...p })
  const pc = (v: number) => `${Math.round(v * 100)}%`
  return <Group title="Selected photo"><div className="space-y-3">
    <Slider label="Zoom" min={1} max={4} step={0.02} value={Math.min(4, view.zoom)} resetTo={1} format={pc} onChange={(zoom) => put({ zoom })} />
    <Slider label="Left to right" min={0} max={1} step={0.01} value={view.x} resetTo={0.5} format={pc} onChange={(x) => put({ x })} />
    <Slider label="Top to bottom" min={0} max={1} step={0.01} value={view.y} resetTo={0.5} format={pc} onChange={(y) => put({ y })} />
  </div></Group>
}

export default function CollagePanel() {
  const page = useEditor((s) => s.pages.find((p) => p.id === s.pageId)), u = useEditor((s) => Math.min(s.width, s.height) / 1200)
  if (!page) return null
  const spec = page.collage ?? { ...COLLAGE_DEFAULTS, layout: '' }
  const photos = page.objects.filter(isPhoto).length, free = spec.layout === 'free'
  const set = (p: Parameters<ReturnType<typeof editor>['setCollage']>[0]) => editor().setCollage(p)
  const px = (v: number) => String(Math.round(v))
  return (
    <>
      <UploadButton className="mb-6 w-full" label="Add photos" accept=".png,.jpg,.jpeg,.svg,.gif,.webp" onDone={(a) => void placeAssets(a)} />
      <Group title="Layout">
        <div role="radiogroup" aria-label="Collage layout" className="grid grid-cols-5 gap-1.5">
          {COLLAGE_LAYOUTS.map((l) => {
            const off = l.cells.length < photos
            return <button key={l.id} type="button" role="radio" aria-checked={spec.layout === l.id} aria-label={l.name} title={off ? `${l.name} has room for ${l.cells.length} of your ${photos} photos` : l.name} disabled={off} onClick={() => set({ layout: l.id })} className={cx('rounded-lg p-1.5 disabled:opacity-30', spec.layout === l.id ? 'bg-brand-tint' : 'hover:bg-ground')}><svg viewBox="0 0 100 100" className="w-full">{l.cells.map(([x, y, w, h], i) => <rect key={i} x={x * 10 + 2} y={y * 10 + 2} width={w * 10 - 4} height={h * 10 - 4} rx="3" fill={spec.layout === l.id ? '#7100d6' : i % 2 ? '#dccbf2' : '#c3a8e6'} />)}</svg></button>
          })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" aria-pressed={free} disabled={!page.collage || free} onClick={() => set({ layout: 'free' })}>Freeform</Button><Button size="sm" icon={Shuffle} disabled={!photos} onClick={() => editor().scatterPhotos()}>Scatter</Button></div>
        {free && <p className="mt-2 text-xs text-soft">Photos can be moved, turned and resized freely. Pick a layout to line them up again.</p>}
      </Group>
      {!free && page.collage && <Group title="Spacing and edges"><div className="space-y-3">
        <Slider label="Spacing" min={0} max={Math.round(80 * u)} value={spec.gap} format={px} onChange={(gap) => set({ gap })} />
        <Slider label="Margin" min={0} max={Math.round(160 * u)} value={spec.margin} format={px} onChange={(margin) => set({ margin })} />
        <Slider label="Rounded corners" min={0} max={Math.round(200 * u)} value={spec.radius} format={px} onChange={(radius) => set({ radius })} />
        <Slider label="Border" min={0} max={Math.round(40 * u)} value={spec.border} format={px} onChange={(border) => set({ border })} />
        {spec.border > 0 && <div className="flex items-center justify-between text-[13px]">Border colour<PaintButton solidOnly label="Photo border colour" value={{ type: 'color', color: spec.borderColor }} onChange={(p) => p?.type === 'color' && set({ borderColor: p.color })} /></div>}
      </div></Group>}
      <PhotoView />
      <Group title="Page"><Button className="w-full" onClick={() => editor().editBackground()}>Change background</Button></Group>
    </>
  )
}
