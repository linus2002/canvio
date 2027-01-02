import { ChevronDown, ClipboardPaste, Copy, CopyPlus, Diamond, Pause, Play, Repeat, SkipBack, Trash2 } from 'lucide-react'
import { useEffect, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Strip } from '@/components/Strip'
import { IconButton, NumberField } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import type { MotionRow } from '@/editor/canvas/motion'
import { EFFECTS, LOOPS } from '@/features/animation/engine'
import { useEditor } from '@/stores/editor'
import type { ElementAnimation } from '@/types'
import { clamp, cx } from '@/utils'

const NAMES = 156
const EDGE = 12
const step = (v: number) => Math.round(v * 20) / 20
const effectName = (v: string) => EFFECTS.find((e) => e.value === v)?.label ?? v

/** Follows the pointer from press to release and reports the distance in seconds. */
function follow(e: PointerEvent<HTMLElement>, perSecond: number, move: (seconds: number) => void) {
  if (e.button) return
  e.stopPropagation()
  const el = e.currentTarget, from = e.clientX
  el.setPointerCapture(e.pointerId)
  const go = (m: globalThis.PointerEvent) => move((m.clientX - from) / perSecond)
  const end = () => { el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end) }
  el.addEventListener('pointermove', go)
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}

/** An entrance or an exit. Drag it to move it in time, or its right edge to make it longer. */
function Bar({ value, label, perSecond, length, tone, onPick, onChange }: { value: ElementAnimation; label: string; perSecond: number; length: number; tone: string; onPick: () => void; onChange: (v: ElementAnimation) => void }) {
  const put = (delay: number, duration: number) => {
    const d = clamp(step(duration), 0.1, length)
    onChange({ ...value, duration: d, delay: clamp(step(delay), 0, Math.max(0, length - d)) })
  }
  const keys = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0
    if (!by) return
    e.preventDefault()
    e.stopPropagation()
    if (e.shiftKey) put(value.delay, value.duration + by)
    else put(value.delay + by, value.duration)
  }
  return (
    <div className={cx('absolute top-1 flex h-6 rounded-md text-[11px]', tone)} style={{ left: value.delay * perSecond, width: Math.max(12, value.duration * perSecond) }}>
      <button
        type="button" title={`${label}: ${effectName(value.effect)}, ${value.delay.toFixed(2)} s for ${value.duration.toFixed(2)} s`} aria-label={`${label}: ${effectName(value.effect)}. Arrow keys move it, Shift and arrow keys change its length.`}
        className="min-w-0 flex-1 cursor-grab touch-none truncate rounded-md px-1.5 text-left active:cursor-grabbing" onKeyDown={keys}
        onPointerDown={(e) => { onPick(); follow(e, perSecond, (s) => put(value.delay + s, value.duration)) }}
      >{effectName(value.effect)}</button>
      <span aria-hidden data-edge className="absolute -right-1 top-0 h-full w-2.5 cursor-ew-resize touch-none" onPointerDown={(e) => { onPick(); follow(e, perSecond, (s) => put(value.delay, value.duration + s)) }} />
    </div>
  )
}

