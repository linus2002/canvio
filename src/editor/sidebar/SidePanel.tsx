import { Strip } from '@/components/Strip'
import { Guard } from '@/components/ui/Guard'
import { Blocks, ChartPie, ChevronLeft, ChevronRight, FolderOpen, LayoutGrid, StickyNote, LayoutTemplate, MousePointerClick, Palette, PenLine, Shapes, Type, Upload, X } from 'lucide-react'
import { Suspense, lazy, useRef } from 'react'
import { IconButton, Spinner, type IconType } from '@/components/ui'
import { editorOrNull } from '@/editor/canvas/EditorController'
import { useMemory } from '@/features/discover/memory'
import { useEditor, type PanelId } from '@/stores/editor'
import { clamp, cx } from '@/utils'

const PANELS: { id: PanelId; label: string; icon: IconType; view: React.LazyExoticComponent<() => React.ReactNode> }[] = [
  { id: 'board', label: 'Board', icon: StickyNote, view: lazy(() => import('./BoardPanel')) },
  { id: 'collage', label: 'Collage', icon: LayoutGrid, view: lazy(() => import('./CollagePanel')) },
  { id: 'infographic', label: 'Blocks', icon: ChartPie, view: lazy(() => import('./InfographicPanel')) },
  { id: 'interact', label: 'Interact', icon: MousePointerClick, view: lazy(() => import('./InteractPanel')) },
  { id: 'design', label: 'Design', icon: LayoutTemplate, view: lazy(() => import('./DesignPanel')) },
  { id: 'elements', label: 'Elements', icon: Shapes, view: lazy(() => import('./ElementsPanel')) },
  { id: 'text', label: 'Text', icon: Type, view: lazy(() => import('./TextPanel')) },
  { id: 'brand', label: 'Brand', icon: Palette, view: lazy(() => import('./BrandPanel')) },
  { id: 'uploads', label: 'Uploads', icon: Upload, view: lazy(() => import('./UploadsPanel')) },
  { id: 'draw', label: 'Draw', icon: PenLine, view: lazy(() => import('./DrawPanel')) },
  { id: 'projects', label: 'Projects', icon: FolderOpen, view: lazy(() => import('./ProjectsPanel')) },
  { id: 'apps', label: 'Apps', icon: Blocks, view: lazy(() => import('./AppsPanel')) },
]

/** Each studio opens with its own tools first, on top of the shared ones. */
const OWN: Partial<Record<PanelId, (kind: string, category: string, plays: boolean) => boolean>> = {
  interact: (_, __, plays) => plays,
  board: (kind) => kind === 'whiteboard',
  collage: (_, category) => category === 'collage',
  infographic: (kind, category) => category === 'infographic' || category === 'presentation' || kind === 'whiteboard',
}

const NARROW = 280, WIDE = 560, USUAL = 340
/** Drag the edge of the panel, or focus it and use the arrow keys. */
function Edge() {
  const width = useMemory((s) => s.width), from = useRef<{ x: number; w: number } | null>(null)
  const set = (w: number) => useMemory.setState({ width: Math.round(clamp(w, NARROW, WIDE)) })
  return (
    <div
      role="separator" aria-label="Panel width" aria-orientation="vertical" aria-valuemin={NARROW} aria-valuemax={WIDE} aria-valuenow={width} tabIndex={0} title="Drag to change the width"
      className="absolute inset-y-0 -right-1 z-20 hidden w-2 cursor-col-resize touch-none hover:bg-brand/25 focus-visible:bg-brand/40 md:block"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, w: width } }}
      onPointerMove={(e) => { if (from.current) set(from.current.w + e.clientX - from.current.x) }}
      onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }} onDoubleClick={() => set(USUAL)}
      onKeyDown={(e) => { const step = e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0; if (step) { e.preventDefault(); e.stopPropagation(); set(width + step) } }}
    />
  )
}

export function SidePanel() {
  const width = useMemory((s) => s.width), last = useRef<PanelId>('elements')
  const panel = useEditor((s) => s.panel), covered = useEditor((s) => s.inspector !== null), kind = useEditor((s) => s.kind), category = useEditor((s) => s.categoryId), plays = useEditor((s) => !!s.base.play)
  const shown = PANELS.filter((p) => OWN[p.id]?.(kind, category, plays) ?? true)
  if (category === 'presentation' || kind === 'whiteboard') shown.sort((a, b) => Number(a.id === 'infographic') - Number(b.id === 'infographic'))
  const current = PANELS.find((p) => p.id === panel && (p.id !== 'interact' || plays))
  if (panel) last.current = panel
  const pick = (id: PanelId) => {
    if (panel === 'draw' && id !== 'draw') editorOrNull()?.setTool('select')
    useEditor.setState({ panel: panel === id ? null : id })
  }
  return (
    <div className="relative z-10 flex shrink-0 flex-col-reverse bg-card md:flex-row md:border-r md:border-line">
      <Strip as="nav" aria-label="Tools" className="flex shrink-0 border-t border-line p-1 md:w-[68px] md:flex-col md:gap-0.5 md:overflow-y-auto md:border-r md:border-t-0 md:p-1">
        {shown.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={panel === id} onClick={() => pick(id)} className={cx('flex min-w-[58px] flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] md:flex-none', panel === id ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground hover:text-ink')}><Icon size={17} />{label}</button>
        ))}
      </Strip>
      {current && (
        <section aria-label={current.label} className={cx('absolute inset-x-0 bottom-full z-10 flex max-h-[52dvh] flex-col border-t border-line bg-card shadow-pop md:relative md:inset-auto md:max-h-none md:w-[min(var(--panel),42vw)] md:border-t-0 md:shadow-none', covered && 'max-md:hidden')} style={{ '--panel': `${width}px` } as React.CSSProperties}>
          <Edge />
          <header className="flex items-center justify-between px-4 pb-1 pt-3"><h2 className="font-semibold">{current.label}</h2><IconButton icon={X} size={16} tip="none" label="Close panel" className="size-8" onClick={() => pick(current.id)} /></header>
          <div data-scroll className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2"><Guard key={current.id} what="This panel"><Suspense fallback={<Spinner />}><current.view /></Suspense></Guard></div>
        </section>
      )}
      <button type="button" aria-label={current ? 'Collapse the panel' : 'Expand the panel'} aria-expanded={!!current} title={current ? 'Collapse' : 'Expand'} onClick={() => pick(last.current)} className="absolute left-full top-1/2 z-20 hidden h-14 w-4 -translate-y-1/2 place-items-center rounded-r-lg border border-l-0 border-line bg-card text-soft hover:text-ink md:grid">{current ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}</button>
    </div>
  )
}
