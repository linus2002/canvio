import { ArrowDown, ArrowUp, Copy, Ellipsis, Eye, EyeOff, Film, Gauge, Image as ImageIcon, Lock, LockOpen, Magnet, Maximize2, Music, Pencil, Plus, Scissors, ScissorsLineDashed, Shapes, Trash2, Type, Volume2, VolumeX, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button, IconButton, Menu, MenuDivider, MenuItem, type IconType } from '@/components/ui'
import { useThumb } from '@/hooks'
import { useLibrary } from '@/stores/library'
import { askText } from '@/stores/ui'
import type { VideoAudio, VideoClip, VideoDoc, VideoFade, VideoOverlay, VideoPoint, VideoTrack } from '@/types'
import { clamp, cx, formatTime } from '@/utils'
import { Transport } from './Preview'
import { usePlayback } from './player'
import { TRACK_KINDS, accepts, canBeClip, clipToOverlay, isAudio, isLocked, itemEnd, roomAround, tracksOf } from './rows'
import { commit, cutPart, deleteRow, drop, duplicateSelected, getPlayer, liftClip, lowerOverlay, moveRow, muteMain, newRow, preview, removeSelected, setRow, splitSelected, useVideo, withLine } from './store'
import { FrameTools } from './Work'
import { track } from './drag'
import { VolumeLine, Wave } from './Wave'
import { StopMarks } from './Motion'
import type { Paced } from './ramp'
import { audioLength, clipLength, duration, gridShift, moveClip, overlaySource, placeClips, snapPoints, snapShift, trimAudio, trimClip, trimOverlay, type ItemType, type PlacedClip } from './timeline'

const LEFT = 16
const MIN_PX = 2, MAX_PX = 400

const wide = matchMedia('(min-width: 640px)')
const onWide = (fn: () => void) => { wide.addEventListener('change', fn); return () => wide.removeEventListener('change', fn) }
/** Track names need room that a phone does not have. */
const useHead = () => (useSyncExternalStore(onWide, () => wide.matches) ? 156 : 40)

function ClipFace({ clip }: { clip: VideoClip }) {
  const asset = useLibrary((s) => s.assets.find((a) => a.id === clip.assetId))
  const src = useThumb(asset)
  return <span className="absolute inset-0 overflow-hidden rounded-lg" style={{ backgroundColor: clip.kind === 'color' ? clip.color : '#33244a', ...(src ? { backgroundImage: `linear-gradient(rgb(16 24 20 / .25), rgb(16 24 20 / .25)), url(${src})`, backgroundSize: 'auto 100%', backgroundRepeat: 'repeat-x' } : {}) }}>{clip.slot && <span className="absolute inset-1 rounded-md border border-dashed border-white/80" />}</span>
}

const Fades = ({ f, px }: { f: VideoFade; px: number }) => <>
  {!!f.fadeIn && <span className="pointer-events-none absolute inset-y-0 left-0 rounded-l-lg bg-gradient-to-r from-white/85 to-transparent" style={{ width: f.fadeIn * px }} />}
  {!!f.fadeOut && <span className="pointer-events-none absolute inset-y-0 right-0 rounded-r-lg bg-gradient-to-l from-white/85 to-transparent" style={{ width: f.fadeOut * px }} />}
</>

const FACES: Record<VideoOverlay['kind'], { icon: IconType; tint: string; name: string }> = {
  text: { icon: Type, tint: 'bg-lilac text-[#1b1226]', name: 'Text' }, image: { icon: ImageIcon, tint: 'bg-sky text-[#1b1226]', name: 'Image' }, video: { icon: Film, tint: 'bg-[color-mix(in_srgb,var(--color-tangerine)_60%,white)] text-[#1b1226]', name: 'Video' }, shape: { icon: Shapes, tint: 'bg-lemon text-[#1b1226]', name: 'Shape' },
}
interface Part { from: number; to: number }