function Row({ row, perSecond, length, time, selected, changed }: { row: MotionRow; perSecond: number; length: number; time: number | null; selected: boolean; changed: () => void }) {
  const m = () => editor().motion
  const pick = () => { if (!selected) editor().select([row.id]) }
  const set = (patch: Parameters<ReturnType<typeof m>['set']>[1]) => { m().set([row.id], patch); changed() }
  const loop = row.loop
  return (
    <div role="row" aria-selected={selected} className={cx('flex h-8 border-b border-line/60', selected && 'bg-brand-tint/60')}>
      <div role="rowheader" className={cx('sticky left-0 z-10 flex shrink-0 items-center border-r border-line pr-1', selected ? 'bg-brand-tint' : 'bg-card')} style={{ width: NAMES }}>
        <button type="button" onClick={() => editor().select([row.id])} className="h-full min-w-0 flex-1 truncate px-3 text-left text-[13px]" title={row.name}>{row.name}</button>
        <button type="button" aria-label={`Add keyframe to ${row.name}`} title="Add keyframe at the playhead" className="grid size-7 shrink-0 place-items-center rounded text-soft hover:bg-ground hover:text-brand" onClick={() => { pick(); m().addKey([row.id]); changed() }}><Diamond size={13} /></button>
      </div>
      <div role="cell" className="relative" style={{ width: length * perSecond, marginLeft: EDGE, marginRight: EDGE }} onPointerDown={(e) => { if (e.target === e.currentTarget) pick() }}>
        {loop && <div title={`Repeats: ${LOOPS.find((l) => l.value === loop.effect)?.label}`} className="pointer-events-none absolute bottom-0.5 h-1 rounded-full bg-orchid/50" style={{ left: loop.delay * perSecond, right: 0 }} />}
        {row.keys.length > 1 && <div aria-hidden className="pointer-events-none absolute top-1/2 h-px bg-ink/40" style={{ left: row.keys[0].at * perSecond, width: (row.keys[row.keys.length - 1].at - row.keys[0].at) * perSecond }} />}
        {row.animation && <Bar value={row.animation} label="Enters" perSecond={perSecond} length={length} tone="bg-[#e3ccff] text-brand-deep" onPick={pick} onChange={(animation) => set({ animation })} />}
        {row.exit && <Bar value={row.exit} label="Leaves" perSecond={perSecond} length={length} tone="bg-[#ffd0ef] text-[#7a0f5e]" onPick={pick} onChange={(exit) => set({ exit })} />}
        {row.keys.map((k, i) => {
          const at = time !== null && Math.abs(k.at - time) < 0.03
          return (
            <button
              key={i} type="button" aria-label={`Keyframe at ${k.at.toFixed(2)} seconds`} title={`Keyframe at ${k.at.toFixed(2)} s`} style={{ left: k.at * perSecond - 10 }}
              className="absolute top-1/2 grid size-5 -translate-y-1/2 cursor-grab touch-none place-items-center rounded active:cursor-grabbing"
              onPointerDown={(e) => { pick(); m().seek(k.at); let now = i; follow(e, perSecond, (s) => { m().patchKey(row.id, now, { at: step(k.at + s) }); const list = editor().find(row.id)?.keys ?? []; now = nearest(list, step(k.at + s)); if (list[now]) m().seek(list[now].at); changed() }) }}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0
                if (by) { e.preventDefault(); e.stopPropagation(); m().patchKey(row.id, i, { at: k.at + by }); m().seek(clamp(k.at + by, 0, length)); changed() }
                if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); m().removeKey(row.id, i); changed() }
              }}
            ><span className={cx('size-2.5 rotate-45 rounded-[2px] border-2', at ? 'border-pink bg-pink' : 'border-brand bg-card')} /></button>
          )
        })}
      </div>
    </div>
  )
}

const nearest = (keys: { at: number }[], at: number) => keys.reduce((best, k, i) => (Math.abs(k.at - at) < Math.abs(keys[best].at - at) ? i : best), 0)

function Clock({ length }: { length: number }) {
  const time = useEditor((s) => s.time)
  return <span className="w-24 text-center text-[13px] tabular-nums" aria-label="Playhead">{time === null ? '–' : time.toFixed(2)} / {length.toFixed(1)} s</span>
}

/** Its own component, so playing does not draw the rows again. */
function Playhead({ perSecond }: { perSecond: number }) {
  const time = useEditor((s) => s.time)
  if (time === null) return null
  return <div data-playhead aria-hidden className="pointer-events-none absolute bottom-0 top-0 z-[5] w-px bg-pink" style={{ left: NAMES + EDGE + time * perSecond }}><span className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-md bg-pink" /></div>
}

/** Every element of the page over time. */
const Tool = (p: { icon: typeof Play; label: string; off?: boolean; on: () => void; active?: boolean }): ReactNode => <IconButton icon={p.icon} size={16} tip="top" label={p.label} className="size-8" disabled={p.off} active={p.active} onClick={p.on} />

