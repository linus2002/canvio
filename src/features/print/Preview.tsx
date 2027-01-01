import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, IconButton, Segmented, Slider, Toggle } from '@/components/ui'
import { renderPage } from '@/editor/canvas/render'
import { sizeOf } from '@/editor/pages/layout'
import type { PageDoc, PrintSpec } from '@/types'
import { cx, errorMessage } from '@/utils'
import { Spinner } from './Check'
import { ColorWorker, profileName } from './color'
import { boxFaces, panelsOf, readerSpreads } from './geometry'
import { paperOf } from './products'
import type { Area } from './setup'
import { bleedPx } from './units'

/* The pages as they come out of the press, and a simulation of the finished piece. Every picture is drawn from the real page. */

type View = 'page' | 'all' | 'piece'
type Show = 'bleed' | 'trim' | 'safe'
interface Shot { url: string; outside: number }

/** Draws pages one after another and keeps them until something changes. */
function useShots(pages: PageDoc[], base: { width: number; height: number }, print: PrintSpec, wanted: number[], inks: boolean, mark: boolean): { shots: Map<number, Shot>; failed: string | null } {
  const key = [pages, base, inks, mark] as const, kept = useRef<{ key: readonly unknown[]; shots: Map<number, Shot> }>({ key: [], shots: new Map() }), [, redraw] = useState(0), [failed, setFailed] = useState<string | null>(null)
  if (key.some((v, i) => v !== kept.current.key[i])) { for (const s of kept.current.shots.values()) URL.revokeObjectURL(s.url); kept.current = { key, shots: new Map() } }
  const store = kept.current, list = wanted.join()
  useEffect(() => {
    let off = false, worker: ColorWorker | null = null
    void (async () => {
      try {
        for (const i of list.split(',').filter(Boolean).map(Number)) {
          if (off || store.shots.has(i) || !pages[i]) continue
          const s = sizeOf(pages[i], base), b = bleedPx(print), side = Math.max(s.width, s.height) + b * 2
          const c = await renderPage(pages[i], s.width, s.height, Math.min(1, (wanted.length > 8 ? 500 : 1100) / side), false, { bleed: b, keep: true })
          if (off) return
          let outside = 0
          if (inks) { if (!worker) { worker = new ColorWorker(); await worker.start(print.color) } outside = await worker.proof(c, mark) }
          const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok))
          c.width = 0
          if (off || !blob) return
          store.shots.set(i, { url: URL.createObjectURL(blob), outside })
          setFailed(null)
          redraw((n) => n + 1)
        }
      } catch (e) { if (!off) setFailed(errorMessage(e)) } finally { worker?.close() }
    })()
    return () => { off = true; worker?.close() }
  }, [store, list])
  useEffect(() => () => { for (const s of kept.current.shots.values()) URL.revokeObjectURL(s.url); kept.current = { key: [], shots: new Map() } }, [])
  return { shots: store.shots, failed }
}

/** A part of a page, in millimetres from the corner of the cut. */
function Crop({ shot, paper, bleed, area, style, className, label, children }: { shot?: Shot; paper: { w: number; h: number }; bleed: number; area: Area; style?: CSSProperties; className?: string; label?: string; children?: ReactNode }) {
  return (
    <div className={cx('paper relative overflow-hidden bg-white', className)} style={{ aspectRatio: `${area.w} / ${area.h}`, ...style }}>
      {shot && <img src={shot.url} alt={label ?? ''} draggable={false} className="absolute max-w-none select-none" style={{ width: `${((paper.w + bleed * 2) / area.w) * 100}%`, height: `${((paper.h + bleed * 2) / area.h) * 100}%`, left: `${(-(area.x + bleed) / area.w) * 100}%`, top: `${(-(area.y + bleed) / area.h) * 100}%` }} />}
      {children}
    </div>
  )
}

