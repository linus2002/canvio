import { Brush, Eraser, Hand, Highlighter, MousePointer2, MoveUpRight, Pen, Shapes, Slash } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { ColorBoard } from '@/components/ui/ColorPicker'
import { Segmented, Slider } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { SHAPES, shapePath } from '@/editor/elements/shapes'
import { useEditor, type Tool } from '@/stores/editor'
import { cx } from '@/utils'
import { Group } from './parts'

const TOOLS: { id: Tool; label: string; icon: typeof Pen }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 }, { id: 'pen', label: 'Pen', icon: Pen }, { id: 'brush', label: 'Brush', icon: Brush }, { id: 'marker', label: 'Highlighter', icon: Highlighter },
  { id: 'line', label: 'Line', icon: Slash }, { id: 'arrow', label: 'Arrow', icon: MoveUpRight }, { id: 'shape', label: 'Shape', icon: Shapes }, { id: 'eraser', label: 'Eraser', icon: Eraser }, { id: 'hand', label: 'Pan', icon: Hand },
]

const DRAWN = ['square', 'rounded', 'circle', 'triangle', 'diamond', 'hexagon', 'star', 'heart', 'pill', 'block-arrow', 'speech', 'cloud']

export default function DrawPanel() {
  const { tool, brush } = useEditor(useShallow((s) => ({ tool: s.tool, brush: s.brush })))
  return (
    <>
      <div role="radiogroup" aria-label="Drawing tool" className="mb-6 grid grid-cols-3 gap-1.5">
        {TOOLS.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="radio" aria-checked={tool === id} onClick={() => editor().setTool(id)} className={cx('flex flex-col items-center gap-1 rounded-lg py-2.5 text-xs', tool === id ? 'bg-brand-tint font-medium text-brand-deep' : 'hover:bg-ground')}><Icon size={19} />{label}</button>)}
      </div>
      {tool === 'eraser' ? <p className="text-[13px] text-soft">Drag over strokes to erase them. Other elements are left alone.</p> : <>
        {tool === 'shape' && <Group title="Shape">
          <div className="mb-3 grid grid-cols-6 gap-1">{DRAWN.map((id) => <button key={id} type="button" aria-pressed={brush.shape === id} aria-label={SHAPES.find((s) => s.id === id)?.name} title={SHAPES.find((s) => s.id === id)?.name} onClick={() => editor().setBrush({ shape: id })} className={cx('grid aspect-square place-items-center rounded-lg', brush.shape === id ? 'bg-brand-tint' : 'hover:bg-ground')}><svg viewBox="-6 -6 112 112" className="size-6"><path d={shapePath(id)} fill={brush.filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="7" strokeLinejoin="round" /></svg></button>)}</div>
          <Segmented label="Shape style" value={brush.filled ? 'filled' : 'outline'} onChange={(v) => editor().setBrush({ filled: v === 'filled' })} options={[{ value: 'filled', label: 'Filled' }, { value: 'outline', label: 'Outline' }]} />
          <p className="mt-2 text-xs text-soft">Drag on the page to draw it. Hold Shift for equal sides.</p>
        </Group>}
        <Group title={tool === 'shape' && brush.filled ? 'Fill' : 'Stroke'}>
          <div className="space-y-3">
            {!(tool === 'shape' && brush.filled) && <Slider label="Thickness" min={1} max={40} value={brush.size} onChange={(size) => editor().setBrush({ size })} />}
            <Slider label="Opacity" min={0.1} max={1} step={0.05} value={brush.opacity} format={(v) => `${Math.round(v * 100)}%`} onChange={(opacity) => editor().setBrush({ opacity })} />
          </div>
        </Group>
        <Group title="Colour"><ColorBoard value={brush.color} onChange={(color) => editor().setBrush({ color })} /></Group>
      </>}
    </>
  )
}
