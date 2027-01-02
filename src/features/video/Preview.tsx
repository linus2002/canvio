import { ChevronLeft, ChevronRight, Maximize, Pause, Play, Repeat, RotateCw, Settings2, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { IconButton, Popover, Segmented, Toggle } from '@/components/ui'
import { droppedAssets, hasAssets } from '@/features/assets/workspace'
import { useLibrary } from '@/stores/library'
import type { VideoClip, VideoDoc, VideoOverlay, VideoSlot } from '@/types'
import { clamp, cx, formatTime } from '@/utils'
import { overlayBox, type Box } from './compositor'
import { choosePlace, colorAt, fillPlaces, momentOf, stopPicking, usePick } from './clipTools'
import { setLight, useLight } from './light'
import { EDGES, Player, RATES, setWatching, usePlayback, useWatching } from './player'
import { isLocked, stack } from './rows'
import { clockOf, commit, preview, setPlayer, useVideo, withPlace } from './store'
import { clipsAt, duration, overlayClock, placeClips } from './timeline'
import { clipNow, overlayNow, type Place } from './moves'

export function MuteButton({ player }: { player: Player | null }) {
  const muted = usePlayback((s) => s.muted)
  return <IconButton icon={muted ? VolumeX : Volume2} label={muted ? 'Unmute preview' : 'Mute preview'} tip="top" onClick={() => player?.mute(!muted)} />
}

function Watch() {
  const { rate, loop, edge } = useWatching(), { on: light, doing } = useLight()
  return (
    <>
      <IconButton icon={Repeat} label={loop ? 'Plays over and over' : 'Play over and over'} tip="top" active={loop} aria-pressed={loop} className="hidden lg:inline-flex" onClick={() => setWatching({ loop: !loop })} />
      <Popover align="end" width={248} trigger={({ open, toggle }) => <IconButton icon={Settings2} label="Preview settings" tip="top" aria-expanded={open} active={rate !== 1} onClick={toggle} />}>
        <div className="space-y-3.5 p-3.5 text-[13px]">
          <label className="flex items-center justify-between gap-4">Playing speed<select aria-label="Playing speed" className="field w-28" value={rate} onChange={(e) => setWatching({ rate: Number(e.target.value) })}>{RATES.map((r) => <option key={r} value={r}>{r === 1 ? 'Normal' : `${r}×`}</option>)}</select></label>
          <div><p className="mb-1.5">Picture</p><Segmented label="Picture of the preview" value={String(edge)} onChange={(v) => setWatching({ edge: Number(v) })} options={EDGES.map((q) => ({ value: String(q.value), label: q.label }))} /></div>
          <Toggle label="Play over and over" checked={loop} onChange={(on) => setWatching({ loop: on })} />
          <Toggle label="Light copies of large videos" hint="Smoother with 4K. Takes some space in this browser." checked={light} onChange={setLight} />
          {doing && <p role="status" className="text-xs text-soft">Copying {doing.name}, {Math.round(doing.share * 100)}%</p>}
          <p className="text-xs text-soft">Only for watching here. Your download stays the same.</p>
        </div>
      </Popover>
    </>
  )
}

export function Transport({ player, length, full }: { player: Player | null; length: number; full?: boolean }) {
  const { time, playing } = usePlayback()
  const extra = 'hidden lg:inline-flex'
  return (
    <div className="flex items-center gap-1">
      <IconButton icon={SkipBack} label="Back to start" tip="top" onClick={() => player?.seek(0)} />
      {full && <IconButton icon={ChevronLeft} label="Previous frame" tip="top" className={extra} onClick={() => player?.seek(time - 1 / 30)} />}
      <IconButton icon={playing ? Pause : Play} label={playing ? 'Pause' : 'Play'} tip="top" className="bg-brand !text-white hover:!bg-brand-deep" disabled={!length} onClick={() => player?.toggle()} />
      {full && <><IconButton icon={ChevronRight} label="Next frame" tip="top" className={extra} onClick={() => player?.seek(time + 1 / 30)} /><IconButton icon={SkipForward} label="Go to end" tip="top" className={extra} onClick={() => player?.seek(length)} /></>}
      <span className="ml-1 whitespace-nowrap text-[13px] tabular-nums sm:ml-2" data-testid="time">{formatTime(time)} / {formatTime(length)}</span>
      {full && <><span className="hidden md:contents"><MuteButton player={player} /></span><IconButton icon={Maximize} label="Full screen" tip="top" className={extra} onClick={() => void player?.canvas.closest('[data-stage]')?.requestFullscreen().catch(() => undefined)} /><Watch /></>}
    </div>
  )
}

/** A canvas that plays a document, sized to whatever space it has. */
export function VideoCanvas({ doc, width, height, onPlayer, editing = false, children }: { editing?: boolean; doc: VideoDoc; width: number; height: number; onPlayer: (p: Player | null) => void; children?: (p: Player) => React.ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [player, set] = useState<Player | null>(null)
  const first = useRef(doc)
  first.current = doc
  // The preview is drawn at screen quality; exports are drawn again at full size.
  const edge = useWatching((s) => s.edge), k = Math.min(1, (editing ? edge : 1280) / Math.max(width, height))
  const w = Math.round(width * k), h = Math.round(height * k)
  useEffect(() => {
    const p = new Player(ref.current!, first.current, editing)
    set(p)
    onPlayer(p)
    return () => { onPlayer(null); p.dispose() }
  }, [onPlayer, editing])
  useEffect(() => { player?.setDoc(doc) }, [player, doc, w, h])
  return (
    <div data-stage className="grid size-full min-h-0 min-w-0 place-items-center [container-type:size] [&:fullscreen]:bg-black">
      <div className="relative" style={{ aspectRatio: `${width}/${height}`, width: `min(100cqw, ${(100 * width) / height}cqh)` }}>
        <canvas ref={ref} width={w} height={h} className="block size-full rounded-sm shadow-lift" aria-label="Video preview" role="img" />
        {player && children?.(player)}
      </div>
    </div>
  )
}

/** Lines shown while something is lined up with the middle of the frame. */
const useGuides = create<{ x: boolean; y: boolean }>(() => ({ x: false, y: false }))

interface Point { x: number; y: number }
/** Follows the pointer from here until it is let go. Positions are in pixels of the frame. */
function follow(e: React.PointerEvent, move: (at: Point, from: Point, frame: DOMRect) => void): void {
  e.preventDefault()
  e.stopPropagation()
  const frame = (e.currentTarget as HTMLElement).closest('[data-frame]')!.getBoundingClientRect()
  const at = (p: { clientX: number; clientY: number }) => ({ x: p.clientX - frame.left, y: p.clientY - frame.top })
  const from = at(e)
  const onMove = (m: PointerEvent) => move(at(m), from, frame)
  const up = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); useGuides.setState({ x: false, y: false }); commit() }
  addEventListener('pointermove', onMove)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
}