export function Timeline() {
  const { page, selection, playing, replay, still, loading } = useEditor(useShallow((s) => ({
    page: s.pages.find((p) => p.id === s.pageId), selection: s.selection, playing: s.playing, replay: s.replay, still: s.playing ? null : s.time, loading: s.loading,
  })))
  const [, changed] = useReducer((n: number) => n + 1, 0)
  const [width, setWidth] = useState(800)
  const [zoom, setZoom] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const o = new ResizeObserver(() => setWidth(el.clientWidth))
    o.observe(el)
    return () => o.disconnect()
  }, [])
  if (!page) return null
  const length = page.duration
  const perSecond = Math.max(20, ((width - NAMES - EDGE * 2) / length) * zoom)
  const rows = loading ? [] : editor().motion.rows()
  const ids = selection?.ids ?? []
  const one = ids.length === 1 ? rows.find((r) => r.id === ids[0]) : undefined
  const key = one && still !== null ? one.keys.findIndex((k) => Math.abs(k.at - still) < 0.03) : -1
  const m = () => editor().motion
  const gap = [0.1, 0.25, 0.5, 1, 2, 5].find((g) => g * perSecond >= 44) ?? 10
  const marks = Array.from({ length: Math.floor(length / gap + 1e-6) + 1 }, (_, i) => i * gap)
  const act = (fn: () => void) => () => { fn(); changed() }
  return (
    <section aria-label="Animation timeline" className="flex max-h-[38dvh] shrink-0 flex-col border-t border-line bg-card">
      <Strip className="flex h-11 shrink-0 items-center gap-0.5 px-2">
        <Tool icon={SkipBack} label="Back to the start" on={() => m().seek(0)} />
        <button type="button" aria-label={playing ? 'Pause animation' : 'Play animation'} title="Play or pause (P)" onClick={() => m().toggle()} className="brand-action grid size-8 shrink-0 place-items-center rounded-full text-white">{playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}</button>
        <Tool icon={Repeat} label={replay ? 'Repeat is on' : 'Repeat is off'} active={replay} on={() => useEditor.setState({ replay: !replay })} />
        <Clock length={length} />
        <span aria-hidden className="mx-1 h-5 w-px bg-line" />
        <Tool icon={Diamond} label="Add keyframe" off={!ids.length} on={act(() => m().addKey(ids))} />
        <Tool icon={CopyPlus} label="Duplicate keyframe" off={key < 0} on={act(() => m().duplicateKey(one!.id, key))} />
        <Tool icon={Copy} label="Copy animation" off={!one || !(one.animation || one.exit || one.loop || one.keys.length)} on={act(() => m().copy(one!.id))} />
        <Tool icon={ClipboardPaste} label="Paste animation" off={!ids.length || !m().canPaste} on={act(() => m().paste(ids))} />
        <Tool icon={Trash2} label={key >= 0 ? 'Delete keyframe' : 'Remove animation'} off={!ids.length} on={act(() => (key >= 0 ? m().removeKey(one!.id, key) : m().clear(ids)))} />
        <div className="ml-auto flex items-center gap-2 pl-3">
          <label className="hidden items-center gap-2 text-xs text-soft md:flex">Zoom<input type="range" aria-label="Timeline zoom" min={1} max={8} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ '--fill': `${((zoom - 1) / 7) * 100}%` } as React.CSSProperties} className="!w-20" /></label>
          <span className="text-xs text-soft">Length</span>
          <NumberField hideLabel label="Animation length" suffix="s" className="w-20" value={length} min={1} max={60} onCommit={(duration) => editor().patchPage(page.id, { duration })} />
          <Tool icon={ChevronDown} label="Hide timeline" on={() => { m().reset(); useEditor.setState({ timeline: false }) }} />
        </div>
      </Strip>
      <div ref={box} className="thin-scroll relative min-h-24 flex-1 overflow-auto border-t border-line">
        <div role="group" aria-label="Elements over time" className="relative" style={{ width: NAMES + EDGE * 2 + length * perSecond }}>
          <div className="sticky top-0 z-20 flex h-6 border-b border-line bg-ground">
            <div className="sticky left-0 z-10 shrink-0 border-r border-line bg-ground px-3 text-[11px] leading-6 text-soft" style={{ width: NAMES }}>{rows.length === 1 ? '1 element' : `${rows.length} elements`}</div>
            <div
              data-ruler role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={length} aria-valuenow={still ?? 0} className="relative cursor-pointer touch-none" style={{ width: length * perSecond, marginLeft: EDGE, marginRight: EDGE }}
              onPointerDown={(e) => { const at = (e.clientX - e.currentTarget.getBoundingClientRect().left) / perSecond; m().seek(at); follow(e, perSecond, (s) => m().seek(at + s)) }}
              onKeyDown={(e) => { const by = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0; if (by) { e.preventDefault(); e.stopPropagation(); m().seek((still ?? 0) + by) } }}
            >{marks.map((t) => <span key={t} className="pointer-events-none absolute top-0 h-full border-l border-field pl-1 text-[10px] leading-6 text-soft" style={{ left: t * perSecond }}>{Math.round(t * 100) / 100}</span>)}</div>
          </div>
          {rows.map((r) => <Row key={r.id} row={r} perSecond={perSecond} length={length} time={still} selected={ids.includes(r.id)} changed={changed} />)}
          {!rows.length && <p className="sticky left-0 px-4 py-6 text-[13px] text-soft">Add something to the page and it shows up here, ready to move.</p>}
          <Playhead perSecond={perSecond} />
        </div>
      </div>
    </section>
  )
}