/** Says what is about to go, next to the strip on the timeline. */
function CutBar({ part, total, set }: { part: Part; total: number; set: (p: Part | null) => void }) {
  const here = () => usePlayback.getState().time
  const from = (t: number) => set({ from: clamp(t, 0, total - 0.1), to: clamp(Math.max(part.to, t + 0.1), 0, total) }), to = (t: number) => set({ from: clamp(Math.min(part.from, t - 0.1), 0, total), to: clamp(t, 0.1, total) })
  return (
    <div role="group" aria-label="Cut out a part" className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-line bg-brand-tint px-3 py-1.5 text-[13px]">
      <span className="font-medium">Cut out <span data-testid="cut-from" className="tabular-nums">{formatTime(part.from)}</span> to <span data-testid="cut-to" className="tabular-nums">{formatTime(part.to)}</span></span>
      <Button size="sm" onClick={() => from(here())}>Start at playhead</Button><Button size="sm" onClick={() => to(here())}>End at playhead</Button>
      <span className="text-xs text-soft max-lg:hidden">Every row is cut, and the gap is closed. Lock a row to let it play on.</span>
      <span className="ml-auto flex gap-1.5"><Button size="sm" variant="ghost" onClick={() => set(null)}>Cancel</Button><Button size="sm" variant="primary" onClick={() => { cutPart(part.from, part.to); set(null) }}>Cut out</Button></span>
    </div>
  )
}

export const overlayName = (o: VideoOverlay): string => (o.kind === 'text' ? o.text ?? '' : o.name ?? FACES[o.kind].name)

interface Drag { id: string; dx: number; dy: number; over: string | null }

function Item({ type, id, name, left, width, locked, shift, onGrab, onEdge, onNudge, children, className }: {
  type: ItemType; id: string; name: string; left: number; width: number; locked?: boolean; shift?: Drag | null
  onGrab: (e: React.PointerEvent) => void; onEdge: (edge: 'start' | 'end', e: React.PointerEvent) => void; onNudge: (sec: number) => void; children: React.ReactNode; className?: string
}) {
  const on = useVideo((s) => s.selected?.id === id)
  const pick = () => useVideo.setState({ selected: { type, id } })
  const grip = (edge: 'start' | 'end') => <span data-edge={edge} onPointerDown={(e) => { pick(); onEdge(edge, e) }} className={cx('absolute inset-y-0 flex w-3 cursor-ew-resize touch-none items-center justify-center', edge === 'start' ? '-left-1.5' : '-right-1.5')}><span className="h-5 w-1.5 rounded bg-brand ring-2 ring-white" /></span>
  return (
    <div role="button" tabIndex={0} aria-pressed={on} aria-label={name} data-item={type} data-id={id} onFocus={pick}
      onPointerDown={(e) => { pick(); if (locked) e.stopPropagation(); else onGrab(e) }}
      onKeyDown={(e) => { if (!locked && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); onNudge(e.key === 'ArrowLeft' ? -0.1 : 0.1) } }}
      className={cx('absolute inset-y-0 select-none rounded-lg text-xs', locked ? 'cursor-not-allowed opacity-60' : 'cursor-grab touch-none', on && 'z-10 outline-2 outline-offset-1 outline-brand', shift && 'z-20 opacity-80 shadow-pop', className)}
      style={{ left, width: Math.max(8, width), scrollMargin: '28px 24px 4px 180px', transform: shift ? `translate(${shift.dx}px, ${shift.dy}px)` : undefined }}>
      {children}
      {on && !locked && <>{grip('start')}{grip('end')}</>}
    </div>
  )
}

