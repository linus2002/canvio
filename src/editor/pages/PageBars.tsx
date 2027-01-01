import { ChevronDown, ChevronUp, CopyPlus, Ellipsis, Eye, EyeOff, Lock, LockOpen, Plus, Trash2 } from 'lucide-react'
import { memo, useRef, useState } from 'react'
import { IconButton } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import type { PageDoc } from '@/types'
import { cx } from '@/utils'
import { bounds, nearby } from './layout'
import { PageName } from './PageName'
import { usePlaces } from './usePlaces'

const HEIGHT = 34, NARROW = 430

/** What can be done with a page, right above it. */
const Bar = memo(function Bar({ page: p, index, count, live, aside }: { page: PageDoc; index: number; count: number; live: boolean; aside: boolean }) {
  const ed = editor, n = index + 1, small = { size: 15, tip: 'top' as const, className: 'size-7' }
  return (
    <div role="group" aria-label={`Page ${n}`} data-page-bar={p.id} className={cx('flex h-full items-center transition-opacity', aside && 'opacity-30')}>
      <button type="button" aria-current={live ? 'page' : undefined} onClick={() => void ed().goToPage(p.id)} className={cx('pointer-events-auto h-7 shrink-0 whitespace-nowrap rounded-md px-1 text-[13px] font-medium tabular-nums hover:bg-white', !live && 'text-soft')}>Page {n}</button>
      <PageName page={p} index={index} className="pointer-events-auto flex-1" />
      <div className={cx('flex shrink-0 items-center text-ink', !aside && 'pointer-events-auto')}>
        <IconButton icon={ChevronUp} label="Move page up" disabled={index === 0} onClick={() => ed().movePage(p.id, index - 1)} {...small} />
        <IconButton icon={ChevronDown} label="Move page down" disabled={n === count} onClick={() => ed().movePage(p.id, n)} {...small} />
        <IconButton icon={p.hidden ? EyeOff : Eye} label={p.hidden ? 'Show page' : 'Hide page'} active={!!p.hidden} onClick={() => ed().patchPage(p.id, { hidden: p.hidden ? undefined : true })} {...small} />
        <IconButton icon={p.locked ? Lock : LockOpen} label={p.locked ? 'Unlock page' : 'Lock page'} active={!!p.locked} onClick={() => ed().patchPage(p.id, { locked: p.locked ? undefined : true })} {...small} />
        <IconButton icon={CopyPlus} label="Duplicate page" onClick={() => ed().duplicatePage(p.id)} {...small} />
        <IconButton icon={Trash2} label="Delete page" disabled={count === 1} onClick={() => ed().deletePage(p.id)} {...small} />
        <IconButton icon={Plus} label="Add page" onClick={() => ed().addPage(p.id)} {...small} />
        <IconButton icon={Ellipsis} label="More page options" aria-haspopup="menu" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); useEditor.setState({ menuAt: { x: r.left, y: r.bottom + 4, page: p.id } }) }} {...small} />
      </div>
    </div>
  )
})

/** Toolbars of the pages in view, and the bars that show how far the document is scrolled. */
export function PageBars() {
  const board = useEditor((s) => s.kind === 'whiteboard'), quiet = useEditor((s) => s.playing || s.overview)
  return board || quiet ? null : <Layer />
}

function Layer() {
  const at = usePlaces(), pages = useEditor((s) => s.pages), sel = useEditor((s) => s.selection), view = useEditor((s) => s.view)
  if (!at.room.w) return null
  // The turning handle of something at the lower edge of a page hangs where the next toolbar is. It comes first.
  const handle = sel && { x: view.x + (sel.left + sel.width / 2) * at.zoom, y: view.y + (sel.top + sel.height) * at.zoom + 30 }
  return (
    <>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="page-bars">
        {nearby(at.slots, at.y, at.room, 80).sort((a, b) => a.index - b.index).map((s) => {
          const w = Math.min(Math.max(s.width, NARROW), at.room.w - at.room.inset - 12), left = at.x - w / 2, top = at.y + s.top - HEIGHT - 6
          const aside = !!handle && handle.y > top - 10 && handle.y < top + HEIGHT + 10 && handle.x > left + w - 240 && handle.x < left + w
          return pages[s.index] && <div key={s.id} className="absolute left-0 top-0" style={{ width: w, height: HEIGHT, transform: `translate(${Math.round(Math.max(at.room.inset + 6, Math.min(left, at.room.w - w - 6)))}px, ${Math.round(top)}px)` }}><Bar page={pages[s.index]} index={s.index} count={pages.length} live={s.id === at.pageId} aside={aside} /></div>
        })}
      </div>
      <ScrollBar axis="y" at={at} />
      <ScrollBar axis="x" at={at} />
    </>
  )
}

function ScrollBar({ axis, at }: { axis: 'x' | 'y'; at: ReturnType<typeof usePlaces> }) {
  const track = useRef<HTMLDivElement>(null), grab = useRef<number | null>(null), [held, setHeld] = useState(false)
  const b = bounds(at.slots, at.room), down = axis === 'y', now = down ? at.y : at.x
  const min = Math.min(now, down ? b.minY : b.minX), max = Math.max(now, down ? b.maxY : b.maxX), range = max - min
  if (range < 2) return null
  const room = down ? at.room.h : at.room.w, size = Math.max(28 / room, room / (room + range)), start = ((max - now) / range) * (1 - size)
  const move = (by: number) => { const d = (-by * range) / (1 - size); editor().pan(down ? 0 : d, down ? d : 0) }
  const share = (e: React.PointerEvent) => { const r = track.current!.getBoundingClientRect(); return down ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width }
  return (
    <div
      ref={track} role="scrollbar" aria-label={down ? 'Scroll through the pages' : 'Scroll sideways'} aria-orientation={down ? 'vertical' : 'horizontal'} aria-controls="workspace" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(((max - now) / range) * 100)}
      className={cx('absolute touch-none', down ? 'bottom-3 right-0 top-0 w-3' : 'bottom-0 left-0 right-3 h-3')}
      onPointerDown={(e) => {
        if (e.button) return
        const p = share(e)
        e.currentTarget.setPointerCapture(e.pointerId)
        setHeld(true)
        // Beside the handle, the handle comes to the pointer.
        if (p < start || p > start + size) { move(p - size / 2 - start); grab.current = size / 2 } else grab.current = p - start
      }}
      onPointerMove={(e) => { if (grab.current !== null) move(share(e) - grab.current - start) }}
      onPointerUp={() => { grab.current = null; setHeld(false) }} onPointerCancel={() => { grab.current = null; setHeld(false) }}
    >
      <span className={cx('absolute rounded-full transition-colors', held ? 'bg-ink/50' : 'bg-ink/25 hover:bg-ink/40', down ? 'inset-x-[3px]' : 'inset-y-[3px]')} style={down ? { top: `${start * 100}%`, height: `${size * 100}%` } : { left: `${start * 100}%`, width: `${size * 100}%` }} />
    </div>
  )
}
