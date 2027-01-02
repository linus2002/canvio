import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Slider } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { loadImageElement } from '@/services/assets'
import type { ImageAdjustments, TintMode } from '@/types'
import { cx } from '@/utils'
import { LOOKS, LOOK_GROUPS, combined, type LookGroup } from './looks'
import { NEUTRAL, defaultsOf, stepsFor } from './specs'
import { TEXTURES } from './textures'

/* The controls for filters, colour and effects. Photo Studio and Video Studio both use them. */

type Key = Exclude<{ [K in keyof ImageAdjustments]-?: ImageAdjustments[K] extends number ? K : never }[keyof ImageAdjustments], undefined>
/** Name, lowest value, and what a full turn of the slider reads as. */
type Row = [Key, string, -1 | 0, number?]

const LIGHT: Row[] = [['brightness', 'Brightness', -1], ['exposure', 'Exposure', -1], ['contrast', 'Contrast', -1], ['highlights', 'Highlights', -1], ['shadows', 'Shadows', -1], ['gamma', 'Gamma', -1], ['fade', 'Fade', -1]]
const COLOR: Row[] = [['saturation', 'Saturation', -1], ['vibrance', 'Vibrance', -1], ['temperature', 'Temperature', -1], ['tint', 'Tint', -1], ['hue', 'Hue', -1, 180], ['grayscale', 'Grayscale', 0], ['sepia', 'Sepia', 0]]
const DETAIL: Row[] = [['sharpness', 'Sharpness', 0], ['clarity', 'Clarity', -1]]
export const ANGLE: Row[] = [['straighten', 'Straighten', -1, 45], ['tiltY', 'Vertical perspective', -1], ['tiltX', 'Horizontal perspective', -1]]
const BLUR: Row[] = [['blur', 'Blur', 0], ['gaussian', 'Gaussian blur', 0], ['motion', 'Motion blur', 0], ['glow', 'Glow', 0]]
const EDGES: Row[] = [['vignette', 'Vignette', -1], ['grain', 'Grain', 0], ['noise', 'Noise', 0]]
const SHAPE: Row[] = [['bulge', 'Bulge', -1], ['swirl', 'Swirl', -1], ['wave', 'Waves', -1]]
const MODES: [TintMode, string][] = [['soft', 'Soft'], ['normal', 'Cover'], ['multiply', 'Darken'], ['screen', 'Lighten'], ['overlay', 'Contrast']]

export const Group = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="group border-b border-line pb-3 last:border-0">
    <summary className="flex cursor-pointer list-none items-center justify-between rounded py-1.5 text-[13px] font-medium">{title}<ChevronDown size={14} className="text-soft transition-transform group-open:rotate-180" /></summary>
    <div className="space-y-3 pt-1.5">{children}</div>
  </details>
)

const SIZE = 72
export type Small = ImageData | null
export function smallOf(source: CanvasImageSource, width: number, height: number): ImageData {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!, k = SIZE / Math.min(width, height)
  c.width = c.height = SIZE
  g.drawImage(source, (SIZE - width * k) / 2, (SIZE - height * k) / 2, width * k, height * k)
  return g.getImageData(0, 0, SIZE, SIZE)
}
/** A small square of the photo, for the previews. */
export function useSmall(url: string | undefined): Small {
  const [data, setData] = useState<Small>(null)
  useEffect(() => {
    let live = true
    if (url) void loadImageElement(url).then((img) => { if (live) setData(smallOf(img, img.naturalWidth, img.naturalHeight)) }).catch(() => undefined)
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
      for (const { spec, values } of stepsFor(combined(NEUTRAL, look, 1), { width: SIZE, height: SIZE })) { const v = { ...defaultsOf(spec), ...values }; spec.cpu(copy, { ...v, ...spec.derive?.(v) }) }
      ref.current?.getContext('2d')!.putImageData(copy, 0, 0)
    }, look ? 10 + LOOKS.findIndex((l) => l.id === look) * 4 : 0)
    return () => clearTimeout(t)
  }, [small, look])
  return <canvas ref={ref} width={SIZE} height={SIZE} className="size-full object-cover" />
}

/** The filter library, each shown on the picture itself. `onChange` gets the filter and how strong it is. */
export function Filters({ small, look, amount, onChange }: { small: Small; look: string; amount: number; onChange: (look: string, amount: number) => void }) {
  const [group, setGroup] = useState<LookGroup | ''>('')
  const tile = (id: string, name: string) => <button key={id} type="button" aria-pressed={look === id} onClick={() => onChange(id, id === look ? amount : 1)} className="min-w-0 text-center text-[11px]"><span className={cx('mb-1 block aspect-square overflow-hidden rounded-lg bg-ground', look === id && 'outline-2 outline-offset-2 outline-brand')}><Preview small={small} look={id === 'none' ? undefined : id} /></span><span className="block truncate">{name}</span></button>
  return (
    <div className="space-y-3">
      <select aria-label="Kind of filter" className="field h-8 py-0 text-[13px]" value={group} onChange={(e) => setGroup(e.target.value as LookGroup | '')}><option value="">All filters</option>{LOOK_GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
      {look !== 'none' && <Slider typed label="Filter strength" min={0} max={100} value={Math.round(amount * 100)} resetTo={100} onChange={(v) => onChange(look, v / 100)} />}
      <div className="grid grid-cols-3 gap-2">{!group && tile('none', 'Original')}{LOOKS.filter((l) => !group || l.group === group).map((l) => tile(l.id, l.name))}</div>
    </div>
  )
}

type Put = (patch: Partial<ImageAdjustments>) => void
/** Makes the controls of one picture: sliders from the tables above, and colour buttons. */
export function controls(a: ImageAdjustments, put: Put) {
  const rows = (list: Row[]) => list.map(([k, label, min, full = 100]) => <Slider typed key={k} label={label} min={min * full} max={full} value={Math.round(a[k] * full)} resetTo={0} onChange={(v) => put({ [k]: v / full })} />)
  const color = (k: 'duoDark' | 'duoLight' | 'overlayColor' | 'gradientFrom' | 'gradientTo' | 'outlineColor', label: string, fallback: string) => <PaintButton solidOnly label={label} value={{ type: 'color', color: a[k] ?? fallback }} onChange={(p) => p?.type === 'color' && put({ [k]: p.color })} />
  const how = (k: 'overlayMode' | 'gradientMode', label: string) => <select aria-label={label} className="field ml-auto h-8 w-28 py-0 text-[13px]" value={a[k] ?? 'soft'} onChange={(e) => put({ [k]: e.target.value as TintMode })}>{MODES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
  return { rows, color, how }
}

export function Tones({ a, put }: { a: ImageAdjustments; put: Put }) {
  const { rows } = controls(a, put)
  return (
    <>
        <Group title="Light" open>{rows(LIGHT)}</Group>
        <Group title="Colour" open>{rows(COLOR)}</Group>
        <Group title="Detail" open>{rows(DETAIL)}</Group>
    </>
  )
}

export function Effects({ a, put }: { a: ImageAdjustments; put: Put }) {
  const { rows, color, how } = controls(a, put)
  return (
    <>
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
    </>
  )
}