const SNAP = 0.012
type Grip = 'move' | 'corner' | 'w' | 'e' | 'n' | 's' | 'rotate'

const showOverlay = (id: string, p: Partial<VideoOverlay>) => { const { doc } = useVideo.getState(); preview({ ...doc, overlays: doc.overlays.map((x) => (x.id === id ? { ...x, ...p } : x)) }) }

/** An empty place in a template: click it or drop something on it. The words in it are drawn on the canvas. */
function Place({ id, slot, children }: { id: string; slot: VideoSlot; children?: React.ReactNode }) {
  const [over, setOver] = useState(false)
  return (
    <div data-place={id} className={cx('absolute inset-0', over && 'outline-4 -outline-offset-4 outline-brand')}
      onDragOver={(e) => { if (hasAssets(e)) { e.preventDefault(); e.stopPropagation(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); if (hasAssets(e) && fillPlaces(droppedAssets(e, useLibrary.getState().assets), id)) { e.preventDefault(); e.stopPropagation() } }}>
      {children}
      <button type="button" aria-label={`Add your video or picture: ${slot.hint}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => choosePlace(id)} className="absolute left-1/2 h-[30%] w-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl transition-colors hover:bg-white/20" style={{ top: `${(slot.y ?? 0.5) * 100}%` }} />
    </div>
  )
}

function Handle({ o, item, box, w, h, selected, locked }: { /** As it is at the playhead. */ o: VideoOverlay; /** As it is kept. */ item: VideoOverlay; box: Box; w: number; h: number; selected: boolean; locked: boolean }) {
  const ratio = box.h / box.w, moves = !!item.stops?.length, place = (p: Partial<Place>) => preview(withPlace(useVideo.getState().doc, o.id, p))
  const drag = (grip: Grip) => (e: React.PointerEvent) => {
    useVideo.setState({ selected: { type: 'overlay', id: o.id } })
    if (locked) { e.stopPropagation(); return }
    follow(e, (at, from, frame) => {
      const mid = { x: o.x * frame.width, y: o.y * frame.height }
      if (grip === 'move') {
        let x = clamp(o.x + (at.x - from.x) / frame.width, -0.2, 1.2), y = clamp(o.y + (at.y - from.y) / frame.height, -0.2, 1.2)
        const sx = Math.abs(x - 0.5) < SNAP, sy = Math.abs(y - 0.5) < SNAP
        if (sx) x = 0.5
        if (sy) y = 0.5
        useGuides.setState({ x: sx, y: sy })
        place({ x, y })
      } else if (grip === 'rotate') {
        const deg = (Math.atan2(at.y - mid.y, at.x - mid.x) * 180) / Math.PI + 90
        const near = Math.round(deg / 45) * 45, angle = Math.abs(deg - near) < 4 ? near : Math.round(deg)
        const to = ((angle + 540) % 360) - 180
        // Something that turned around more than once goes on from there.
        place({ angle: moves ? to + Math.round(((o.angle ?? 0) - to) / 360) * 360 : to })
      } else if (grip === 'corner') {
        const k = clamp(Math.hypot(at.x - mid.x, at.y - mid.y) / Math.max(1, Math.hypot(from.x - mid.x, from.y - mid.y)), 0.03 / o.width, 3 / o.width)
        if (moves) place({ size: (o.width / item.width) * k })
        else showOverlay(o.id, { width: o.width * k, ...(o.kind === 'text' ? { fontSize: Math.max(8, (o.fontSize ?? 60) * k) } : {}) })
      } else {
        // Side grips work along the item's own axes, so they feel right when it is turned.
        const a = ((o.angle ?? 0) * Math.PI) / 180, dx = at.x - from.x, dy = at.y - from.y
        const out = { e: dx * Math.cos(a) + dy * Math.sin(a), w: -dx * Math.cos(a) - dy * Math.sin(a), s: dy * Math.cos(a) - dx * Math.sin(a), n: -dy * Math.cos(a) + dx * Math.sin(a) }[grip]
        const wide = o.width * frame.width, tall = wide * ratio
        if (grip === 'e' || grip === 'w') { const next = Math.max(8, wide + out * 2); showOverlay(o.id, { width: (item.width * next) / wide, ...(o.kind === 'shape' ? { ratio: tall / next } : {}) }) }
        else showOverlay(o.id, { ratio: Math.max(4, tall + out * 2) / wide })
      }
    })
  }
  const dot = 'absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand bg-white touch-none'
  const sides: Grip[] = o.kind === 'text' ? ['w', 'e'] : o.kind === 'shape' ? ['w', 'e', 'n', 's'] : []
  const at: Record<string, string> = { w: 'left-0 top-1/2 cursor-ew-resize', e: 'left-full top-1/2 cursor-ew-resize', n: 'left-1/2 top-0 cursor-ns-resize', s: 'left-1/2 top-full cursor-ns-resize' }
  return (
    <div data-overlay={o.id} onPointerDown={drag('move')} onDoubleClick={() => document.getElementById('overlay-text')?.focus()}
      className={cx('absolute touch-none', locked ? 'cursor-default' : 'cursor-move', selected ? 'outline-2 outline-brand' : 'hover:outline-1 hover:outline-brand')}
      style={{ left: `${(box.x / w) * 100}%`, top: `${(box.y / h) * 100}%`, width: `${(box.w / w) * 100}%`, height: `${(box.h / h) * 100}%`, transform: o.angle ? `rotate(${o.angle}deg)` : undefined }}>
      {item.slot && !locked && <Place id={o.id} slot={item.slot} />}
      {selected && !locked && <>
        {['left-0 top-0 cursor-nwse-resize', 'left-full top-0 cursor-nesw-resize', 'left-0 top-full cursor-nesw-resize', 'left-full top-full cursor-nwse-resize'].map((c, i) => <span key={c} data-grip={`corner-${i}`} onPointerDown={drag('corner')} className={cx(dot, c)} />)}
        {sides.map((s) => <span key={s} data-grip={s} onPointerDown={drag(s)} className={cx(dot, 'size-3', at[s])} />)}
        <span data-grip="rotate" title="Rotate" onPointerDown={drag('rotate')} className="absolute left-1/2 top-full mt-4 grid size-6 -translate-x-1/2 cursor-grab touch-none place-items-center rounded-full border border-line bg-card shadow-sm"><RotateCw size={12} /></span>
      </>}
    </div>
  )
}

/** The selected main clip can be pulled around inside its frame, and scaled from a corner. */
function ClipGrip({ clip }: { clip: VideoClip }) {
  const show = (p: Partial<VideoClip>) => { const { doc } = useVideo.getState(); preview({ ...doc, clips: doc.clips.map((x) => (x.id === clip.id ? { ...x, ...p } : x)) }) }, place = (p: Partial<Place>) => preview(withPlace(useVideo.getState().doc, clip.id, p))
  const now = clipNow(clip, clockOf(useVideo.getState().doc, clip)), moves = !!clip.stops?.length
  const pan = (e: React.PointerEvent) => follow(e, (at, from, f) => {
    let x = (now.offsetX ?? 0) + (at.x - from.x) / f.width, y = (now.offsetY ?? 0) + (at.y - from.y) / f.height
    const sx = Math.abs(x) < SNAP, sy = Math.abs(y) < SNAP
    if (sx) x = 0
    if (sy) y = 0
    useGuides.setState({ x: sx, y: sy })
    place({ x: clamp(x, -1, 1), y: clamp(y, -1, 1) })
  })
  const zoom = (e: React.PointerEvent) => follow(e, (at, from, f) => {
    const far = (p: Point) => Math.max(20, Math.hypot(p.x - f.width / 2, p.y - f.height / 2))
    const k = far(at) / far(from)
    if (moves) place({ size: clamp(((now.zoom ?? 1) / (clip.zoom ?? 1)) * k, 0.1, 5) }); else show({ zoom: clamp((clip.zoom ?? 1) * k, 0.1, 5) })
  })
  return (
    <div data-clip-grip onPointerDown={pan} className="absolute inset-0 cursor-move touch-none outline-2 -outline-offset-2 outline-brand">
      <span data-grip="zoom" title="Drag to zoom" onPointerDown={zoom} className="absolute bottom-1.5 right-1.5 size-4 cursor-nwse-resize touch-none rounded-full border-2 border-brand bg-white" />
    </div>
  )
}

function Handles({ player }: { player: Player }) {
  const { doc, selected } = useVideo()
  const { time, playing } = usePlayback()
  const guides = useGuides()
  if (playing) return null
  const { width: w, height: h } = player.canvas
  const ctx = player.canvas.getContext('2d')!
  const t = Math.min(time, Math.max(0, player.length - 0.001))
  const shown = clipsAt(placeClips(doc.clips), t), clip = selected?.type === 'clip' ? shown.find((p) => p.clip.id === selected.id)?.clip : undefined, open = shown.at(-1)?.clip
  const items = stack(doc).filter((o) => t >= o.start && t < o.end)
  return (
    <div data-frame className="absolute inset-0">
      {open?.slot && <Place id={open.id} slot={open.slot} />}
      {clip && clip.kind !== 'color' && <ClipGrip clip={clip} />}
      {items.map((item) => [item, overlayNow(item, overlayClock(item, t))] as const).map(([item, o]) => <Handle key={o.id} o={o} item={item} w={w} h={h} box={overlayBox(ctx, o, w, h, player.picture(o), t)} selected={selected?.id === o.id} locked={isLocked(doc, o)} />)}
      {guides.x && <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-danger" />}
      {guides.y && <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-danger" />}
    </div>
  )
}

const keep = (p: Player | null) => setPlayer(p)
/** Takes a colour from the clip that is being keyed. The clip is shown as it was filmed meanwhile. */
function Picker({ player }: { player: Player }) {
  const pick = usePick(), { doc } = useVideo(), item = pick.id ? doc.clips.find((c) => c.id === pick.id) ?? doc.overlays.find((o) => o.id === pick.id) : undefined
  useEffect(() => {
    if (!item) return
    player.pause()
    const t = momentOf(item)
    if (Math.abs(usePlayback.getState().time - t) > 0.001) player.seek(t)
    const plain = <T extends { id: string }>(l: T[]) => l.map((x) => (x.id === item.id ? { ...x, key: undefined } : x))
    player.setDoc({ ...doc, clips: plain(doc.clips), overlays: plain(doc.overlays) })
    return () => player.setDoc(useVideo.getState().doc)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick.id, player])
  if (!item || !('done' in pick)) return null
  return <button type="button" autoFocus aria-label="Click the colour to take out" className="absolute inset-0 z-10 cursor-crosshair outline-2 outline-brand" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), c = colorAt(item.id, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (c) pick.done(c); stopPicking() }} />
}

export function EditorPreview() {
  const { doc, width, height } = useVideo()
  return <VideoCanvas editing doc={doc} width={width} height={height} onPlayer={keep}>{(p) => <><Handles player={p} /><Picker player={p} /></>}</VideoCanvas>
}

/** Plays a shared video without any editing. */
export function VideoViewer({ doc, width, height, onPlayer }: { doc: VideoDoc; width: number; height: number; onPlayer?: (p: Player | null) => void }) {
  const [player, setP] = useState<Player | null>(null)
  const time = usePlayback((s) => s.time)
  const length = duration(doc)
  // The same function every time: a new one would build the player again.
  const tell = useRef(onPlayer)
  tell.current = onPlayer
  const ready = useCallback((p: Player | null) => { setP(p); tell.current?.(p) }, [])
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className="grid h-[66dvh] w-full"><VideoCanvas doc={doc} width={width} height={height} onPlayer={ready} /></div>
      <div className="flex w-full max-w-xl items-center gap-3 rounded-xl bg-card p-2 shadow-sm"><Transport player={player} length={length} /><input type="range" aria-label="Position" min={0} max={length} step={0.01} value={time} style={{ '--fill': `${length ? (time / length) * 100 : 0}%` } as React.CSSProperties} onChange={(e) => player?.seek(Number(e.target.value))} /><MuteButton player={player} /></div>
    </div>
  )
}
