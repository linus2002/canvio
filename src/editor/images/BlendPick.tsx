import { editor } from '@/editor/canvas/EditorController'
import type { SelectionInfo } from '@/stores/editor'

export const BLENDS: [GlobalCompositeOperation, string][] = [
  ['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['darken', 'Darken'], ['lighten', 'Lighten'],
  ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Brightness'],
]

/** How an element mixes with what is under it. */
export const BlendPick = ({ s }: { s: SelectionInfo }) => (
  <label className="mt-3 flex items-center justify-between gap-3 text-[13px]">Blend
    <select className="field h-8 w-36 py-0 text-[13px]" value={s.blend} onChange={(e) => editor().setBlend(e.target.value as GlobalCompositeOperation)}>{BLENDS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
  </label>
)
