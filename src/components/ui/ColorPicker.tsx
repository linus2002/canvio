import { GRADIENTS } from './gradients'
import { Ban, Pipette, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Paint } from '@/stores/editor'
import { useActiveBrandKit } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { cx } from '@/utils'
import { normalizeHex } from '@/utils/color'
import { Popover, Segmented, Slider } from '.'

export const PALETTE = [
  '#16211D', '#55635D', '#A3AFA9', '#E2E8E5', '#FFFFFF', '#7A1F2B', '#E9546B', '#FFB9C6', '#D96A22', '#FF8A3D', '#FFC79E', '#F2B705',
  '#4B00A8', '#7100D6', '#A000E8', '#D000D9', '#FF4FCB', '#FFD84D', '#FFF1DC', '#075F46', '#0B7A5B', '#5DB295', '#B5E3C8', '#1F4E79', '#2F6F9F', '#A9D8FF', '#2A1F4A', '#8B6FE0', '#CDBBFF',
]


const Swatch = ({ color, active, onPick, label }: { color: string; active?: boolean; onPick: () => void; label?: string }) => (
  <button type="button" aria-label={label ?? color} title={label ?? color} aria-pressed={active} onClick={onPick} className={cx('aspect-square w-full rounded-md ring-1 ring-inset ring-ink/15', active && 'outline-2 outline-offset-1 outline-brand')} style={{ background: color }} />
)

const Row = ({ title, colors, value, onPick }: { title: string; colors: string[]; value: string | null; onPick: (c: string) => void }) =>
  colors.length ? (
    <div>
      <p className="mb-1.5 text-xs text-soft">{title}</p>
      <div className="grid grid-cols-8 gap-1.5">{colors.map((c, i) => <Swatch key={c + i} color={c} active={value?.toLowerCase() === c.toLowerCase()} onPick={() => onPick(c)} />)}</div>
    </div>
  ) : null

interface EyeDropperApi { new (): { open(): Promise<{ sRGBHex: string }> } }

