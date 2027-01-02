import { ChartNoAxesGantt, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CopyPlus, Ellipsis, Expand, EyeOff, LayoutGrid, Lock, Maximize, Minus, NotebookPen, Pencil, Plus, Settings2, Shrink, Trash2 } from 'lucide-react'
import { Strip } from '@/components/Strip'
import { memo, useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { IconButton, Menu, MenuDivider, MenuItem } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { toggleInspector } from '@/editor/toolbar/TopBar'
import { ViewMenu, ZoomMenu } from '@/editor/toolbar/ViewMenu'
import { usePageThumb, useNear } from '@/hooks'
import { useEditor } from '@/stores/editor'
import { askText } from '@/stores/ui'
import type { PageDoc } from '@/types'
import { cx } from '@/utils'
import { backgroundCss } from '@/utils/color'
import { pageLabel, pageTitle, sizeOf } from './layout'
import { useSeen } from './usePlaces'

const DRAG = 'application/x-canvio-page'

const PageTile = memo(function PageTile({ page: p, index, active, count, width, height, tall }: { page: PageDoc; index: number; active: boolean; count: number; width: number; height: number; tall?: boolean }) {
  const [ref, near] = useNear<HTMLLIElement>(), url = usePageThumb(p, width, height, 350, near)
  const [over, setOver] = useState(false)
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [active, ref])
  const rename = async () => { const name = await askText({ title: 'Rename page', label: 'Page name', value: pageTitle(p) || `Page ${index + 1}`, confirmLabel: 'Rename' }); if (name) editor().patchPage(p.id, { name }) }
  const h = tall ? Math.min(190, (136 * height) / width) : 66, w = Math.max(38, Math.min(tall ? 136 : 150, (h * width) / height))
  return (
    <li
      ref={ref} className={cx('group relative shrink-0 rounded-lg', over && 'outline-2 outline-dashed outline-brand')} draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, p.id); e.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const id = e.dataTransfer.getData(DRAG); if (id) { e.preventDefault(); editor().movePage(id, index) } }}
    >
      <button type="button" aria-current={active ? 'page' : undefined} aria-label={`${pageLabel(p, index)}${p.hidden ? ', hidden' : ''}${p.locked ? ', locked' : ''}`} onClick={() => void editor().goToPage(p.id)} className={cx('block overflow-hidden rounded-md bg-white ring-1 ring-ink/15', active && 'outline-2 outline-offset-1 outline-brand')} style={{ width: w, height: Math.min(h, (w * height) / width), background: backgroundCss(p.background) }}>
        {url && <img src={url} alt="" className={cx('size-full', p.hidden && 'opacity-40')} draggable={false} />}
      </button>
      {(p.hidden || p.locked) && <span className="pointer-events-none absolute left-1 top-1 flex gap-0.5 text-soft">{p.hidden && <span title="Hidden" className="grid size-5 place-items-center rounded bg-card/90"><EyeOff size={12} /></span>}{p.locked && <span title="Locked" className="grid size-5 place-items-center rounded bg-card/90"><Lock size={12} /></span>}</span>}
      <div className="mt-1 flex h-5 items-center justify-between" style={{ width: w }}>
        <span className="truncate text-[11px] text-soft" title={pageLabel(p, index)}>{index + 1}{w > 80 && ` ${pageTitle(p)}`}</span>
        <Menu width={196} trigger={({ open, toggle }) => <button type="button" aria-label={`Options for page ${index + 1}`} aria-expanded={open} onClick={toggle} className="grid size-5 shrink-0 place-items-center rounded hover:bg-ground"><Ellipsis size={13} /></button>}>
          <MenuItem icon={Pencil} onSelect={() => void rename()}>Rename</MenuItem>
          <MenuItem icon={CopyPlus} onSelect={() => editor().duplicatePage(p.id)}>Duplicate</MenuItem>
          <MenuItem disabled={index === 0} icon={ChevronUp} onSelect={() => editor().movePage(p.id, index - 1)}>Move earlier</MenuItem>
          <MenuItem disabled={index === count - 1} icon={ChevronDown} onSelect={() => editor().movePage(p.id, index + 1)}>Move later</MenuItem>
          <MenuItem icon={Settings2} onSelect={() => { void editor().goToPage(p.id); useEditor.setState({ inspector: 'page' }) }}>Page settings</MenuItem>
          <MenuDivider />
          <MenuItem icon={Trash2} danger disabled={count === 1} onSelect={() => editor().deletePage(p.id)}>Delete</MenuItem>
        </Menu>
      </div>
    </li>
  )
})

