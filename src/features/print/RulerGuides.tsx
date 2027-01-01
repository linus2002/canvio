import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import type { PrintLine } from '@/types/print'
import { cx } from '@/utils'
import { cleanPrint } from '../../../shared/print.mjs'
import { lengthText, shown, STEPS, toMm, toPx, typed } from './units'

const RULER = 22
type Axis = PrintLine['axis']
/** A guide on its way. `index` is null for a new one; `at` is null where letting go takes it away. */
interface Drag { axis: Axis; index: number | null; at: number | null; px: number }

/**
 * Guides come out of the rulers: drag down from the top one or right from the left one. Each guide has a handle in
 * the ruler to move it, and dragging it back into the ruler removes it. The handles also take the arrow keys.
 */
export function RulerGuides() {
  const { print, width, height, view, show } = useEditor(useShallow((s) => ({ print: s.base.print!, width: s.base.width, height: s.base.height, view: s.view, show: s.printGuides })))
  const box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<Drag | null>(null)
  const size = { x: toMm(width, print), y: toMm(height, print) }
  const save = (guides: PrintLine[], step = true) => { const now = useEditor.getState().base.print; if (now) editor().setPrint(cleanPrint({ ...now, guides }), { step }) }

  /** Where the pointer is on the page, rounded to a tidy number in the shown unit. Shift gives whole steps. */
  const read = (e: PointerEvent, axis: Axis): Pick<Drag, 'at' | 'px'> => {
    const r = box.current!.getBoundingClientRect(), p = axis === 'x' ? e.clientX - r.left : e.clientY - r.top, step = STEPS[print.unit] * (e.shiftKey ? 5 : print.unit === 'px' ? 1 : 0.5)
    const at = typed(Math.round(shown(toMm((p - view[axis]) / view.zoom, print), print) / step) * step, print)
    return p < RULER || at < 0 || at > size[axis] + 0.01 ? { at: null, px: p } : { at, px: view[axis] + toPx(at, print) * view.zoom }
  }
  const start = (axis: Axis, index: number | null) => (e: PointerEvent<HTMLElement>) => {
    if (e.button) return
    e.preventDefault(); e.stopPropagation(); e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (!show) editor().setView({ printGuides: true })
    setDrag({ axis, index, ...read(e, axis) })
  }
  const move = (e: PointerEvent) => { if (drag) setDrag({ ...drag, ...read(e, drag.axis) }) }
  const end = (e: PointerEvent) => {
    if (!drag) return
    const { axis, index } = drag, { at } = read(e, axis), list = print.guides
    setDrag(null)
    if (index === null) { if (at !== null) save([...list, { axis, at }]) }
    else if (at === null) save(list.filter((_, i) => i !== index))
    else if (Math.abs(at - list[index].at) > 1e-6) save(list.map((g, i) => (i === index ? { axis, at } : g)))
  }
  const key = (g: PrintLine, i: number) => (e: KeyboardEvent) => {
    const by = { ArrowLeft: g.axis === 'x' ? -1 : 0, ArrowRight: g.axis === 'x' ? 1 : 0, ArrowUp: g.axis === 'y' ? -1 : 0, ArrowDown: g.axis === 'y' ? 1 : 0 }[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); save(print.guides.filter((_, n) => n !== i)) }
    else if (by) { e.preventDefault(); e.stopPropagation(); save(print.guides.map((x, n) => (n === i ? { ...x, at: Math.min(size[x.axis], Math.max(0, x.at + typed(by * STEPS[print.unit] * (e.shiftKey ? 5 : 1), print))) } : x)), !e.repeat) }
  }
  const hands = { onPointerMove: move, onPointerUp: end, onPointerCancel: () => setDrag(null) }
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 overflow-hidden">
      <div data-ruler-guide="y" title="Drag down to place a guide" className="pointer-events-auto absolute right-0 top-0 cursor-row-resize touch-none" style={{ left: RULER, height: RULER }} onPointerDown={start('y', null)} {...hands} />
      <div data-ruler-guide="x" title="Drag right to place a guide" className="pointer-events-auto absolute bottom-0 left-0 cursor-col-resize touch-none" style={{ top: RULER, width: RULER }} onPointerDown={start('x', null)} {...hands} />
      {show && print.guides.map((g, i) => {
        const at = view[g.axis] + toPx(g.at, print) * view.zoom
        if (at < RULER || (drag?.index === i && drag.at === null)) return null
        return (
          <button key={i} type="button" aria-label={`Guide ${lengthText(g.at, print)} from ${g.axis === 'x' ? 'left' : 'top'}`} title={`${lengthText(g.at, print)}. Drag to move, or back into the ruler to remove.`} onPointerDown={start(g.axis, i)} {...hands} onKeyDown={key(g, i)}
            className={cx('pointer-events-auto absolute grid touch-none place-items-center rounded-sm', g.axis === 'x' ? 'top-0 w-4 -translate-x-1/2 cursor-col-resize' : 'left-0 h-4 -translate-y-1/2 cursor-row-resize')} style={g.axis === 'x' ? { left: at, height: RULER } : { top: at, width: RULER }}>
            <span className={cx('block bg-[#0b87a3]', g.axis === 'x' ? 'h-2.5 w-2 self-end rounded-t-sm' : 'h-2 w-2.5 justify-self-end rounded-l-sm')} />
          </button>
        )
      })}
      {drag && (
        <div className={cx('absolute', drag.axis === 'x' ? 'inset-y-0 w-px' : 'inset-x-0 h-px', drag.at === null ? 'bg-danger/60' : 'bg-[#0b87a3]')} style={drag.axis === 'x' ? { left: drag.px } : { top: drag.px }}>
          <span className={cx('absolute whitespace-nowrap rounded-md bg-shade px-2 py-1 text-xs font-medium text-white', drag.axis === 'x' ? 'left-2 top-8' : 'left-8 top-2')}>{drag.at === null ? (drag.index === null ? 'No guide here' : 'Remove') : lengthText(drag.at, print)}</span>
        </div>
      )}
    </div>
  )
}
