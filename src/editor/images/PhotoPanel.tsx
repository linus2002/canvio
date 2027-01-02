import { Bandage, ChevronDown, Eye, ImageDown, Scaling, Scissors, SendToBack, Sparkles, SquareDashed } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Segmented, Slider } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor, editorOrNull } from '@/editor/canvas/EditorController'
import { useAssetUrl } from '@/hooks'
import { loadImageElement } from '@/services/assets'
import { useEditor, type SelectionInfo } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { ImageAdjustments, TintMode } from '@/types'
import { cx, errorMessage } from '@/utils'
import { NEUTRAL } from './AdjustFilter'
import { autoAdjust } from './auto'
import { BlendPick } from './BlendPick'
import { filtersFor } from './filters'
import { LOOKS, LOOK_GROUPS, combined, type LookGroup } from './looks'
import { TEXTURES } from './textures'

type Key = Exclude<{ [K in keyof ImageAdjustments]-?: ImageAdjustments[K] extends number ? K : never }[keyof ImageAdjustments], undefined>
/** Name, lowest value, and what a full turn of the slider reads as. */
type Row = [Key, string, -1 | 0, number?]

const LIGHT: Row[] = [['brightness', 'Brightness', -1], ['exposure', 'Exposure', -1], ['contrast', 'Contrast', -1], ['highlights', 'Highlights', -1], ['shadows', 'Shadows', -1], ['gamma', 'Gamma', -1], ['fade', 'Fade', -1]]
const COLOR: Row[] = [['saturation', 'Saturation', -1], ['vibrance', 'Vibrance', -1], ['temperature', 'Temperature', -1], ['tint', 'Tint', -1], ['hue', 'Hue', -1, 180], ['grayscale', 'Grayscale', 0], ['sepia', 'Sepia', 0]]
const DETAIL: Row[] = [['sharpness', 'Sharpness', 0], ['clarity', 'Clarity', -1]]
const ANGLE: Row[] = [['straighten', 'Straighten', -1, 45], ['tiltY', 'Vertical perspective', -1], ['tiltX', 'Horizontal perspective', -1]]
const BLUR: Row[] = [['blur', 'Blur', 0], ['gaussian', 'Gaussian blur', 0], ['motion', 'Motion blur', 0], ['glow', 'Glow', 0]]
const EDGES: Row[] = [['vignette', 'Vignette', -1], ['grain', 'Grain', 0], ['noise', 'Noise', 0]]
const SHAPE: Row[] = [['bulge', 'Bulge', -1], ['swirl', 'Swirl', -1], ['wave', 'Waves', -1]]
const MODES: [TintMode, string][] = [['soft', 'Soft'], ['normal', 'Cover'], ['multiply', 'Darken'], ['screen', 'Lighten'], ['overlay', 'Contrast']]

const Group = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="group border-b border-line pb-3 last:border-0">
    <summary className="flex cursor-pointer list-none items-center justify-between rounded py-1.5 text-[13px] font-medium">{title}<ChevronDown size={14} className="text-soft transition-transform group-open:rotate-180" /></summary>
    <div className="space-y-3 pt-1.5">{children}</div>
  </details>
)

const SIZE = 72
type Small = ImageData | null
/** A small square of the photo, for the previews. */
function useSmall(url: string | undefined): Small {
  const [data, setData] = useState<Small>(null)
  useEffect(() => {
    let live = true
    if (url) void loadImageElement(url).then((img) => {
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!, k = SIZE / Math.min(img.naturalWidth, img.naturalHeight)
      c.width = c.height = SIZE
      g.drawImage(img, (SIZE - img.naturalWidth * k) / 2, (SIZE - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k)
      if (live) setData(g.getImageData(0, 0, SIZE, SIZE))
    }).catch(() => undefined)
    return () => { live = false }
  }, [url])
  return data
}

/** The real filter on a small copy of the photo. Each waits its turn, so opening the list stays quick. */
function Preview({ small, look }: { small: Small; look?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!small) return
    const t = setTimeout(() => {
      const copy = new ImageData(new Uint8ClampedArray(small.data), SIZE, SIZE)
      // The soft blur works on whole pictures only, and cannot be seen at this size.
      for (const f of filtersFor(combined(NEUTRAL, look, 1), { width: SIZE, height: SIZE })) if (f.type !== 'Blur') f.applyTo2d({ imageData: copy } as Parameters<typeof f.applyTo2d>[0])
      ref.current?.getContext('2d')!.putImageData(copy, 0, 0)
    }, look ? 10 + LOOKS.findIndex((l) => l.id === look) * 4 : 0)
    return () => clearTimeout(t)
  }, [small, look])
  return <canvas ref={ref} width={SIZE} height={SIZE} className="size-full object-cover" />
}