const Tiles = ({ tall }: { tall?: boolean }) => {
  const { pages, base } = useEditor(useShallow((s) => ({ pages: s.pages, base: s.base }))), seen = useSeen()
  return <>
    {pages.map((p, i) => <PageTile key={p.id} page={p} index={i} active={p.id === seen} count={pages.length} width={sizeOf(p, base).width} height={sizeOf(p, base).height} tall={tall} />)}
    <li className="shrink-0"><button type="button" onClick={() => editor().addPage()} aria-label="Add page" className={cx('grid place-items-center rounded-md border border-dashed border-field text-soft hover:bg-ground hover:text-ink', tall ? 'h-12 w-[136px]' : 'h-[66px] w-14')}><Plus size={18} /></button></li>
  </>
}

/** Presentations list their slides beside the canvas when there is room for it. */
function useRail(): boolean {
  const deck = useEditor((s) => s.kind === 'design' && s.categoryId === 'presentation')
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1180px)').matches)
  useEffect(() => { const m = matchMedia('(min-width: 1180px)'), on = () => setWide(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on) }, [])
  return deck && wide
}

export function SlideRail() {
  const rail = useRail(), hidden = useEditor((s) => s.fullscreen)
  if (!rail || hidden) return null
  return <aside aria-label="Slides" className="flex w-[172px] shrink-0 flex-col border-r border-line bg-card"><ol aria-label="Pages" className="thin-scroll flex min-h-0 flex-1 flex-col items-center gap-2.5 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-3">
    <Tiles tall />
  </ol></aside>
}

export function PageStrip() {
  const rail = useRail()
  const seen = useSeen()
  const { pages, overview, notes, fullscreen, timeline, kind } = useEditor(useShallow((s) => ({ pages: s.pages, overview: s.overview, notes: s.inspector === 'notes', fullscreen: s.fullscreen, timeline: s.timeline, kind: s.kind })))
  const zoom = (by: number) => editor().zoomTo(useEditor.getState().view.zoom * by)
  const [open, setOpen] = useState(innerHeight > 620)
  const go = (by: number) => { const p = pages[at + by]; if (p) void editor().goToPage(p.id) }
  const at = pages.findIndex((p) => p.id === seen), board = kind === 'whiteboard'
  return (
    <footer className="shrink-0 border-t border-line bg-card">
      {open && !rail && !board && (
        <Strip as="ol" aria-label="Pages" className="flex items-start gap-3 px-3 pb-1 pt-2.5">
          <Tiles />
        </Strip>
      )}
      <div className="flex h-10 items-center gap-1 px-2 text-[13px]">
        {!board && <>
        {rail ? <span className="px-2 tabular-nums">Page {at + 1} of {pages.length}</span> : <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-8 items-center gap-1.5 rounded-lg px-2 hover:bg-ground">{open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}<span className="tabular-nums">Page {at + 1} of {pages.length}</span></button>}
        {pages.length > 1 && <span className="hidden items-center md:flex"><IconButton icon={ChevronLeft} size={16} tip="top" label="Previous page" className="size-8" disabled={at <= 0} onClick={() => go(-1)} /><IconButton icon={ChevronRight} size={16} tip="top" label="Next page" className="size-8" disabled={at >= pages.length - 1} onClick={() => go(1)} /></span>}
        <IconButton icon={LayoutGrid} size={15} tip="top" label="All pages" className="size-8" active={overview} onClick={() => { editor().finishEdits(); useEditor.setState({ overview: !overview }) }} />
        <button type="button" aria-pressed={notes} onClick={() => toggleInspector('notes')} className={cx('flex h-8 items-center gap-1.5 rounded-lg px-2', notes ? 'bg-brand-tint text-brand-deep' : 'hover:bg-ground')}><NotebookPen size={15} />Notes</button>
        <button type="button" aria-pressed={timeline} onClick={() => { if (timeline) editor().motion.reset(); useEditor.setState({ timeline: !timeline }) }} className={cx('hidden h-8 items-center gap-1.5 rounded-lg px-2 sm:flex', timeline ? 'bg-brand-tint text-brand-deep' : 'hover:bg-ground')}><ChartNoAxesGantt size={15} />Timeline</button>
        </>}
        {board && <span className="hidden px-2 text-soft sm:block">Hold Space and drag to move around the board</span>}
        <div className="ml-auto flex items-center">
          <ViewMenu />
          <IconButton icon={Minus} size={16} tip="top" label="Zoom out" className="size-8" onClick={() => zoom(1 / 1.2)} />
          <ZoomMenu />
          <IconButton icon={Plus} size={16} tip="top" label="Zoom in" className="size-8" onClick={() => zoom(1.2)} />
          <IconButton icon={Maximize} size={16} tip="top" label="Fit to screen" className="size-8" onClick={() => editor().fit()} />
          <IconButton icon={fullscreen ? Shrink : Expand} size={16} tip="none" title={fullscreen ? 'Leave full screen (F)' : 'Full screen (F)'} label={fullscreen ? 'Leave full screen' : 'Full screen'} className="size-8" active={fullscreen} onClick={() => void editor().toggleFullscreen()} />
        </div>
      </div>
    </footer>
  )
}
