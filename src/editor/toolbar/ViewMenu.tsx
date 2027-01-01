import { Settings2 } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { IconButton, MenuDivider, MenuItem, NumberField, Popover, Slider, Toggle } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { PrintLines } from '@/features/print/PrintPanel'
import { DECIMALS, STEPS, pageToUnit, unitToPage } from '@/features/print/units'
import { useEditor } from '@/stores/editor'

/** What helps with placing things. None of it is part of the design or its downloads. */
export function ViewMenu() {
  const v = useEditor(useShallow((s) => ({ rulers: s.rulers, grid: s.grid, gridSize: s.gridSize, snap: s.snap, margins: s.margins, marginSize: s.marginSize, safeArea: s.safeArea })))
  const board = useEditor((s) => s.kind === 'whiteboard'), print = useEditor((s) => s.base.print)
  const set = (patch: Partial<typeof v>) => editor().setView(patch)
  return (
    <Popover align="end" width={280} panelClass="p-4" trigger={({ open, toggle }) => <IconButton icon={Settings2} size={16} tip={open ? 'none' : 'top'} label="View options" className="size-8" aria-expanded={open} onClick={toggle} />}>
      <div className="space-y-4">
        <Toggle label="Snap to guides" hint="Hold Ctrl while dragging to place freely" checked={v.snap} onChange={(snap) => set({ snap })} />
        <Toggle label="Rulers" checked={v.rulers} onChange={(rulers) => set({ rulers })} />
        <Toggle label="Grid" hint="Elements snap to it" checked={v.grid} onChange={(grid) => set({ grid })} />
        {v.grid && (print ? <NumberField label="Grid spacing" value={pageToUnit(v.gridSize, print)} digits={DECIMALS[print.unit]} step={STEPS[print.unit]} min={pageToUnit(4, print)} max={pageToUnit(1000, print)} suffix={print.unit} onCommit={(n) => set({ gridSize: unitToPage(n, print) })} /> : <NumberField label="Grid spacing" value={v.gridSize} min={4} max={1000} suffix="px" onCommit={(gridSize) => set({ gridSize })} />)}
        {print && <div className="border-t border-line pt-3"><p className="mb-2.5 text-sm font-medium">Print lines</p><PrintLines /></div>}
        {!board && !print && <><Toggle label="Margins" checked={v.margins} onChange={(margins) => set({ margins })} />
        {v.margins && <Slider label="Margin size" min={1} max={20} step={0.5} value={v.marginSize} format={(n) => `${n}%`} onChange={(marginSize) => set({ marginSize })} />}
        <Toggle label="Safe area" hint="Keep text inside it, clear of app buttons and paper cuts" checked={v.safeArea} onChange={(safeArea) => set({ safeArea })} /></>}
      </div>
    </Popover>
  )
}

export function ZoomMenu() {
  const zoom = useEditor((s) => s.view.zoom)
  const picked = useEditor((s) => !!s.selection), board = useEditor((s) => s.kind === 'whiteboard')
  return (
    <Popover align="end" width={208} panelClass="p-1.5" trigger={({ open, toggle }) => <button type="button" aria-label={`Zoom level ${Math.round(zoom * 100)}%`} aria-expanded={open} onClick={toggle} className="h-8 w-14 rounded-lg tabular-nums hover:bg-ground">{Math.round(zoom * 100)}%</button>}>
      <div className="px-2.5 pb-2 pt-1.5"><NumberField label="Zoom" value={Math.round(zoom * 100)} min={5} max={800} suffix="%" onCommit={(v) => editor().zoomTo(v / 100)} /></div>
      <div role="menu">
        {[0.25, 0.5, 1, 1.5, 2, 4].map((z) => <MenuItem key={z} onSelect={() => editor().zoomTo(z)}>{`${z * 100}%`}</MenuItem>)}
        <MenuDivider />
        <MenuItem hint="Ctrl 0" onSelect={() => editor().fit()}>Fit to screen</MenuItem>
        {!board && <MenuItem onSelect={() => editor().fit(true)}>Fit width</MenuItem>}
        <MenuItem hint="Shift 2" disabled={!picked} onSelect={() => editor().zoomToSelection()}>Zoom to selection</MenuItem>
      </div>
    </Popover>
  )
}