function Filters({ s, url }: { s: SelectionInfo; url: string | undefined }) {
  const im = s.image!, small = useSmall(url), [group, setGroup] = useState<LookGroup | ''>('')
  const tile = (id: string, name: string) => <button key={id} type="button" aria-pressed={im.preset === id} onClick={() => editor().setAdjust(im.adjust, id, id === im.preset ? im.amount : 1)} className="min-w-0 text-center text-[11px]"><span className={cx('mb-1 block aspect-square overflow-hidden rounded-lg bg-ground', im.preset === id && 'outline-2 outline-offset-2 outline-brand')}><Preview small={small} look={id === 'none' ? undefined : id} /></span><span className="block truncate">{name}</span></button>
  return (
    <div className="space-y-3">
      <select aria-label="Kind of filter" className="field h-8 py-0 text-[13px]" value={group} onChange={(e) => setGroup(e.target.value as LookGroup | '')}><option value="">All filters</option>{LOOK_GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
      {im.preset !== 'none' && <Slider typed label="Filter strength" min={0} max={100} value={Math.round(im.amount * 100)} resetTo={100} onChange={(v) => editor().setAdjust(im.adjust, im.preset, v / 100)} />}
      <div className="grid grid-cols-3 gap-2">{!group && tile('none', 'Original')}{LOOKS.filter((l) => !group || l.group === group).map((l) => tile(l.id, l.name))}</div>
    </div>
  )
}

export function PhotoPanel({ s }: { s: SelectionInfo }) {
  const im = s.image!, a = im.adjust, url = useAssetUrl(im.assetId ?? undefined), tab = useEditor((e) => e.photoTab), [peek, setPeek] = useState(false), [saving, setSaving] = useState(false)
  const put = (patch: Partial<ImageAdjustments>) => editor().setAdjust({ ...a, ...patch }), edited = im.preset !== 'none' || Object.values(a).some((v) => typeof v === 'number' && v)
  const rows = (list: Row[]) => list.map(([k, label, min, full = 100]) => <Slider typed key={k} label={label} min={min * full} max={full} value={Math.round(a[k] * full)} resetTo={0} onChange={(v) => put({ [k]: v / full })} />)
  const color = (k: 'duoDark' | 'duoLight' | 'overlayColor' | 'gradientFrom' | 'gradientTo' | 'outlineColor', label: string, fallback: string) => <PaintButton solidOnly label={label} value={{ type: 'color', color: a[k] ?? fallback }} onChange={(p) => p?.type === 'color' && put({ [k]: p.color })} />
  const how = (k: 'overlayMode' | 'gradientMode', label: string) => <select aria-label={label} className="field ml-auto h-8 w-28 py-0 text-[13px]" value={a[k] ?? 'soft'} onChange={(e) => put({ [k]: e.target.value as TintMode })}>{MODES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
  const look = (on: boolean) => { setPeek(on); editorOrNull()?.compare(on) }
  // Letting go outside the button, or closing the panel, ends the comparison too.
  useEffect(() => { if (!peek) return; const end = () => look(false); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('blur', end); return () => { removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('blur', end) } }, [peek])
  const save = async () => {
    setSaving(true)
    try { const made = await (await import('./save')).savePhoto(); if (made) toast(`${made.name} is in your library. The original is still there too.`, 'success') } catch (e) { toast(errorMessage(e), 'error') } finally { setSaving(false) }
  }
  const auto = async () => {
    if (!url) return
    const img = await loadImageElement(url), c = document.createElement('canvas'), k = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight)), g = c.getContext('2d', { willReadFrequently: true })!
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    g.drawImage(img, 0, 0, c.width, c.height)
    const next = autoAdjust(g.getImageData(0, 0, c.width, c.height).data)
    if (Object.values(next).every((v) => !v)) return toast('This photo is already even')
    put(next)
  }
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" icon={Eye} disabled={!edited} aria-pressed={peek} title="Hold to see the photo without edits" onPointerDown={() => look(true)} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); look(true) } }} onKeyUp={() => look(false)}>{peek ? 'Before' : 'Hold to compare'}</Button>
        <Button size="sm" disabled={!edited} onClick={() => editor().setAdjust(NEUTRAL, 'none')}>Reset all</Button>
      </div>
      {im.assetId && <div className="grid grid-cols-4 gap-1.5">{([['cutout', 'Background', Scissors], ['retouch', 'Retouch', Bandage], ['select', 'Select', SquareDashed], ['size', 'Size', Scaling]] as const).map(([dialog, name, I]) => <button key={dialog} type="button" onClick={() => useEditor.setState({ dialog })} className="flex flex-col items-center gap-1 rounded-lg border border-line py-2 text-[11px] hover:bg-ground"><I size={16} />{name}</button>)}</div>}
      <Segmented label="Photo tools" value={tab} onChange={(photoTab) => useEditor.setState({ photoTab })} options={[{ value: 'filters', label: 'Filters' }, { value: 'adjust', label: 'Adjust' }, { value: 'effects', label: 'Effects' }]} />
      {tab === 'filters' && <Filters s={s} url={url} />}
      {tab === 'adjust' && <div className="space-y-2">
        <Button size="sm" className="w-full" icon={Sparkles} title="Sets the sliders from how the light and colours are spread" onClick={() => void auto()}>Auto correct</Button>
        <Group title="Light" open>{rows(LIGHT)}</Group>
        <Group title="Colour" open>{rows(COLOR)}</Group>
        <Group title="Detail" open>{rows(DETAIL)}</Group>
        <Group title="Angle and perspective" open={ANGLE.some(([k]) => a[k])}>{rows(ANGLE)}<p className="text-xs text-soft">The photo is enlarged just enough to leave no empty corners.</p></Group>
        <Group title="Opacity and blend" open><Slider typed label="Opacity" min={0} max={100} value={Math.round(s.opacity * 100)} resetTo={100} onChange={(v) => editor().setOpacity(v / 100)} /><BlendPick s={s} /></Group>
      </div>}
      {tab === 'effects' && <div className="space-y-2">
        <Group title="Blur and glow" open>{rows(BLUR)}{a.motion > 0 && rows([['motionAngle', 'Direction', -1, 90]])}</Group>
        <Group title="Colour over the photo" open>
          {rows([['duotone', 'Duotone', 0]])}{a.duotone > 0 && <div className="flex items-center gap-1 text-[13px] text-soft">Dark and light{color('duoDark', 'Dark colour of the duotone', '#2a0a5e')}{color('duoLight', 'Light colour of the duotone', '#ffd9a8')}</div>}
          {rows([['overlay', 'Colour', 0]])}{a.overlay > 0 && <div className="flex items-center gap-1 text-[13px] text-soft">Colour{color('overlayColor', 'Colour over the photo', '#ff7a3d')}{how('overlayMode', 'How the colour mixes')}</div>}
          {rows([['gradient', 'Gradient', 0]])}{a.gradient > 0 && <><div className="flex items-center gap-1 text-[13px] text-soft">From, to{color('gradientFrom', 'First colour of the gradient', '#7100d6')}{color('gradientTo', 'Second colour of the gradient', '#ff4fcb')}{how('gradientMode', 'How the gradient mixes')}</div>{rows([['gradientAngle', 'Direction', -1, 180]])}</>}
        </Group>
        <Group title="Texture and edges" open>
          {rows([['texture', 'Texture', 0]])}
          <div role="group" aria-label="Kind of texture" className="flex flex-wrap gap-1.5">{TEXTURES.map((t) => { const on = a.texture > 0 && (a.textureId ?? 'paper') === t.id; return <button key={t.id} type="button" aria-pressed={on} onClick={() => put(on ? { texture: 0 } : { textureId: t.id, texture: a.texture || 0.6 })} className={cx('rounded-full border px-2.5 py-0.5 text-xs', on ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line text-soft hover:bg-brand-soft')}>{t.name}</button> })}</div>
          {rows(EDGES)}
        </Group>
        <Group title="Distort" open={SHAPE.some(([k]) => a[k])}>{rows(SHAPE)}</Group>
        <Group title="Outline" open={a.outline > 0}>{rows([['outline', 'Outline', 0]])}{a.outline > 0 && <div className="flex items-center gap-1 text-[13px] text-soft">Colour{color('outlineColor', 'Colour of the outline', '#ffffff')}</div>}<p className="text-xs text-soft">Follows the edge of a cut-out photo. Use Border for a whole photo.</p></Group>
      </div>}
      <div className="space-y-2 border-t border-line pt-4">
        <Button size="sm" className="w-full" icon={ImageDown} disabled={saving} onClick={() => void save()}>{saving ? 'Saving' : 'Save a copy to your library'}</Button>
        <Button size="sm" className="w-full" icon={SendToBack} onClick={() => useEditor.setState({ dialog: 'transfer' })}>Use in another project</Button>
      </div>
    </div>
  )
}