/** The picker body, for use inside panels. `onChange` fires live; `onDone` records a recent colour. */
export function ColorBoard({ value, onChange, designColors = [] }: { value: string | null; onChange: (c: string) => void; designColors?: string[] }) {
  const kit = useActiveBrandKit()
  const recent = useProfile((s) => s.recentColors)
  const [hex, setHex] = useState(value ?? '')
  const latest = useRef(value)
  useEffect(() => { setHex(value ?? ''); latest.current = value }, [value])
  const pick = (c: string) => { const n = normalizeHex(c); if (n) { latest.current = n; onChange(n) } }
  const remember = () => { if (latest.current) useProfile.getState().pushColor(latest.current) }
  const Dropper = (window as unknown as { EyeDropper?: EyeDropperApi }).EyeDropper
  return (
    <div className="space-y-3.5">
      <div className="flex gap-2">
        <label className="relative size-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-inset ring-ink/15" style={{ background: value ?? '#fff' }}>
          <span className="sr-only">Choose any colour</span>
          <input type="color" className="absolute -inset-2 size-16 cursor-pointer opacity-0" value={normalizeHex(value ?? '') ?? '#000000'} onChange={(e) => pick(e.target.value)} onBlur={remember} />
          <Plus size={16} className="pointer-events-none absolute inset-0 m-auto mix-blend-difference" color="#fff" />
        </label>
        <input aria-label="Hex colour" className="field tabular-nums" placeholder="#7100D6" value={hex} spellCheck={false}
          onChange={(e) => { setHex(e.target.value); if (/^#?[0-9a-f]{6}$/i.test(e.target.value.trim())) pick(e.target.value) }}
          onBlur={() => { if (normalizeHex(hex)) { pick(hex); remember() } else setHex(value ?? '') }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        {Dropper && <button type="button" aria-label="Pick a colour from the screen" title="Pick from the screen" className="grid size-10 shrink-0 place-items-center rounded-lg border border-field hover:bg-ground" onClick={() => void new Dropper().open().then((r) => { pick(r.sRGBHex); remember() }, () => undefined)}><Pipette size={16} /></button>}
      </div>
      <Row title="In this design" colors={designColors} value={value} onPick={pick} />
      {kit && <Row title={kit.name} colors={kit.colors} value={value} onPick={pick} />}
      <Row title="Colours" colors={PALETTE} value={value} onPick={pick} />
      <Row title="Recent" colors={recent.slice(0, 8)} value={value} onPick={pick} />
    </div>
  )
}

export function GradientBoard({ value, onChange }: { value: Extract<Paint, { type: 'gradient' }>; onChange: (p: NonNullable<Paint>) => void }) {
  const [stop, setStop] = useState(0)
  const s = value.stops[Math.min(stop, value.stops.length - 1)]
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-8 gap-1.5">
        {GRADIENTS.map(([a, b]) => <button key={a + b} type="button" aria-label={`Gradient ${a} to ${b}`} className="aspect-square rounded-md ring-1 ring-inset ring-ink/10" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} onClick={() => onChange({ ...value, stops: [{ offset: 0, color: a }, { offset: 1, color: b }] })} />)}
      </div>
      <Slider label="Angle" min={-180} max={180} value={value.angle} format={(v) => `${v}°`} onChange={(angle) => onChange({ ...value, angle })} />
      <div className="flex gap-2">
        {value.stops.map((x, i) => <button key={i} type="button" aria-pressed={i === stop} onClick={() => setStop(i)} className={cx('flex flex-1 items-center gap-2 rounded-lg border p-1.5 text-xs', i === stop ? 'border-brand' : 'border-line')}><span className="size-6 rounded ring-1 ring-inset ring-ink/15" style={{ background: x.color }} />{i === 0 ? 'Start' : i === value.stops.length - 1 ? 'End' : 'Middle'}</button>)}
      </div>
      <ColorBoard value={s.color} onChange={(color) => onChange({ ...value, stops: value.stops.map((x) => (x === s ? { ...x, color } : x)) })} />
    </div>
  )
}

export function PaintBoard({ value, onChange, allowNone, designColors }: { value: Paint; onChange: (p: Paint) => void; allowNone?: boolean; designColors?: string[] }) {
  const mode = value?.type === 'gradient' ? 'gradient' : 'color'
  const base = value?.type === 'color' ? value.color : '#7100d6'
  return (
    <div className="space-y-3.5">
      <Segmented label="Fill type" value={mode} onChange={(m) => onChange(m === 'color' ? { type: 'color', color: value?.type === 'gradient' ? value.stops[0].color : base } : { type: 'gradient', angle: 45, stops: [{ offset: 0, color: base }, { offset: 1, color: '#ffd84d' }] })} options={[{ value: 'color', label: 'Solid' }, { value: 'gradient', label: 'Gradient' }]} />
      {value?.type === 'gradient' ? <GradientBoard value={value} onChange={onChange} /> : <ColorBoard value={value?.type === 'color' ? value.color : null} designColors={designColors} onChange={(color) => onChange({ type: 'color', color })} />}
      {allowNone && <button type="button" onClick={() => onChange(null)} className="flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] hover:bg-ground"><Ban size={15} />No fill</button>}
    </div>
  )
}

const chip = (p: Paint) => (!p ? undefined : p.type === 'color' ? p.color : `linear-gradient(${p.angle + 90}deg, ${p.stops.map((s) => s.color).join(', ')})`)

export function PaintButton({ label, value, onChange, solidOnly, allowNone, designColors, bar }: {
  label: string; value: Paint; onChange: (p: Paint) => void; solidOnly?: boolean; allowNone?: boolean; designColors?: string[]; bar?: boolean
}) {
  return (
    <Popover width={296} panelClass="p-3.5" trigger={({ open, toggle }) => (
      <button type="button" aria-label={label} title={label} aria-expanded={open} onClick={toggle} className="grid size-9 place-items-center rounded-lg hover:bg-ground">
        {bar
          ? <span className="flex flex-col items-center"><span className="text-[15px] font-semibold leading-none">A</span><span className="mt-0.5 h-1 w-5 rounded-full ring-1 ring-inset ring-ink/15" style={{ background: chip(value) }} /></span>
          : <span className={cx('size-5.5 rounded-md ring-1 ring-inset ring-ink/20', !value && 'check')} style={{ background: chip(value) }} />}
      </button>
    )}>
      {solidOnly
        ? <><ColorBoard value={value?.type === 'color' ? value.color : null} designColors={designColors} onChange={(color) => onChange({ type: 'color', color })} />{allowNone && <button type="button" onClick={() => onChange(null)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] hover:bg-ground"><Ban size={15} />None</button>}</>
        : <PaintBoard value={value} onChange={onChange} allowNone={allowNone} designColors={designColors} />}
    </Popover>
  )
}