function Playhead({ px, head, scroller }: { px: number; head: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const { time, playing } = usePlayback()
  const x = head + LEFT + time * px
  useEffect(() => {
    const el = scroller.current
    if (el && playing && (x > el.scrollLeft + el.clientWidth - 60 || x < el.scrollLeft + head)) el.scrollLeft = x - head - 40
  }, [x, head, playing, scroller])
  return <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 -translate-x-1/2 bg-danger" style={{ left: x }}><span className="absolute -left-[5px] top-0 size-3 rounded-full bg-danger" /></div>
}

const small = 'size-6 shrink-0'

function RowHead({ t, first, last }: { t: VideoTrack; first: boolean; last: boolean }) {
  const { doc } = useVideo()
  const audio = t.kind === 'audio', sound = audio || t.kind === 'video' || doc.overlays.some((o) => o.track === t.id && o.kind === 'video')
  // Pictures are listed front to back, so up on screen is towards the end of the list.
  const up = audio ? -1 : 1
  const rename = async () => { const name = await askText({ title: 'Rename track', label: 'Name', value: t.name, confirmLabel: 'Rename' }); if (name) setRow(t.id, { name }) }
  return (
    <div className="flex h-full items-center gap-0.5 pl-2.5 pr-1 max-sm:justify-center max-sm:px-0">
      <span className={cx('min-w-0 flex-1 truncate text-xs max-sm:hidden', (t.hidden || (audio && t.muted)) && 'text-soft line-through')} title={t.name} onDoubleClick={() => void rename()}>{t.name}</span>
      <span className="contents max-sm:hidden">
        {t.locked && <IconButton icon={Lock} size={13} tip="none" label={`Unlock ${t.name}`} className={small} onClick={() => setRow(t.id, { locked: false })} />}
        {audio ? <IconButton icon={t.muted ? VolumeX : Volume2} size={14} tip="none" label={`${t.muted ? 'Unmute' : 'Mute'} ${t.name}`} className={small} onClick={() => setRow(t.id, { muted: !t.muted })} />
          : <IconButton icon={t.hidden ? EyeOff : Eye} size={14} tip="none" label={`${t.hidden ? 'Show' : 'Hide'} ${t.name}`} className={small} onClick={() => setRow(t.id, { hidden: !t.hidden })} />}
      </span>
      <Menu width={176} trigger={({ open, toggle }) => <IconButton icon={Ellipsis} size={15} tip="none" label={`Options for ${t.name}`} aria-expanded={open} className={small} onClick={toggle} />}>
        <MenuItem icon={Pencil} onSelect={() => void rename()}>Rename</MenuItem>
        <MenuItem icon={ArrowUp} disabled={first} onSelect={() => moveRow(t.id, up)}>Move up</MenuItem>
        <MenuItem icon={ArrowDown} disabled={last} onSelect={() => moveRow(t.id, up === 1 ? -1 : 1)}>Move down</MenuItem>
        {!audio && <MenuItem icon={t.hidden ? Eye : EyeOff} onSelect={() => setRow(t.id, { hidden: !t.hidden })}>{t.hidden ? 'Show' : 'Hide'}</MenuItem>}
        {sound && <MenuItem icon={t.muted ? Volume2 : VolumeX} onSelect={() => setRow(t.id, { muted: !t.muted })}>{t.muted ? 'Unmute' : 'Mute'}</MenuItem>}
        <MenuItem icon={t.locked ? LockOpen : Lock} onSelect={() => setRow(t.id, { locked: !t.locked })}>{t.locked ? 'Unlock' : 'Lock'}</MenuItem>
        <MenuDivider />
        <MenuItem icon={Trash2} danger disabled={t.locked} onSelect={() => deleteRow(t.id)}>Delete track</MenuItem>
      </Menu>
    </div>
  )
}

export function Timeline() {
  const { doc, selected } = useVideo()
  const [px, setPx] = useState(60)
  const [snap, setSnap] = useState(true)
  const [height, setHeight] = useState(() => (wide.matches ? 288 : 236))
  const [drag, setDrag] = useState<Drag | null>(null)
  const [line, setLine] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const head = useHead()
  const total = duration(doc), placed = placeClips(doc.clips)
  const step = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * px >= 56) ?? 300
  const width = head + LEFT * 2 + Math.max(total + 4, 12) * px
  const pictures = tracksOf(doc).filter((t) => t.kind !== 'audio').reverse(), audio = tracksOf(doc).filter((t) => t.kind === 'audio')
  const filmed = doc.clips.filter((c) => c.kind === 'video'), quiet = filmed.length > 0 && filmed.every((c) => c.muted)

  /** Keeps the moment under `x` in place while the scale changes. */
  const zoomTo = (next: number, x?: number) => {
    const el = scroller.current!, to = clamp(next, MIN_PX, MAX_PX), at = x ?? head + (el.clientWidth - head) / 2
    const t = (el.scrollLeft + at - head - LEFT) / px
    setPx(to)
    requestAnimationFrame(() => { el.scrollLeft = t * to + head + LEFT - at })
  }
  const zoomRef = useRef(zoomTo)
  zoomRef.current = zoomTo
  const pxRef = useRef(px)
  pxRef.current = px
  useEffect(() => {
    const el = scroller.current!
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomRef.current(pxRef.current * Math.exp(-e.deltaY / 300), e.clientX - el.getBoundingClientRect().left) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  // Something new may land on a row that is out of sight.
  const holding = useRef(false)
  useEffect(() => {
    if (!holding.current && selected) scroller.current!.querySelector(`[data-id="${selected.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected?.id])
  const fit = () => { const el = scroller.current!; el.scrollLeft = 0; setPx(clamp((el.clientWidth - head - LEFT * 2 - 8) / Math.max(1, total), MIN_PX, MAX_PX)) }

  const seekFrom = (e: React.PointerEvent) => {
    const el = scroller.current!, left = el.getBoundingClientRect().left
    const at = (x: number) => getPlayer()?.seek((x - left + el.scrollLeft - head - LEFT) / px)
    at(e.clientX)
    track(e, (_, m) => at(m.clientX), () => undefined)
  }

  /* Dragging. Every move works from the document as it was at the start, so rounding cannot build up. */
  const rowAt = (y: number): string | null => {
    for (const el of scroller.current!.querySelectorAll<HTMLElement>('[data-track]')) { const r = el.getBoundingClientRect(); if (y >= r.top - 3 && y < r.bottom + 3) return el.dataset.track! }
    return null
  }
  const snapped = (base: VideoDoc, id: string, edges: number[]): number => {
    // Other things on the timeline come first, then the marks of the ruler.
    const hit = snap ? snapShift(edges, snapPoints(base, id, usePlayback.getState().time), 8 / px) ?? gridShift(edges, step, 6 / px) : null
    setLine(hit ? hit.at : null)
    return hit?.by ?? 0
  }
  const finish = () => { setDrag(null); setLine(null) }

  const grabItem = (src: VideoOverlay | VideoAudio) => (e: React.PointerEvent) => {
    const base = useVideo.getState().doc, len = itemEnd(src) - src.start
    let main = false
    track(e, (dx, m) => {
      let start = Math.max(0, src.start + dx / px)
      start = Math.max(0, start + snapped(base, src.id, [start, start + len]))
      const row = rowAt(m.clientY), to = tracksOf(base).find((t) => t.id === row)
      main = row === 'main' && !isAudio(src) && canBeClip(src)
      const next = to && !to.locked && accepts(to, src) ? to.id : src.track
      setDrag({ id: src.id, dx: 0, dy: 0, over: main ? 'main' : null })
      preview(isAudio(src) ? { ...base, audio: base.audio.map((x) => (x.id === src.id ? { ...x, start, track: next } : x)) } : { ...base, overlays: base.overlays.map((x) => (x.id === src.id ? { ...x, start, end: start + len, track: next } : x)) })
    }, (moved) => { finish(); if (moved) { if (main) lowerOverlay(src.id); else drop(src.id) } })
  }
  const grabClip = (p: PlacedClip) => (e: React.PointerEvent) => {
    const y = e.clientY, base = useVideo.getState().doc
    let by = 0, start = 0, over: string | null = null
    track(e, (dx, m) => {
      by = dx / px
      const row = rowAt(m.clientY), to = tracksOf(base).find((t) => t.id === row)
      over = to && !to.locked && accepts(to, clipToOverlay(p.clip, 0, 1)) ? to.id : null
      start = Math.max(0, p.start + by)
      if (over) start = Math.max(0, start + snapped(base, p.clip.id, [start, start + p.end - p.start]))
      else setLine(null)
      setDrag({ id: p.clip.id, dx, dy: over ? m.clientY - y : 0, over })
    }, (moved) => {
      finish()
      if (!moved) return
      if (over) { liftClip(p.clip.id, over, start); return }
      const mid = (p.start + p.end) / 2 + by
      const to = placed.filter((x) => x.clip.id !== p.clip.id && (x.start + x.end) / 2 < mid).length
      if (to !== p.index) preview({ ...base, clips: moveClip(base.clips, p.clip.id, to) })
      commit()
    })
  }
  const trimmed = (base: VideoDoc, type: ItemType, id: string, edge: 'start' | 'end', d: number): VideoDoc => {
    if (type === 'clip') return { ...base, clips: base.clips.map((x) => (x.id === id ? trimClip(x, edge, d) : x)) }
    if (type === 'audio') return { ...base, audio: base.audio.map((x) => (x.id === id ? trimAudio(x, edge, d, roomAround(base, x)) : x)) }
    return { ...base, overlays: base.overlays.map((x) => (x.id === id ? trimOverlay(x, edge, d, roomAround(base, x)) : x)) }
  }
  const trim = (type: ItemType, id: string, start: number, end: number) => (edge: 'start' | 'end', e: React.PointerEvent) => {
    const base = useVideo.getState().doc
    track(e, (dx) => {
      const d = dx / px
      // The main track closes up, so trimming the front of a clip moves its end instead of its start.
      const by = type === 'clip' && edge === 'start' ? 0 : snapped(base, id, [(edge === 'start' ? start : end) + d])
      preview(trimmed(base, type, id, edge, d + by))
    }, () => { finish(); commit() })
  }
  const nudge = (type: ItemType, id: string) => (sec: number) => { preview(trimmed(useVideo.getState().doc, type, id, 'end', sec)); commit() }

  const [part, setPart] = useState<Part | null>(null)
  const startCut = () => { const at = clamp(usePlayback.getState().time, 0, Math.max(0, total - 0.2)), p = selected?.type === 'clip' ? placed.find((x) => x.clip.id === selected.id) : undefined; setPart(part ? null : p && p.end - p.start < total ? { from: p.start, to: p.end } : { from: at, to: Math.min(total, at + Math.max(0.5, Math.min(3, total / 5))) }) }
  const pull = (edge: 'from' | 'to') => (e: React.PointerEvent) => {
    const was = part!, points = snapPoints(doc, '', usePlayback.getState().time)
    track(e, (dx) => { const t = was[edge] + dx / px, s = snap ? snapShift([t], points, 8 / px) ?? gridShift([t], step, 6 / px) : null, v = t + (s?.by ?? 0); setPart(edge === 'from' ? { ...was, from: clamp(v, 0, was.to - 0.1) } : { ...was, to: clamp(v, was.from + 0.1, total) }) }, () => undefined)
  }
  const press = (edge: 'from' | 'to') => (e: React.KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!by || !part) return
    e.preventDefault(); e.stopPropagation()
    const v = part[edge] + by * (e.shiftKey ? 1 : 0.1)
    setPart(edge === 'from' ? { ...part, from: clamp(v, 0, part.to - 0.1) } : { ...part, to: clamp(v, part.from + 0.1, total) })
  }

  /** The volume over time of the selected item, when it has points and nothing else is going on. */
  const lineOf = (id: string, points: VideoPoint[] | undefined, from: number, to: number, pace: Paced) => points?.length && selected?.id === id && !isLocked(doc, [...doc.overlays, ...doc.audio].find((x) => x.id === id)) ? <VolumeLine points={points} from={from} to={to} pace={pace} px={px} onChange={(l) => preview(withLine(useVideo.getState().doc, id, l))} onDone={commit} /> : null
  const lane = (e: React.PointerEvent) => { if ((e.target as HTMLElement).dataset.empty) { useVideo.setState({ selected: null }); seekFrom(e) } }
  const row = (key: string, label: React.ReactNode, tall: string, children: React.ReactNode) => (
    <div key={key} data-track={key} className="flex">
      <div className="sticky left-0 z-30 shrink-0 border-r border-line bg-card" style={{ width: head }}>{label}</div>
      <div data-empty="1" className={cx('relative flex-1 border-b border-line/70', tall, drag?.over === key && 'bg-brand-tint')}>{children}</div>
    </div>
  )

  return (
    <section aria-label="Timeline" className="relative flex shrink-0 flex-col border-t border-line bg-card" style={{ height, maxHeight: '60dvh' }}>
      <div role="separator" aria-orientation="horizontal" aria-label="Timeline height" aria-valuenow={height} tabIndex={0} className="absolute inset-x-0 -top-1 z-40 h-2 cursor-ns-resize touch-none hover:bg-brand/25"
        onPointerDown={(e) => { const y = e.clientY; track(e, (_, m) => setHeight(clamp(height + y - m.clientY, 180, innerHeight * 0.6)), () => undefined) }}
        onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setHeight(clamp(height + (e.key === 'ArrowUp' ? 20 : -20), 180, innerHeight * 0.6)) } }} />
      <div className="flex shrink-0 items-center gap-1 px-3 py-1.5 [scrollbar-width:none] max-lg:overflow-x-auto max-sm:px-1.5">
        <Transport player={getPlayer()} length={total} full />
        <span className="mx-1.5 h-6 w-px shrink-0 bg-line" />
        <IconButton icon={Scissors} label="Split at playhead" tip="top" onClick={splitSelected} />
        <IconButton icon={ScissorsLineDashed} label="Cut out a part" tip="top" active={!!part} aria-pressed={!!part} disabled={!total} onClick={startCut} />
        <FrameTools disabled={!total} />
        <IconButton icon={Copy} label="Duplicate" tip="top" disabled={!selected} onClick={duplicateSelected} />
        <IconButton icon={Trash2} label="Delete" tip="top" disabled={!selected} onClick={removeSelected} />
        <Menu width={248} trigger={({ open, toggle }) => <button type="button" aria-expanded={open} onClick={toggle} className="ml-1 flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] hover:bg-ground"><Plus size={16} />Track</button>}>
          {TRACK_KINDS.map((k) => <MenuItem key={k.value} onSelect={() => newRow(k.value)}><span className="block">{k.label} track</span><span className="block text-xs text-soft">{k.hint}</span></MenuItem>)}
        </Menu>
        <div className="ml-auto flex items-center gap-1">
          <IconButton icon={Magnet} label={snap ? 'Snapping is on' : 'Snapping is off'} tip="top" active={snap} aria-pressed={snap} onClick={() => setSnap(!snap)} />
          <IconButton icon={ZoomOut} label="Zoom out" tip="top" onClick={() => zoomTo(px / 1.5)} />
          <IconButton icon={ZoomIn} label="Zoom in" tip="top" onClick={() => zoomTo(px * 1.5)} />
          <IconButton icon={Maximize2} label="Fit timeline" tip="top" disabled={!total} onClick={fit} />
        </div>
      </div>
      {part && <CutBar part={part} total={total} set={setPart} />}
      <div ref={scroller} className="thin-scroll relative min-h-0 flex-1 overflow-auto bg-ground" onPointerDown={lane} onPointerDownCapture={() => { holding.current = true; addEventListener('pointerup', () => { holding.current = false }, { once: true }) }}>
        <div className="relative min-h-full overflow-x-clip" data-empty="1" style={{ width, minWidth: '100%' }}>
          <div className="sticky top-0 z-30 flex h-6 border-b border-line bg-card">
            <span className="sticky left-0 z-10 shrink-0 border-r border-line bg-card" style={{ width: head }} />
            <div className="relative flex-1 cursor-pointer touch-none" data-testid="ruler" onPointerDown={seekFrom}>
              {Array.from({ length: Math.ceil(Math.max(width - head, innerWidth) / px / step) }, (_, i) => <span key={i} className="pointer-events-none absolute top-0 h-full border-l border-line pl-1 text-[10px] leading-5 text-soft" style={{ left: LEFT + i * step * px }}>{step < 1 && i % 2 ? '' : formatTime(i * step)}</span>)}
            </div>
          </div>
          <Playhead px={px} head={head} scroller={scroller} />
          {part && <div data-testid="cut" className="pointer-events-none absolute inset-y-0 z-20 border-x-2 border-danger bg-danger/15" style={{ left: head + LEFT + part.from * px, width: (part.to - part.from) * px }}>
            {(['from', 'to'] as const).map((edge) => <span key={edge} role="slider" tabIndex={0} aria-label={edge === 'from' ? 'Start of the part' : 'End of the part'} aria-valuemin={0} aria-valuemax={Math.round(total * 10) / 10} aria-valuenow={Math.round(part[edge] * 10) / 10} aria-valuetext={formatTime(part[edge])} onPointerDown={pull(edge)} onKeyDown={press(edge)}
              className={cx('pointer-events-auto absolute inset-y-0 w-3 cursor-ew-resize touch-none focus-visible:bg-danger/40', edge === 'from' ? '-left-1.5' : '-right-1.5')} />)}</div>}
          {line !== null && <div className="pointer-events-none absolute inset-y-0 z-20 w-px bg-brand" style={{ left: head + LEFT + line * px }} />}
          {pictures.map((t, i) => row(t.id, <RowHead t={t} first={i === 0} last={i === pictures.length - 1} />, 'h-9', doc.overlays.filter((o) => o.track === t.id).map((o) => {
            const f = FACES[o.kind]
            return (
              <Item key={o.id} type="overlay" id={o.id} name={o.kind === 'text' ? `Text ${o.text}` : `${f.name} overlay`} left={LEFT + o.start * px} width={(o.end - o.start) * px} locked={isLocked(doc, o)} onGrab={grabItem(o)} onEdge={trim('overlay', o.id, o.start, o.end)} onNudge={nudge('overlay', o.id)} className={cx('my-0.5', f.tint, t.hidden && 'opacity-50')}>
                {o.kind === 'video' && o.assetId && !o.muted && <Wave assetId={o.assetId} pace={o} from={o.in ?? 0} to={overlaySource(o, o.end)} width={(o.end - o.start) * px} volume={o.volume ?? 1} points={o.line} className="h-full opacity-25" />}
                <Fades f={o} px={px} />
                <span className="flex h-full items-center gap-1.5 truncate px-2.5"><f.icon size={13} className="shrink-0" /><span className="truncate">{overlayName(o)}</span></span>
                {o.kind === 'video' && lineOf(o.id, o.line, o.in ?? 0, overlaySource(o, o.end), o)}
                {selected?.id === o.id && !isLocked(doc, o) && !!o.stops?.length && <StopMarks x={o} px={px} />}
              </Item>
            )
          })))}
          {row('main', (
            <div className="flex h-full items-center gap-0.5 pl-2.5 pr-1 max-sm:justify-center max-sm:px-0">
              <span className="min-w-0 flex-1 truncate text-xs font-medium max-sm:hidden">Main track</span>
              <IconButton icon={quiet ? VolumeX : Volume2} size={14} tip="none" disabled={!filmed.length} label={quiet ? 'Unmute all clips' : 'Mute all clips'} className={small} onClick={() => muteMain(!quiet)} />
            </div>
          ), 'h-14', <>
            {placed.map((p) => (
              <Item key={p.clip.id} type="clip" id={p.clip.id} name={`Clip ${p.index + 1}, ${p.clip.name}`} left={LEFT + p.start * px} width={clipLength(p.clip) * px} shift={drag?.id === p.clip.id ? drag : null} onGrab={grabClip(p)} onEdge={trim('clip', p.clip.id, p.start, p.end)} onNudge={nudge('clip', p.clip.id)} className="my-0.5 text-white">
                <ClipFace clip={p.clip} />
                {p.clip.kind === 'video' && p.clip.assetId && !p.clip.muted && <Wave assetId={p.clip.assetId} pace={p.clip} from={p.clip.in} to={p.clip.out} width={clipLength(p.clip) * px} volume={p.clip.volume} points={p.clip.line} className="h-1/2 text-white opacity-60" />}
                <Fades f={p.clip} px={px} />
                <span className="absolute inset-x-2 bottom-1 flex items-center gap-1 truncate [text-shadow:0_1px_2px_rgb(0_0_0/.8)]">{p.clip.muted && <VolumeX size={12} className="shrink-0" />}{p.clip.ramp?.length ? <Gauge size={12} className="shrink-0" /> : (p.clip.speed ?? 1) !== 1 && <span className="shrink-0">{p.clip.speed}×</span>}<span className="truncate">{p.clip.name}</span></span>
                {p.overlap > 0 && <span className="absolute inset-y-0 left-0 rounded-l-lg bg-white/45" style={{ width: p.overlap * px }} />}
                {p.clip.kind === 'video' && lineOf(p.clip.id, p.clip.line, p.clip.in, p.clip.out, p.clip)}
                {selected?.id === p.clip.id && !!p.clip.stops?.length && <StopMarks x={p.clip} px={px} />}
              </Item>
            ))}
            {!doc.clips.length && <p className="pointer-events-none sticky inline-flex h-full items-center text-[13px] text-soft" style={{ left: head + 16, marginLeft: 16 }}>Add a video, photo or colour card to begin</p>}
          </>)}
          {audio.map((t, i) => row(t.id, <RowHead t={t} first={i === 0} last={i === audio.length - 1} />, 'h-11', doc.audio.filter((a) => a.track === t.id).map((a) => (
            <Item key={a.id} type="audio" id={a.id} name={`Audio ${a.name}`} left={LEFT + a.start * px} width={audioLength(a) * px} locked={isLocked(doc, a)} onGrab={grabItem(a)} onEdge={trim('audio', a.id, a.start, itemEnd(a))} onNudge={nudge('audio', a.id)} className={cx('my-0.5 bg-mint text-[#1b1226]', (t.muted || a.muted) && 'opacity-50')}>
              {!a.muted && <Wave assetId={a.assetId} pace={a} from={a.in} to={a.out} width={audioLength(a) * px} volume={a.volume} points={a.line} className="h-full opacity-30" />}
              <Fades f={a} px={px} />
              <span className="flex h-full items-center gap-1.5 truncate px-2.5">{a.muted ? <VolumeX size={13} className="shrink-0" /> : <Music size={13} className="shrink-0" />}<span className="truncate">{a.name}</span></span>
              {lineOf(a.id, a.line, a.in, a.out, a)}
            </Item>
          ))))}
        </div>
      </div>
    </section>
  )
}
