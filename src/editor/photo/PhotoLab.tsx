import { Bandage, Brush, CircleDashed, Copy, Eraser, Eye, Hand, History, Lasso, LoaderCircle, Maximize, Minus, Paintbrush, Pentagon, Pipette, Plus, Redo2, Scaling, Scissors, Smile, Sparkles, SquareDashed, Stamp, Sun, Undo2, WandSparkles, Waves, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton, Segmented, Slider } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor, type PhotoBacking } from '@/editor/canvas/EditorController'
import { cutCanvas, keepCut, loadCut } from '@/editor/images/cut'
import { useAiProvider } from '@/features/ai/provider'
import { pickAssets } from '@/features/assets/workspace'
import { useAssetUrl } from '@/hooks'
import { assetUrl, createImageAsset, getAsset, isPicture, loadImageElement } from '@/services/assets'
import { useEditor } from '@/stores/editor'
import { addAssets, markUsed } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import type { AssetFile, PhotoVersion } from '@/types'
import { canvasToBlob, cx, errorMessage } from '@/utils'
import { release } from './jobs'
import { Lab, NAMES, isBrush, type ToolId } from './lab'
import { blank, share, type How, type Mask } from './masks'
import { SizeTab } from './SizeTab'
import { earlier, keepWork } from './kept'
import { versionsOf } from './versions'

export type LabTab = 'select' | 'background' | 'retouch' | 'size' | 'history'
type Icon = ComponentType<{ size?: number; className?: string }>
const TABS: [LabTab, string, Icon][] = [['select', 'Select', SquareDashed], ['background', 'Background', Scissors], ['retouch', 'Retouch', Bandage], ['size', 'Size', Scaling], ['history', 'History', History]]
const FIRST: Record<LabTab, ToolId> = { select: 'rect', background: 'erase', retouch: 'heal', size: 'hand', history: 'hand' }
const SELECT: [ToolId, Icon][] = [['rect', SquareDashed], ['ellipse', CircleDashed], ['lasso', Lasso], ['polygon', Pentagon], ['paint', Brush], ['colour', Pipette]]
const RETOUCH: [ToolId, Icon, string][] = [
  ['heal', Bandage, 'Paint over a spot. It is replaced with clean skin or surface from nearby.'], ['remove', Eraser, 'Paint over something that should go. The gap is filled from the rest of the photo.'], ['clone', Stamp, 'Click where to copy from, then paint. Hold Alt and click to choose another place.'], ['redeye', Eye, 'Paint over a red pupil.'],
  ['smooth', Waves, 'Evens out skin and keeps its edges and fine texture.'], ['wrinkles', Minus, 'Lifts fine dark lines and leaves the rest.'], ['teeth', Smile, 'Takes yellow out of teeth and brightens them a little.'], ['eyes', Sun, 'Gives eyes more light and contrast.'],
]
/** The brush strength each tool starts with, kept low where a little goes a long way. */
const START: Partial<Record<ToolId, number>> = { smooth: 60, wrinkles: 60, teeth: 60, eyes: 50 }

