import { CornerDownRight, Hand, MousePointer2, Pen, Spline } from 'lucide-react'
import { UploadButton } from '@/features/uploads/DropZone'
import { editor } from '@/editor/canvas/EditorController'
import { BOARD_BLOCKS, CARDS, NOTE_COLORS } from '@/editor/board/cards'
import { dragProps, insert } from '@/editor/elements/insert'
import { shapePath } from '@/editor/elements/shapes'
import { Button } from '@/components/ui'
import { placeAssets } from '@/editor/canvas/placeAssets'
import { useEditor, type Tool } from '@/stores/editor'
import { cx } from '@/utils'
import { Group } from './parts'

const TOOLS: { id: Tool; label: string; icon: typeof Pen }[] = [{ id: 'select', label: 'Select', icon: MousePointer2 }, { id: 'connector', label: 'Connector', icon: Spline }, { id: 'pen', label: 'Pen', icon: Pen }, { id: 'hand', label: 'Pan', icon: Hand }]

export default function BoardPanel() {
  const tool = useEditor((s) => s.tool), card = useEditor((s) => !!s.selection?.card)
  return (
    <>
      <div role="radiogroup" aria-label="Board tool" className="mb-6 grid grid-cols-4 gap-1">
        {TOOLS.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="radio" aria-checked={tool === id} onClick={() => editor().setTool(id)} className={cx('flex flex-col items-center gap-1 rounded-lg py-2.5 text-xs', tool === id ? 'bg-brand-tint font-medium text-brand-deep' : 'hover:bg-ground')}><Icon size={19} />{label}</button>)}
      </div>
      <Group title="Sticky notes"><div className="grid grid-cols-6 gap-2">{NOTE_COLORS.map((c, i) => <button key={c} type="button" aria-label={`Add sticky note, colour ${i + 1}`} title="Sticky note (N)" onClick={() => void insert({ type: 'card', kind: 'note', fill: c })} {...dragProps({ type: 'card', kind: 'note', fill: c })} className="aspect-square rounded-[3px] shadow-sm ring-1 ring-ink/5 transition-transform hover:-translate-y-0.5" style={{ background: c }} />)}</div></Group>
      <Group title="Mind map and flowchart">
        <div className="grid grid-cols-3 gap-1.5">{CARDS.filter((c) => c.id !== 'note').map((c) => <button key={c.id} type="button" aria-label={`Add ${c.name.toLowerCase()}`} onClick={() => void insert({ type: 'card', kind: c.id })} {...dragProps({ type: 'card', kind: c.id })} className="rounded-lg px-1 py-2 text-center text-xs hover:bg-ground"><svg viewBox="-3 -3 106 106" preserveAspectRatio="none" className="mx-auto mb-1.5 h-9 w-16"><path d={shapePath(c.look.shape!)} fill={c.look.fill} stroke={c.look.stroke ?? c.look.fill} strokeWidth="1.500" vectorEffect="non-scaling-stroke" /></svg>{c.name}</button>)}</div>
        <div className="mt-3 rounded-lg bg-ground p-3 text-xs text-soft">
          <p>Select a shape, then press Tab to add a branch or Enter to add one beside it.</p>
          <Button size="sm" icon={CornerDownRight} className="mt-2" disabled={!card} onClick={() => void editor().branch('child')}>Add branch</Button>
        </div>
      </Group>
      <Group title="Ready-made boards"><div className="space-y-1.5">{BOARD_BLOCKS.map((b) => <button key={b.id} type="button" onClick={() => void insert({ type: 'board', id: b.id })} {...dragProps({ type: 'board', id: b.id })} className="flex w-full items-baseline justify-between gap-3 rounded-lg border border-line px-3 py-2.5 text-left hover:bg-ground"><span className="sr-only">Add </span><span className="text-[13px] font-medium">{b.name}</span><span className="truncate text-xs text-soft">{b.hint}</span></button>)}</div></Group>
      <Group title="Pictures"><UploadButton variant="outline" className="w-full" label="Add pictures" accept=".png,.jpg,.jpeg,.svg,.gif,.webp" onDone={(a) => void placeAssets(a)} /></Group>
    </>
  )
}