export function Preview({ pages, base, print }: { pages: PageDoc[]; base: { width: number; height: number }; print: PrintSpec }) {
  const order = pages.flatMap((p, i) => (p.hidden ? [] : [i])), paper = paperOf(base, print)
  const piece = print.look === 'sides' && order.length > 1 ? 'Front and back' : print.look === 'folded' && print.folds.length ? 'Folded' : print.look === 'booklet' && order.length > 1 ? 'Open booklet' : print.look === 'cover' ? 'Book' : print.look === 'box' && print.box ? 'Box' : null
  const [view, setView] = useState<View>('page'), [show, setShow] = useState<Show>('trim'), [at, setAt] = useState(0), [spread, setSpread] = useState(0), [inks, setInks] = useState(print.color.mode === 'cmyk'), [mark, setMark] = useState(false)
  const n = Math.min(at, Math.max(0, order.length - 1)), spreads = readerSpreads(order.length), s = Math.min(spread, spreads.length - 1)
  const wanted = view === 'all' ? order : view === 'page' ? [order[n]] : print.look === 'booklet' ? spreads[s].flatMap((x) => (x === null ? [] : [order[x]])) : order.slice(0, 2)
  const { shots, failed } = useShots(pages, base, print, wanted.filter((x) => x !== undefined), inks, inks && mark), own = { paper, bleed: print.bleed }
  const outside = Math.max(0, ...wanted.map((i) => shots.get(i)?.outside ?? 0)), waiting = wanted.some((i) => !shots.has(i))
  if (!order.length) return <p className="text-[13px] text-soft">Every page is hidden, so there is nothing to show.</p>
  const full = { x: 0, y: 0, w: paper.w, h: paper.h }, withBleed = { x: -print.bleed, y: -print.bleed, w: paper.w + print.bleed * 2, h: paper.h + print.bleed * 2 }
  const turner = (i: number, count: number, set: (n: number) => void, text: string) => count > 1 && <div className="flex items-center justify-center gap-2 text-[13px]"><IconButton icon={ChevronLeft} label="Previous" disabled={i === 0} onClick={() => set(i - 1)} /><span aria-live="polite">{text}</span><IconButton icon={ChevronRight} label="Next" disabled={i === count - 1} onClick={() => set(i + 1)} /></div>
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="What to preview" value={view} onChange={setView} options={[{ value: 'page' as View, label: 'One page' }, ...(order.length > 1 ? [{ value: 'all' as View, label: 'All pages' }] : []), ...(piece ? [{ value: 'piece' as View, label: piece }] : [])]} />
        {view !== 'piece' && <Segmented label="Edge" value={show} onChange={setShow} options={[{ value: 'trim', label: 'After the cut' }, ...(print.bleed ? [{ value: 'bleed' as Show, label: 'With bleed' }] : []), { value: 'safe', label: 'Safe area' }]} />}
      </div>
      <div className="relative min-h-72 rounded-xl bg-stage p-5" data-view={view} data-ready={!waiting || undefined}>
        {view === 'page' && <div className="flex justify-center">{(() => { const area = show === 'bleed' ? withBleed : full, wide = Math.min(560, (380 * area.w) / area.h); return <Crop shot={shots.get(order[n])} {...own} area={area} label={`Page ${order[n] + 1}`} className="shadow-lg" style={{ width: `min(100%, ${wide}px)` }}><Edges show={show} print={print} area={area} paper={paper} /></Crop> })()}</div>}
        {view === 'all' && <ul className="grid max-h-96 grid-cols-2 gap-4 overflow-y-auto sm:grid-cols-4">{order.map((i) => <li key={i} className="text-center text-xs text-soft"><Crop shot={shots.get(i)} {...own} area={show === 'bleed' ? withBleed : full} label={`Page ${i + 1}`} className="mb-1.5 shadow"><Edges show={show} print={print} area={show === 'bleed' ? withBleed : full} paper={paper} /></Crop>{pages[i].name || `Page ${i + 1}`}</li>)}</ul>}
        {view === 'piece' && print.look === 'booklet' && <div className="flex justify-center">{(() => { const wide = Math.min(290, (360 * paper.w) / paper.h); return <div className="flex" style={{ filter: 'drop-shadow(0 8px 16px rgb(0 0 0 / 0.25))' }}>{spreads[s].map((x, side) => x === null ? <div key={side} style={{ width: wide }} /> : <Crop key={side} shot={shots.get(order[x])} {...own} area={full} label={`Page ${x + 1}`} style={{ width: wide }}><span aria-hidden className={cx('absolute inset-y-0 w-1/5 from-black/25 to-transparent', side ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l')} /></Crop>)}</div> })()}</div>}
        {view === 'piece' && print.look !== 'booklet' && <Piece print={print} paper={paper} front={shots.get(order[0])} back={order[1] === undefined ? undefined : shots.get(order[1])} twoSided={order.length > 1} />}
        {waiting && !failed && <span role="status" className="absolute right-3 top-3 flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-xs text-soft"><Spinner size={13} />Drawing</span>}
      </div>
      {view === 'page' && turner(n, order.length, setAt, `Page ${n + 1} of ${order.length}`)}
      {view === 'piece' && print.look === 'booklet' && turner(s, spreads.length, setSpread, spreads[s].filter((x) => x !== null).map((x) => `Page ${x! + 1}`).join(' and '))}
      {failed && <p role="alert" className="rounded-lg bg-bad-tint px-3 py-2 text-[13px] text-danger">{failed}</p>}
      <div className="space-y-3">
        <Toggle label="Show printing colours" hint={`An estimate on your screen, for ${profileName(print.color)}. Only a printed proof is exact.`} checked={inks} onChange={setInks} />
        {inks && <Toggle label="Mark colours that change a lot" hint={mark && !waiting ? (outside > 0.0005 ? `Grey areas are brighter than ink can print, up to ${Math.max(1, Math.round(outside * 100))}% of a page` : 'All colours on these pages can be printed') : undefined} checked={mark} onChange={setMark} />}
      </div>
      {view === 'piece' && <p className="text-xs text-soft">This is a simulation of the finished piece, to check what ends up where. The download is always the flat artwork.</p>}
    </div>
  )
}

function Edges({ show, print, area, paper }: { show: Show; print: PrintSpec; area: Area; paper: { w: number; h: number } }) {
  const frame = (by: number): CSSProperties => ({ left: `${((by - area.x) / area.w) * 100}%`, top: `${((by - area.y) / area.h) * 100}%`, width: `${((paper.w - by * 2) / area.w) * 100}%`, height: `${((paper.h - by * 2) / area.h) * 100}%` })
  return <>{show === 'bleed' && <span aria-hidden className="absolute outline outline-1 outline-[#d22f27]" style={frame(0)} />}{show === 'safe' && <span aria-hidden className="absolute outline outline-[2000px] outline-black/35" style={frame(print.safe)} />}</>
}

/* The finished piece in space. Everything is laid out in millimetres times a scale. */

interface Look { print: PrintSpec; paper: { w: number; h: number }; front?: Shot; back?: Shot; twoSided: boolean }
function Piece({ print, paper, front, back, twoSided }: Look) {
  const flips = print.look === 'sides', [turn, setTurn] = useState(flips ? 0 : print.look === 'cover' ? 32 : -28), [tilt, setTilt] = useState(print.look === 'box' ? -18 : -8), [fold, setFold] = useState(55), held = useRef<{ x: number; y: number; turn: number; tilt: number } | null>(null)
  const box = print.look === 'box' && print.box, wide = box ? box.w + box.d : print.look === 'cover' ? (paper.w - print.spine) / 2 : paper.w, tall = box ? box.h + box.d * 0.6 : paper.h, k = Math.min(430 / wide, 300 / tall)
  const round = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180
  return (
    <div>
      <div role="img" aria-label="Simulation of the finished piece. Turn it with the sliders below, or drag it." className="flex h-80 cursor-grab touch-none items-center justify-center overflow-hidden active:cursor-grabbing" style={{ perspective: 1400 }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, y: e.clientY, turn, tilt } }}
        onPointerMove={(e) => { const h = held.current; if (h) { setTurn(round(h.turn + (e.clientX - h.x) * 0.5)); setTilt(Math.max(-60, Math.min(60, h.tilt - (e.clientY - h.y) * 0.4))) } }}
        onPointerUp={() => { held.current = null }} onPointerCancel={() => { held.current = null }}>
        <div className="motion-safe:transition-transform motion-safe:duration-150" style={{ transformStyle: 'preserve-3d', transform: `rotateX(${tilt}deg) rotateY(${turn}deg)` }}>
          {box ? <Solid k={k} {...box} faces={boxFaces(box).map((f) => ({ ...f, shot: front }))} paper={paper} bleed={print.bleed} />
            : print.look === 'cover' ? <Book k={k} print={print} paper={paper} front={front} />
              : print.look === 'folded' ? <Folded k={k} print={print} paper={paper} front={front} back={back} twoSided={twoSided} fold={fold} />
                : <Sheet k={k} area={{ x: 0, y: 0, ...paper }} other={{ x: 0, y: 0, ...paper }} paper={paper} bleed={print.bleed} front={front} back={back} />}
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Slider label="Turn" min={-180} max={180} value={Math.round(turn)} format={(v) => `${v}°`} onChange={setTurn} />
        {print.look === 'folded' ? <Slider label="Fold" min={0} max={170} value={fold} format={(v) => `${v}°`} onChange={setFold} /> : <Slider label="Tilt" min={-60} max={60} value={Math.round(tilt)} format={(v) => `${v}°`} onChange={setTilt} />}
      </div>
      {(flips || print.look === 'folded') && <div className="mt-3 flex justify-center"><Button size="sm" icon={RotateCw} onClick={() => setTurn((t) => round(t + 180))}>Turn over</Button></div>}
    </div>
  )
}

const HIDE: CSSProperties = { backfaceVisibility: 'hidden', position: 'absolute', inset: 0 }
/** Paper with something on both sides. */
function Sheet({ k, area, other, paper, bleed, front, back, children }: { k: number; area: Area; other: Area; paper: { w: number; h: number }; bleed: number; front?: Shot; back?: Shot; children?: ReactNode }) {
  return (
    <div style={{ width: area.w * k, height: area.h * k, position: 'relative', transformStyle: 'preserve-3d' }}>
      <Crop shot={front} paper={paper} bleed={bleed} area={area} style={HIDE} label="Front" className="shadow" />
      <Crop shot={back} paper={paper} bleed={bleed} area={other} style={{ ...HIDE, transform: 'rotateY(180deg)' }} label="Back" className="shadow" />
      {children}
    </div>
  )
}

/** Each part hangs on the edge of the one before it, like paper does. The widest or middle part stays still. */
function Folded({ k, print, paper, front, back, fold }: Look & { k: number; fold: number }) {
  const { axis, parts } = panelsOf(print, paper.w, paper.h), x = axis === 'x', mid = Math.floor((parts.length - 1) / 2)
  const area = (i: number): Area => (x ? { x: parts[i].at, y: 0, w: parts[i].size, h: paper.h } : { x: 0, y: parts[i].at, w: paper.w, h: parts[i].size })
  // The other side of the sheet is seen mirrored, so what is on its right is behind what is on the left here.
  const behind = (a: Area): Area => ({ ...a, x: paper.w - a.x - a.w })
  const sheet = (i: number, more?: ReactNode) => <Sheet k={k} area={area(i)} other={behind(area(i))} paper={paper} bleed={print.bleed} front={front} back={back}>{more}</Sheet>
  const arm = (i: number, step: 1 | -1, depth: number): ReactNode => {
    if (i < 0 || i >= parts.length) return null
    // Three parts fold over each other; more of them go back and forth.
    const zigzag = parts.length > 3 && depth % 2 === 1, angle = (zigzag ? -1 : 1) * Math.max(0, fold - (step < 0 && parts.length === 3 ? fold * 0.05 : 0))
    return <div style={{ position: 'absolute', transformStyle: 'preserve-3d', ...(x ? { top: 0, [step > 0 ? 'left' : 'right']: '100%', transformOrigin: step > 0 ? 'left center' : 'right center', transform: `rotateY(${step * angle}deg)` } : { left: 0, [step > 0 ? 'top' : 'bottom']: '100%', transformOrigin: step > 0 ? 'center top' : 'center bottom', transform: `rotateX(${-step * angle}deg)` }) }}>{sheet(i, arm(i + step, step, depth + 1))}</div>
  }
  return sheet(mid, <>{arm(mid - 1, -1, 0)}{arm(mid + 1, 1, 0)}</>)
}

interface Side extends Area { id: string; shot?: Shot; plain?: boolean }
const PLACE = (id: string, w: number, h: number, d: number): { w: number; h: number; move: string } => ({
  front: { w, h, move: `translateZ(${d / 2}px)` }, back: { w, h, move: `rotateY(180deg) translateZ(${d / 2}px)` },
  left: { w: d, h, move: `rotateY(-90deg) translateZ(${w / 2}px)` }, right: { w: d, h, move: `rotateY(90deg) translateZ(${w / 2}px)` },
  top: { w, h: d, move: `rotateX(90deg) translateZ(${h / 2}px)` }, bottom: { w, h: d, move: `rotateX(-90deg) translateZ(${h / 2}px)` },
}[id] ?? { w, h, move: '' })
function Solid({ k, w, h, d, faces, paper, bleed }: { k: number; w: number; h: number; d: number; faces: Side[]; paper: { w: number; h: number }; bleed: number }) {
  return (
    <div style={{ width: w * k, height: h * k, position: 'relative', transformStyle: 'preserve-3d' }}>
      {faces.map((f) => { const p = PLACE(f.id, w * k, h * k, d * k), style: CSSProperties = { position: 'absolute', width: p.w, height: p.h, left: (w * k - p.w) / 2, top: (h * k - p.h) / 2, transform: p.move, aspectRatio: 'auto', backfaceVisibility: 'hidden' }
        return f.plain ? <div key={f.id} aria-hidden style={{ ...style, background: 'repeating-linear-gradient(90deg, #fbf9f4 0 2px, #e9e4d8 2px 3px)' }} /> : <Crop key={f.id} shot={f.shot} paper={paper} bleed={bleed} area={f} style={style} label={f.id}><span aria-hidden className="absolute inset-0 bg-black" style={{ opacity: f.id === 'left' || f.id === 'right' ? 0.12 : f.id === 'bottom' ? 0.25 : 0 }} /></Crop> })}
    </div>
  )
}
function Book({ k, print, paper, front }: { k: number; print: PrintSpec; paper: { w: number; h: number }; front?: Shot }) {
  const side = (paper.w - print.spine) / 2, d = Math.max(print.spine, 1), h = paper.h
  return <Solid k={k} w={side} h={h} d={d} paper={paper} bleed={print.bleed} faces={[{ id: 'back', x: 0, y: 0, w: side, h, shot: front }, ...(print.spine ? [{ id: 'left', x: side, y: 0, w: print.spine, h, shot: front }] : []), { id: 'front', x: side + print.spine, y: 0, w: side, h, shot: front }, { id: 'right', x: 0, y: 0, w: d, h, plain: true }, { id: 'top', x: 0, y: 0, w: side, h: d, plain: true }, { id: 'bottom', x: 0, y: 0, w: side, h: d, plain: true }]} />
}