const Title = ({ children }: { children: ReactNode }) => <h3 className="text-[13px] font-medium">{children}</h3>
const Tool = ({ lab, id, icon: I }: { lab: Lab; id: ToolId; icon: Icon }) => {
  const on = lab.set.tool === id
  return <button type="button" aria-pressed={on} onClick={() => lab.setting({ tool: id, ...(START[id] ? { strength: START[id] } : isBrush(id) ? { strength: 100 } : {}) })} className={cx('flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[11px] leading-tight', on ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}><I size={16} /><span className="w-full text-center">{NAMES[id as 'rect']}</span></button>
}
const BrushSliders = ({ lab, strength = true }: { lab: Lab; strength?: boolean }) => <div className="space-y-3">
  <Slider typed label="Brush size" min={2} max={300} value={lab.set.size} onChange={(size) => lab.setting({ size })} />
  {strength && <Slider typed label="Strength" min={5} max={100} value={lab.set.strength} onChange={(s) => lab.setting({ strength: s })} />}
  <Slider typed label="Soft edge" min={0} max={100} value={lab.set.soft} onChange={(soft) => lab.setting({ soft })} />
</div>
function Edges({ lab, on }: { lab: Lab; on: 'keep' | 'sel' }) {
  const [px, setPx] = useState(4), off = !lab[on] || !!lab.busy, go = (how: 'feather' | 'grow' | 'smooth' | 'refine', n = px) => void lab.edge(on, how, n).catch((e) => toast(errorMessage(e), 'error'))
  return <div className="space-y-2.5">
    <Title>Edge</Title>
    <Button size="sm" className="w-full" icon={Sparkles} disabled={off} title="Fits the edge to hair, fur and fine detail in the photo" onClick={() => go('refine', 14)}>Refine hair and fine detail</Button>
    <Slider typed label="How far" min={1} max={40} value={px} onChange={setPx} />
    <div className="grid grid-cols-2 gap-1.5"><Button size="sm" disabled={off} onClick={() => go('feather')}>Soften</Button><Button size="sm" disabled={off} onClick={() => go('smooth')}>Smooth</Button><Button size="sm" disabled={off} onClick={() => go('grow')}>Expand</Button><Button size="sm" disabled={off} onClick={() => go('grow', -px)}>Shrink</Button></div>
  </div>
}

function SelectTab({ lab, done }: { lab: Lab; done: (adjust?: boolean) => void }) {
  const t = lab.set.tool, none = !lab.sel, busy = !!lab.busy
  const subject = async () => { const m = await lab.subject(); if (!m) return; if (share(m) < 0.003) return void toast('No clear subject was found in this photo'); lab.select(m, 'Select the subject') }
  const guard = (p: Promise<unknown>) => void p.catch((e) => toast(errorMessage(e), 'error'))
  return <div className="space-y-5">
    <Button size="sm" variant="primary" className="w-full" icon={WandSparkles} disabled={busy} onClick={() => guard(subject())}>Select the subject</Button>
    <div className="grid grid-cols-3 gap-1.5">{SELECT.map(([id, icon]) => <Tool key={id} lab={lab} id={id} icon={icon} />)}</div>
    <Segmented<How> label="What a new selection does" value={lab.set.how} onChange={(how) => lab.setting({ how })} options={[{ value: 'new', label: 'New' }, { value: 'add', label: 'Add' }, { value: 'subtract', label: 'Take away' }]} />
    {t === 'paint' && <BrushSliders lab={lab} strength={false} />}
    {t === 'colour' && <div className="space-y-3"><Slider typed label="How alike" min={1} max={60} value={lab.set.tolerance} onChange={(tolerance) => lab.setting({ tolerance })} /><label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={lab.set.joined} onChange={(e) => lab.setting({ joined: e.target.checked })} />Only what touches the spot</label></div>}
    {t === 'polygon' && <p className="text-xs text-soft">Click for each corner. Click the first one again, or press Enter, to close it.</p>}
    <div className="flex gap-1.5"><Button size="sm" className="flex-1" disabled={busy} onClick={() => lab.all()}>All</Button><Button size="sm" className="flex-1" disabled={none || busy} onClick={() => lab.flip()}>Invert</Button><Button size="sm" className="flex-1" disabled={none || busy} onClick={() => lab.setSel(null, 'Clear selection')}>Clear</Button></div>
    <Edges lab={lab} on="sel" />
    <div className="space-y-1.5">
      <Title>Use the selection</Title>
      {none && <p className="text-xs text-soft">Select a part of the photo first.</p>}
      <Button size="sm" className="w-full" disabled={none || busy} onClick={() => lab.keepSel(true)}>Keep only this</Button>
      <Button size="sm" className="w-full" disabled={none || busy} onClick={() => lab.keepSel(false)}>Hide this</Button>
      <Button size="sm" className="w-full" disabled={none || busy} onClick={() => guard(lab.mend(lab.sel!, 'fill', 'Remove and fill'))}>Remove and fill the gap</Button>
      <Button size="sm" className="w-full" icon={Copy} disabled={none || busy} onClick={() => { lab.toLayer(); toast('The layer is added when you are done') }}>Copy to a new layer</Button>
      <Button size="sm" className="w-full" disabled={none || busy} onClick={() => { lab.toLayer(); done(true) }}>Adjust only this</Button>
    </div>
  </div>
}

function BackgroundTab({ lab, done }: { lab: Lab; done: (adjust?: boolean) => void }) {
  const ai = useAiProvider(), busy = !!lab.busy, [tol, setTol] = useState(12), [none, setNone] = useState(false), b = lab.backing
  const guard = (p: Promise<unknown>) => void p.catch((e) => toast(errorMessage(e), 'error'))
  const remove = async () => { const m = await lab.subject(); if (!m) return; if (share(m) < 0.003) return void toast('No clear subject was found. Erase the background with the brush, or select it.'); lab.setKeep(m, 'Remove background') }
  const service = async () => {
    const m = await lab.task('Waiting for the AI service', async (signal): Promise<Mask> => {
      const bmp = await createImageBitmap(await ai!.removeBackground(await canvasToBlob(lab.picture(), 'image/jpeg', 0.92), signal)), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
      c.width = lab.mw; c.height = lab.mh; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
      const d = g.getImageData(0, 0, c.width, c.height).data, out = blank(c.width, c.height)
      for (let i = 0; i < out.d.length; i++) out.d[i] = d[i * 4 + 3]
      return out
    })
    if (m) lab.setKeep(m, 'Remove background with the AI service')
  }
  const plain = (v: number) => { setTol(v); setNone(lab.plainBackdrop(v) < 0.005) }
  const kind = (k: typeof b.type, name: string, pick: () => void) => <button key={k} type="button" aria-pressed={b.type === k} disabled={busy} onClick={pick} className={cx('h-8 rounded-lg border px-2 text-xs disabled:opacity-45', b.type === k ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{name}</button>
  return <div className="space-y-5">
    <div className="space-y-2">
      <Button size="sm" variant="primary" className="w-full" icon={WandSparkles} disabled={busy} onClick={() => guard(remove())}>Remove background</Button>
      <p className="text-xs text-soft">Done on this computer. Your photo is not sent anywhere.</p>
      {ai && <Button size="sm" className="w-full" icon={Zap} disabled={busy} onClick={() => guard(service())}>Use the connected AI service</Button>}
      <details className="text-[13px]"><summary className="cursor-pointer py-1 text-soft">For a plain backdrop</summary><div className="space-y-2 pt-2"><Slider label="How much to remove" min={1} max={40} value={tol} onChange={plain} /><Button size="sm" disabled={busy} onClick={() => plain(tol)}>Remove plain backdrop</Button>{none && <p className="text-xs text-soft">Nothing matched. Move the slider up.</p>}</div></details>
    </div>
    <div className="space-y-3">
      <Title>Correct it by hand</Title>
      <div className="grid grid-cols-2 gap-1.5"><Tool lab={lab} id="erase" icon={Eraser} /><Tool lab={lab} id="restore" icon={Paintbrush} /></div>
      <BrushSliders lab={lab} />
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={lab.ghost} onChange={(e) => { lab.ghost = e.target.checked; lab.setting({}) }} />Show what was removed</label>
      <Button size="sm" className="w-full" disabled={!lab.keep || busy} onClick={() => lab.setKeep(null, 'Bring everything back')}>Bring everything back</Button>
    </div>
    <Edges lab={lab} on="keep" />
    <div className="space-y-2.5">
      <Title>New background</Title>
      <div className="grid grid-cols-3 gap-1.5">
        {kind('none', 'None', () => lab.setBacking({ type: 'none' }))}{kind('color', 'Colour', () => lab.setBacking({ type: 'color', color: '#f2e6ff' }))}{kind('gradient', 'Gradient', () => lab.setBacking({ type: 'gradient', angle: 135, stops: [{ offset: 0, color: '#7100d6' }, { offset: 1, color: '#ff4fcb' }] }))}
        {kind('image', 'Photo', () => pickAssets({ title: 'Choose a background', accepts: isPicture, onPick: (l) => l[0] && lab.setBacking({ type: 'image', assetId: l[0].id }) }))}{kind('blur', 'Blurred', () => lab.setBacking({ type: 'blur', amount: 0.4 }))}
      </div>
      {(b.type === 'color' || b.type === 'gradient') && <div className="flex items-center justify-between text-[13px] text-soft">Change it<PaintButton label="Colour of the new background" value={b} onChange={(p) => p && lab.setBacking(p)} /></div>}
      {b.type === 'blur' && <Slider label="How blurred" min={5} max={100} value={Math.round(b.amount * 100)} onChange={(v) => lab.setBacking({ type: 'blur', amount: v / 100 })} />}
      {b.type !== 'none' && !lab.keep && <p className="text-xs text-soft">It shows once the old background is removed.</p>}
      <Button size="sm" className="w-full" disabled={!lab.keep || busy} title="Puts the old background on a layer of its own, with its own sliders and filters" onClick={() => { lab.oldBackground(); done(true) }}>Adjust the old background</Button>
    </div>
  </div>
}

const RetouchTab = ({ lab }: { lab: Lab }) => <div className="space-y-5">
  <div className="grid grid-cols-3 gap-1.5">{RETOUCH.map(([id, icon]) => <Tool key={id} lab={lab} id={id} icon={icon} />)}</div>
  <p className="text-xs text-soft">{RETOUCH.find(([id]) => id === lab.set.tool)?.[2]}</p>
  <BrushSliders lab={lab} strength={!['heal', 'remove'].includes(lab.set.tool)} />
  <p className="text-xs text-soft">Nothing changes until you paint over it.</p>
</div>

function Version({ v, first, onUse }: { v: PhotoVersion; first: boolean; onUse: () => void }) {
  const url = useAssetUrl(v.assetId)
  return <li className="flex items-center gap-2.5 rounded-lg border border-line p-1.5"><span className="check size-10 shrink-0 overflow-hidden rounded-md">{url && <img src={url} alt="" className="size-full object-cover" />}</span><span className="min-w-0 flex-1 text-xs"><span className="block truncate font-medium">{first ? 'Original photo' : `Before: ${v.name}`}</span><span className="text-soft">{new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></span><Button size="sm" onClick={onUse}>{first ? 'Revert' : 'Use'}</Button></li>
}
const HistoryTab = ({ lab, versions, onUse }: { lab: Lab; versions: PhotoVersion[]; onUse: (v: PhotoVersion) => void }) => <div className="space-y-5">
  <div className="space-y-1.5">
    <Title>This session</Title>
    <ol className="space-y-0.5">{['Opened', ...lab.steps.map((s) => s.name)].map((name, i) => <li key={i}><button type="button" aria-current={lab.at === i ? 'step' : undefined} disabled={!!lab.busy} onClick={() => lab.go(i)} className={cx('w-full truncate rounded-md px-2 py-1.5 text-left text-[13px]', lab.at === i ? 'bg-brand-tint font-medium text-brand-deep' : i > lab.at ? 'text-soft line-through hover:bg-ground' : 'hover:bg-ground')}>{name}</button></li>)}</ol>
  </div>
  <div className="space-y-2"><Title>Earlier versions</Title>{versions.length ? <ul className="space-y-1.5">{versions.map((v, i) => <Version key={v.at} v={v} first={i === versions.length - 1} onUse={() => onUse(v)} />)}</ul> : <p className="text-xs text-soft">This is the original photo. When you edit it, the original stays here.</p>}</div>
</div>

/** Words for a screen reader and for the corner of the photo. */
const say = (n: number) => `${Math.round(n * 100)}%`

function Bench({ lab, tab }: { lab: Lab; tab: LabTab }) {
  const ref = useRef<HTMLCanvasElement>(null), t = lab.set.tool, [space, setSpace] = useState(false)
  useEffect(() => lab.attach(ref.current!), [lab])
  useEffect(() => {
    const el = ref.current!, hands = new Map<number, { x: number; y: number }>()
    let pan = false, held = false
    const fail = (e: unknown) => toast(errorMessage(e), 'error')
    const down = (e: PointerEvent) => {
      el.focus({ preventScroll: true })
      hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId)
      // A second finger means moving and zooming; what the first one began is dropped.
      if (hands.size > 1) { lab.drop(); pan = true; return }
      pan = e.button === 1 || held || lab.set.tool === 'hand'
      if (!pan && e.button === 0) lab.down(lab.spot(e), e)
    }
    const move = (e: PointerEvent) => {
      const was = hands.get(e.pointerId)
      if (!was) return lab.point(lab.spot(e))
      const before = [...hands.values()].map((p) => ({ ...p }))
      hands.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (hands.size === 2) {
        const now = [...hands.values()], far = (l: { x: number; y: number }[]) => Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1, mid = (l: { x: number; y: number }[]) => ({ x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 }), r = el.getBoundingClientRect(), a = mid(before), b = mid(now)
        lab.pan(b.x - a.x, b.y - a.y); lab.zoom((lab.view.k * far(now)) / far(before), b.x - r.left, b.y - r.top)
      } else if (pan) lab.pan(e.clientX - was.x, e.clientY - was.y)
      else for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) lab.move(lab.spot(p))
    }
    const up = (e: PointerEvent) => { if (!hands.delete(e.pointerId)) return; if (!pan) void lab.up().catch(fail); if (!hands.size) pan = false }
    const off = (e: PointerEvent) => { hands.delete(e.pointerId); lab.drop() }
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) lab.zoom(lab.view.k * Math.exp(-e.deltaY / (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 90 : 400)), e.clientX - r.left, e.clientY - r.top); else lab.pan(e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY) }
    const leave = () => lab.point(null), twice = () => { if (lab.set.tool === 'polygon' && lab.drawing) lab.closeShape() }
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' && !/^(INPUT|BUTTON|TEXTAREA|SELECT|SUMMARY)$/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); held = e.type === 'keydown'; setSpace(held) } }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', off); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerleave', leave); el.addEventListener('dblclick', twice)
    addEventListener('keydown', key, true); addEventListener('keyup', key, true)
    return () => { removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', off); el.removeEventListener('wheel', wheel); el.removeEventListener('pointerleave', leave); el.removeEventListener('dblclick', twice) }
  }, [lab])
  return <div className="relative min-h-0 flex-1 overflow-hidden bg-stage">
    <canvas ref={ref} tabIndex={0} role="img" aria-label={`The photo. Tool: ${t === 'hand' ? 'Move' : NAMES[t]}`} data-testid="photo-bench" className="absolute inset-0 size-full touch-none outline-none" style={{ cursor: space || t === 'hand' ? 'grab' : isBrush(t) ? 'none' : 'crosshair' }} />
    <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line bg-card p-1 shadow-lift">
      <IconButton tip="none" icon={Hand} label="Move the photo" active={t === 'hand'} onClick={() => lab.setting({ tool: t === 'hand' ? FIRST[tab === 'history' ? 'select' : tab] : 'hand' })} />
      <IconButton tip="none" icon={Minus} label="Zoom out" onClick={() => lab.zoom(lab.view.k / 1.25)} />
      <button type="button" className="h-8 w-12 rounded-md text-xs tabular-nums hover:bg-ground" title="Show the photo at its real size" onClick={() => lab.zoom(1 / (devicePixelRatio || 1))}>{say(lab.view.k * (devicePixelRatio || 1))}</button>
      <IconButton tip="none" icon={Plus} label="Zoom in" onClick={() => lab.zoom(lab.view.k * 1.25)} />
      <IconButton tip="none" icon={Maximize} label="Fit the photo" onClick={() => lab.fit()} />
    </div>
    {lab.busy && <div role="status" className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-2.5 rounded-lg border border-line bg-card px-3 py-2 text-[13px] shadow-lift"><LoaderCircle size={15} className="animate-spin text-brand" />{lab.busy.name}{lab.busy.share !== undefined && <span className="tabular-nums text-soft">{say(lab.busy.share)}{lab.busy.left !== undefined && lab.busy.left > 5 ? `, about ${lab.busy.left < 55 ? `${Math.ceil(lab.busy.left / 5) * 5} seconds` : `${Math.ceil(lab.busy.left / 60)} min`} left` : ''}</span>}<Button size="sm" onClick={() => lab.cancel()}>Stop</Button></div>}
  </div>
}

interface Opened { id: string; asset: AssetFile; lab: Lab; cut?: string; edited: boolean; cell: boolean }
function Work({ o, start, onClose: closed }: { o: Opened; start: LabTab; onClose: () => void }) {
  const { lab, asset } = o, [tab, setTab] = useState(start), [saving, setSaving] = useState(false), root = useRef<HTMLDivElement>(null), versions = versionsOf(asset.id, o.cut)
  useSyncExternalStore(lab.subscribe, lab.snapshot)
  // What is not in the design yet is kept apart, in case this tab is closed by accident.
  const kept = useRef<((over: boolean) => void) | null>(null), onTab = useRef<LabTab>(start)
  useEffect(() => { onTab.current = tab }, [tab])
  useEffect(() => { const end = keepWork(lab, { design: useEditor.getState().designId!, object: o.id, asset: asset.id, cut: o.cut, name: asset.name }, () => onTab.current); kept.current = end; return () => end(false) }, [lab, o, asset])
  const onClose = () => { kept.current?.(true); closed() }
  const open = (t: LabTab) => { setTab(t); lab.setting({ tool: FIRST[t], strength: 100 }) }
  const leave = async () => { if (saving) return; if (lab.changed && !(await askConfirm({ title: 'Leave without these changes?', body: 'The photo in your design stays as it was before you opened it here.', confirmLabel: 'Leave', danger: true }))) return; onClose() }
  const done = async (adjust = false) => {
    if (lab.busy || saving) return
    if (!lab.changed) return onClose()
    setSaving(true)
    try {
      const name = asset.name.replace(/\.[^.]+$/, ''), before: PhotoVersion = { assetId: asset.id, cut: o.cut, name: [...new Set(lab.steps.slice(0, lab.at).filter((s) => s.blocks || s.frame || s.keep || s.backing).map((s) => s.name))].slice(0, 3).join(', ') || 'Edit', at: Date.now() }
      const mask = async (m: Mask, first: boolean) => { const c = lab.grey(m), a = await createImageAsset(await canvasToBlob(c), `${name} cut-out`, m.w, m.h, { hidden: true, role: 'cut', ...(first ? { before } : {}) }); addAssets([a]); keepCut(a.id, c); return a.id }
      // In a collage a photo has one fixed place, so what lies behind it becomes part of the picture.
      const flat = o.cell && lab.backing.type !== 'none', paint = flat ? lab.flat() : lab.picture()
      let assetId: string | undefined, cut: string | null | undefined
      if (lab.repainted || flat) {
        const type = (asset.mime === 'image/jpeg' || (asset.mime === 'image/webp' && !asset.alpha)) && !lab.seeThrough() ? 'image/jpeg' : 'image/png', a = await createImageAsset(await canvasToBlob(paint, type, 0.95), `${name} edited.${type === 'image/png' ? 'png' : 'jpg'}`, paint.width, paint.height, { hidden: true, before, ...(asset.origin ? { origin: asset.origin } : {}) })
        addAssets([a]); assetId = a.id
      }
      if (flat) cut = null
      else if (lab.recut) cut = lab.keep ? await mask(lab.keep, !assetId) : null
      let backing: PhotoBacking | null | undefined
      const b = lab.backing
      if (!flat && lab.rebacked) {
        if (b.type === 'none') backing = null
        else if (b.type === 'image') { backing = { assetId: b.assetId }; markUsed([b.assetId]) }
        else if (b.type === 'blur') { const c = await lab.blurred(b.amount, 1400), a = await createImageAsset(await canvasToBlob(c, 'image/jpeg', 0.9), `${name} background.jpg`, c.width, c.height, { hidden: true }); addAssets([a]); backing = { assetId: a.id } }
        else backing = { paint: b }
      }
      const layers: string[] = []
      for (const m of lab.layers) layers.push(await mask(m, false))
      const made = await editor().applyPhoto(o.id, { assetId, cut, backing, layers, ...(lab.reframed ? { lie: lab.lie } : {}) })
      if (!made) throw new Error('The photo is no longer on this page')
      if (adjust && made.length) { editor().select([made.at(-1)!]); useEditor.setState({ inspector: 'adjust', photoTab: 'adjust' }) } else editor().select([o.id])
      onClose()
    } catch (e) { toast(errorMessage(e), 'error'); setSaving(false) }
  }
  const revert = async (v: PhotoVersion) => {
    if (lab.changed && !(await askConfirm({ title: 'Go back to an earlier version?', body: 'The changes you made since opening the photo here are left out.', confirmLabel: 'Go back' }))) return
    if (await editor().applyPhoto(o.id, { assetId: v.assetId, cut: v.cut ?? null, ...(v === versions.at(-1) ? { backing: null } : {}) })) { toast('The earlier photo is back. Undo returns to your edit.'); onClose() } else toast('That version could not be opened', 'error')
  }
  useEffect(() => { if (import.meta.env.DEV) Object.assign(window, { __lab: lab }) }, [lab])
  const latest = useRef({ leave, done })
  useEffect(() => { latest.current = { leave, done } })
  useEffect(() => {
    const el = root.current!, before = document.activeElement as HTMLElement | null
    el.focus()
    const keys = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) && (e.target as HTMLInputElement).type !== 'range', mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      if (k === 'tab') { const all = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input, summary, canvas[tabindex]')].filter((x) => x.offsetParent), at = document.activeElement; if (!e.shiftKey && at === all.at(-1)) { e.preventDefault(); all[0]?.focus() } else if (e.shiftKey && (at === all[0] || at === el)) { e.preventDefault(); all.at(-1)?.focus() } }
      // The library and questions open on top and have keys of their own.
      if (e.target !== document.body && !(e.target instanceof Node && el.contains(e.target))) return
      const does = (fn: () => void) => { e.preventDefault(); fn() }
      // In a field, Escape takes back what was typed; the field sees to that.
      if (typing) return
      if (k === 'escape') return does(() => { if (lab.drawing) lab.drop(); else if (lab.busy) lab.cancel(); else if (lab.sel) lab.setSel(null, 'Clear selection'); else void latest.current.leave() })
      if (mod && k === 'z') does(() => (e.shiftKey ? lab.redo() : lab.undo()))
      else if (mod && k === 'y') does(() => lab.redo())
      else if (mod && k === 'a') does(() => lab.all())
      else if (mod && (k === '0' || k === '+' || k === '=' || k === '-')) does(() => (k === '0' ? lab.fit() : lab.zoom(lab.view.k * (k === '-' ? 0.8 : 1.25))))
      else if (k === 'enter' && lab.drawing) does(() => lab.closeShape())
      else if (k === '[' || k === ']') does(() => lab.setting({ size: Math.min(300, Math.max(2, Math.round(lab.set.size * (k === ']' ? 1.2 : 0.83)) + (k === ']' ? 1 : 0))) }))
    }
    // A button that turns itself off while it works lets go of the keyboard; its keys still belong here, not to the design behind.
    const lost = (e: KeyboardEvent) => { if (e.target === document.body) { keys(e); e.stopPropagation() } }, warn = (e: BeforeUnloadEvent) => { if (lab.changed) e.preventDefault() }
    el.addEventListener('keydown', keys); document.addEventListener('keydown', lost); addEventListener('beforeunload', warn)
    return () => { el.removeEventListener('keydown', keys); document.removeEventListener('keydown', lost); removeEventListener('beforeunload', warn); before?.focus?.() }
  }, [lab])
  // Comparing ends wherever the button is let go.
  useEffect(() => { const end = () => { if (lab.comparing) { lab.comparing = false; lab.draw() } }; addEventListener('pointerup', end); addEventListener('blur', end); return () => { removeEventListener('pointerup', end); removeEventListener('blur', end) } }, [lab])
  const look = (on: boolean) => { lab.comparing = on; lab.draw() }
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label="Photo workspace" tabIndex={-1} onKeyDown={(e) => e.stopPropagation()} className="fixed inset-0 z-50 flex flex-col bg-card outline-none">
      <header className="brand-bar flex h-14 shrink-0 items-center gap-1 px-2 sm:gap-1.5 sm:px-3">
        <span className="mr-auto min-w-0 truncate pl-1 text-sm font-medium">{asset.name}</span>
        <IconButton icon={Undo2} label="Undo" disabled={!lab.canUndo} onClick={() => lab.undo()} />
        <IconButton icon={Redo2} label="Redo" disabled={!lab.canRedo} onClick={() => lab.redo()} />
        <IconButton icon={Eye} label="Hold to see the photo as you opened it" disabled={!lab.changed} onPointerDown={() => look(true)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); look(true) } }} onKeyUp={() => look(false)} onBlur={() => look(false)} />
        <span aria-hidden className="mx-1 hidden h-5 w-px bg-white/40 sm:block" />
        <Button size="sm" className="hidden h-9 sm:inline-flex" onClick={() => void leave()}>Cancel</Button>
        <Button size="sm" variant="primary" className="h-9" disabled={saving || !!lab.busy} onClick={() => void done()}>{saving ? 'Saving' : 'Done'}</Button>
        <IconButton icon={X} label="Close the photo workspace" className="sm:hidden" onClick={() => void leave()} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <nav aria-label="Photo workspace" className="flex shrink-0 justify-around border-line bg-card p-1.5 max-md:border-t md:w-[84px] md:flex-col md:justify-start md:gap-1 md:border-r">
          {TABS.map(([id, name, I]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => open(id)} className={cx('flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px]', tab === id ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground hover:text-ink')}><I size={18} />{name}</button>)}
        </nav>
        <aside aria-label={TABS.find(([id]) => id === tab)![1]} className="thin-scroll shrink-0 overflow-y-auto border-line bg-card p-4 max-md:max-h-[38dvh] max-md:border-t md:w-[272px] md:border-r">
          {tab === 'select' && <SelectTab lab={lab} done={(a) => void done(a)} />}
          {tab === 'background' && <BackgroundTab lab={lab} done={(a) => void done(a)} />}
          {tab === 'retouch' && <RetouchTab lab={lab} />}
          {tab === 'size' && <SizeTab lab={lab} cell={o.cell} />}
          {tab === 'history' && <HistoryTab lab={lab} versions={versions} onUse={(v) => void revert(v)} />}
          {o.edited && <p className="mt-5 text-xs text-soft">The filter and sliders of this photo are not shown here. They are back when you are done.</p>}
          {lab.shrunk < 1 && <p className="mt-5 text-xs text-soft">This photo is very large. Retouching makes it {lab.w} × {lab.h} pixels.</p>}
        </aside>
        <Bench lab={lab} tab={tab} />
      </div>
    </div>
  )
}

/** Full-screen work on one photo of the design. The photo in the library is never changed. */
export default function PhotoLab({ start, onClose }: { start: LabTab; onClose: () => void }) {
  const [o, setO] = useState<Opened | null>(null), [id] = useState(() => useEditor.getState().selection?.ids[0]), close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    let live = true, lab: Lab | undefined
    void (async () => {
      const obj = id ? editor().find(id) : undefined, asset = obj?.assetId ? await getAsset(obj.assetId) : undefined
      if (!obj || !asset || obj.locked) throw new Error(obj?.locked ? 'This photo is locked' : 'This photo is not in your library any more')
      const img = await loadImageElement((await assetUrl(asset.id))!), cut = obj.cut?.assetId
      let keep: Mask | null = null
      if (cut && (await loadCut(cut))) { const c = cutCanvas(cut)!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; keep = blank(c.width, c.height); for (let i = 0; i < keep.d.length; i++) keep.d[i] = d[i * 4] }
      if (!live) return
      lab = new Lab(img, keep)
      lab.setting({ tool: FIRST[start] })
      const before = await earlier(useEditor.getState().designId!, id!, asset.id, cut).catch(() => undefined)
      if (!live) return lab.close()
      if (before) { lab.carryOn(before); toast('Your unfinished work on this photo is back. Undo takes it away.') }
      const a = obj.adjust
      setO({ id: id!, asset, lab, cut, cell: !!obj.cell, edited: (!!obj.filterPreset && obj.filterPreset !== 'none') || (!!a && Object.values(a).some((v) => typeof v === 'number' && v !== 0)) })
    })().catch((e) => { if (live) { toast(errorMessage(e), 'error'); close.current() } })
    return () => { live = false; lab?.close(); release() }
  }, [id, start])
  return createPortal(o ? <Work o={o} start={start} onClose={onClose} /> : <div role="status" aria-label="Opening the photo" className="fixed inset-0 z-50 grid place-items-center bg-card"><LoaderCircle className="animate-spin text-brand" /></div>, document.body)
}
