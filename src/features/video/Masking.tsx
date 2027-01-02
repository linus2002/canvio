import { Slider, Toggle } from '@/components/ui'
import type { VideoMask } from '@/types'
import { Choice, Section, deg, pct } from './fields'
import { MASKS, MASK_START } from './mask'

/** Shows only a part of a picture or a film. */
export function Masking({ mask: m, onChange }: { mask?: VideoMask; onChange: (m: VideoMask | undefined) => void }) {
  const set = (p: Partial<VideoMask>) => onChange({ ...m!, ...p })
  return (
    <Section title="Mask" mark={!!m}>
      <Choice label="Shape" value={m?.shape ?? 'none'} options={[{ value: 'none', label: 'No mask' }, ...MASKS]} onChange={(shape) => onChange(shape === 'none' ? undefined : { ...(m ?? MASK_START), shape })} />
      {m && <>
        <Slider label="Mask size" min={0.05} max={2.5} step={0.01} value={m.size} format={pct} onChange={(size) => set({ size })} />
        <Slider label="Mask height" min={0.1} max={4} step={0.01} value={m.tall} format={pct} resetTo={1} onChange={(tall) => set({ tall })} />
        <Slider label="Mask across" min={0} max={1} step={0.01} value={m.x} format={pct} resetTo={0.5} onChange={(x) => set({ x })} />
        <Slider label="Mask down" min={0} max={1} step={0.01} value={m.y} format={pct} resetTo={0.5} onChange={(y) => set({ y })} />
        <Slider label="Mask rotation" min={-180} max={180} value={m.angle ?? 0} format={deg} resetTo={0} onChange={(angle) => set({ angle: angle || undefined })} />
        <Slider label="Soft edge" min={0} max={1} step={0.01} value={m.soft ?? 0} format={pct} resetTo={0} onChange={(soft) => set({ soft: soft || undefined })} />
        <Toggle label="Show what is around it" checked={!!m.inside} onChange={(inside) => set({ inside: inside || undefined })} />
      </>}
    </Section>
  )
}
