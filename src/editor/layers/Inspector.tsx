import { pageName } from '@/editor/pages/layout'
import {
  ChartNoAxesGantt, CopyPlus, Diamond, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Play, Plus, Trash2, X,
} from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton, NumberField, Segmented, Slider, Toggle, type IconType } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { BackgroundPanel } from '@/editor/background/BackgroundPanel'
import { editor } from '@/editor/canvas/EditorController'
import { CHART_KINDS } from '@/editor/elements/charts'
import { parseRows } from '@/editor/elements/chartData'
import { FILTER_PRESETS, NEUTRAL } from '@/editor/images/AdjustFilter'
import { PageSettings, PageTiming } from '@/editor/pages/PageSettings'
import { TEXT_EFFECTS } from '@/editor/text/textTools'
import { EASINGS, EFFECTS, LOOPS } from '@/features/animation/engine'
import { CommentsPanel } from '@/features/collaboration/CommentsPanel'
import { useAssetUrl } from '@/hooks'
import { currentPage, useEditor, type InspectorId, type SelectionInfo } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { ChartSpec, Easing, ElementAnimation, ImageAdjustments, Keyframe, LoopAnimation, PageDoc } from '@/types'
import { cx } from '@/utils'
import { normalizeHex, parseColor, withAlpha } from '@/utils/color'
import InteractInspector from '@/features/interactive/InteractInspector'
import { PrintPanel } from '@/features/print/PrintPanel'
import { DECIMALS, STEPS, pageToUnit, unitToPage } from '@/features/print/units'
import { LayersPanel } from './LayersPanel'

const Hint = ({ children }: { children: string }) => <p className="py-6 text-center text-[13px] text-soft">{children}</p>
const Label = ({ children }: { children: string }) => <h3 className="mb-2 text-[13px] font-medium">{children}</h3>

function Position({ s }: { s: SelectionInfo }) {
  const ed = editor(), board = useEditor((x) => x.kind === 'whiteboard'), print = useEditor((x) => x.base.print), several = s.kind === 'multi' || s.ids.length > 1
  const row = (list: [IconType, string, () => void][]) => <div className="grid grid-cols-6 gap-1">{list.map(([I, l, fn]) => <IconButton key={l} icon={I} label={l} className="w-full" onClick={fn} />)}</div>
  return (
    <div className="space-y-6">
      {(several || !board) && <section><Label>{several ? 'Align to each other' : 'Align to page'}</Label>
        {row([[AlignStartVertical, 'Left', () => ed.align('left')], [AlignCenterVertical, 'Centre', () => ed.align('center')], [AlignEndVertical, 'Right', () => ed.align('right')], [AlignStartHorizontal, 'Top', () => ed.align('top')], [AlignCenterHorizontal, 'Middle', () => ed.align('middle')], [AlignEndHorizontal, 'Bottom', () => ed.align('bottom')]])}
        {s.ids.length > 2 && <div className="mt-2 grid grid-cols-2 gap-2"><Button size="sm" icon={AlignHorizontalSpaceBetween} onClick={() => ed.distribute('x')}>Space across</Button><Button size="sm" icon={AlignVerticalSpaceBetween} onClick={() => ed.distribute('y')}>Space down</Button></div>}
      </section>}
      <section><Label>Order</Label><div className="grid grid-cols-2 gap-2"><Button size="sm" icon={ArrowUp} onClick={() => ed.arrange('forward')}>Forward</Button><Button size="sm" icon={ArrowDown} onClick={() => ed.arrange('backward')}>Backward</Button><Button size="sm" icon={ArrowUpToLine} onClick={() => ed.arrange('front')}>To front</Button><Button size="sm" icon={ArrowDownToLine} onClick={() => ed.arrange('back')}>To back</Button></div></section>
      <section><Label>Size and position</Label>
        <div className="grid grid-cols-2 gap-2.5">
          {(['width', 'height', 'left', 'top'] as const).map((k) => <NumberField key={k} label={k[0].toUpperCase() + k.slice(1)} {...(k === 'width' || k === 'height' ? { min: print ? pageToUnit(1, print) : 1 } : {})} {...(print ? { value: pageToUnit(s[k], print), digits: DECIMALS[print.unit], step: STEPS[print.unit], suffix: print.unit } : { value: s[k] })} onCommit={(v) => ed.transform({ [k]: print ? unitToPage(v, print) : v })} />)}
          <NumberField label="Rotation" value={s.angle} min={-360} max={360} suffix="°" onCommit={(angle) => ed.transform({ angle })} />
        </div>
      </section>
    </div>
  )
}

function ShadowTools({ s }: { s: SelectionInfo }) {
  const ed = editor()
  const page = useEditor((x) => Math.min(x.width, x.height))
  // Shadows on letters are sized by the letters, the rest by the page.
  const k = s.text ? s.text.fontSize / 60 : page / 1000
  const sh = s.shadow
  const set = (p: Partial<NonNullable<SelectionInfo['shadow']>>) => ed.setShadow({ color: 'rgba(22,33,29,0.35)', blur: (s.text ? 6 : 20) * k, x: 0, y: (s.text ? 4 : 8) * k, ...sh, ...p })
  const reach = (s.text ? 40 : 60) * k, step = Math.max(0.1, Math.round(k * 5) / 10)
  return (
    <section className="space-y-4">
      <Toggle label="Drop shadow" checked={!!sh} onChange={(on) => (on ? set({}) : ed.setShadow(null))} />
      {sh && <>
        <Slider label="Blur" min={0} max={100 * k} step={step} value={sh.blur} onChange={(blur) => set({ blur })} />
        <Slider label="Across" min={-reach} max={reach} step={step} value={sh.x} onChange={(x) => set({ x })} />
        <Slider label="Down" min={-reach} max={reach} step={step} value={sh.y} onChange={(y) => set({ y })} />
        {s.text?.effect === 'neon'
          ? <p className="text-xs text-soft">The glow follows the text colour.</p>
          : <><Slider label="Strength" min={0.05} max={1} step={0.05} value={parseColor(sh.color)?.a ?? 1} format={(v) => `${Math.round(v * 100)}%`} onChange={(a) => set({ color: withAlpha(sh.color, a) })} />
            <div className="flex items-center justify-between text-[13px]">Shadow colour<PaintButton solidOnly label="Shadow colour" value={{ type: 'color', color: normalizeHex(sh.color) ?? '#16211d' }} onChange={(p) => p?.type === 'color' && set({ color: withAlpha(p.color, parseColor(sh.color)?.a ?? 1) })} /></div></>}
      </>}
    </section>
  )
}

function TextEffects({ s }: { s: SelectionInfo }) {
  const ed = editor(), t = s.text!
  const max = Math.max(1, Math.round(t.fontSize * 2.5) / 10)
  return <>
    <section><Label>Text style</Label><div className="grid grid-cols-3 gap-2">{TEXT_EFFECTS.map((e) => <button key={e.id} type="button" aria-pressed={t.effect === e.id} onClick={() => ed.setTextOption({ effect: e.id })} className={cx('paper tile rounded-lg border py-2 text-center text-xs', t.effect === e.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="block text-2xl font-bold leading-tight" style={PREVIEW[e.id]}>Ag</span>{e.name}</button>)}</div></section>
    <section><Slider label="Curve" min={-100} max={100} value={t.curve} resetTo={0} onChange={(curve) => void ed.setText({ curve })} /><p className="text-xs text-soft">Right arches the text up, left bends it down.</p></section>
    <section className="space-y-3">
      <Slider label="Outline" min={0} max={max} step={0.1} value={Math.min(max, s.strokeWidth)} onChange={(width) => ed.setStroke({ width })} />
      {s.strokeWidth > 0 && t.effect !== 'hollow' && <div className="flex items-center justify-between text-[13px]">Outline colour<PaintButton solidOnly label="Outline colour" value={{ type: 'color', color: s.stroke ?? '#16211d' }} onChange={(p) => p?.type === 'color' && ed.setStroke({ color: p.color })} /></div>}
    </section>
  </>
}

const Effects = ({ s }: { s: SelectionInfo }) => <div className="space-y-6">{s.text && <TextEffects s={s} />}<ShadowTools s={s} /></div>

const PREVIEW: Record<string, React.CSSProperties> = {
  shadow: { textShadow: '2px 2px 2px rgba(22,33,29,.35)' }, lift: { textShadow: '0 4px 9px rgba(22,33,29,.5)' }, outline: { WebkitTextStroke: '1px #16211d', color: '#fff' }, hollow: { WebkitTextStroke: '1px #16211d', color: 'transparent' },
  neon: { color: '#7100d6', textShadow: '0 0 8px #d28bff' }, block: { textShadow: '3px 3px 0 rgba(22,33,29,.3)' }, highlight: { background: '#ffd84d' },
}

const SLIDERS: [keyof ImageAdjustments, string, number][] = [
  ['brightness', 'Brightness', -1], ['contrast', 'Contrast', -1], ['saturation', 'Saturation', -1], ['exposure', 'Exposure', -1], ['temperature', 'Temperature', -1], ['tint', 'Tint', -1],
  ['highlights', 'Highlights', -1], ['shadows', 'Shadows', -1], ['grayscale', 'Grayscale', 0], ['sepia', 'Sepia', 0], ['sharpness', 'Sharpness', 0], ['blur', 'Blur', 0],
]

/** A CSS estimate for the small preset previews. The canvas uses the real filter. */
const cssFilter = (a: Partial<ImageAdjustments>) => `brightness(${1 + (a.exposure ?? 0) * 0.7 + (a.brightness ?? 0) * 0.5}) contrast(${1 + (a.contrast ?? 0)}) saturate(${1 + (a.saturation ?? 0)}) grayscale(${a.grayscale ?? 0}) sepia(${Math.max(a.sepia ?? 0, (a.temperature ?? 0) * 0.7, 0)}) hue-rotate(${(a.tint ?? 0) * 40 + Math.min(0, a.temperature ?? 0) * -30}deg)`

function Adjust({ s }: { s: SelectionInfo }) {
  const im = s.image!
  const url = useAssetUrl(im.assetId ?? undefined)
  const [tab, setTab] = useState<'filters' | 'adjust'>('filters')
  return (
    <div className="space-y-5">
      <Segmented label="Photo tools" value={tab} onChange={setTab} options={[{ value: 'filters', label: 'Filters' }, { value: 'adjust', label: 'Adjust' }]} />
      {tab === 'filters' ? (
        <div className="grid grid-cols-3 gap-2">{FILTER_PRESETS.map((f) => <button key={f.id} type="button" aria-pressed={im.preset === f.id} onClick={() => editor().setAdjust({ ...NEUTRAL, ...f.adjust }, f.id)} className="text-center text-xs"><span className={cx('mb-1 block aspect-square overflow-hidden rounded-lg bg-ground', im.preset === f.id && 'outline-2 outline-offset-2 outline-brand')}>{url && <img src={url} alt="" className="size-full object-cover" style={{ filter: cssFilter(f.adjust) }} />}</span>{f.name}</button>)}</div>
      ) : (
        <div className="space-y-3">
          {SLIDERS.map(([k, label, min]) => <Slider key={k} label={label} min={min * 100} max={100} value={Math.round(im.adjust[k] * 100)} resetTo={0} onChange={(v) => editor().setAdjust({ ...im.adjust, [k]: v / 100 })} />)}
          <Button className="w-full" onClick={() => editor().setAdjust(NEUTRAL, 'none')}>Reset all</Button>
        </div>
      )}
    </div>
  )
}

const seconds = (v: number) => `${v.toFixed(1)} s`
const Choice = <T extends string>({ value, options, onPick }: { value: T | null; options: { value: T; label: string }[]; onPick: (v: T) => void }) => (
  <div className="grid grid-cols-3 gap-2">{options.map((e) => <button key={e.value} type="button" aria-pressed={value === e.value} onClick={() => onPick(e.value)} className={cx('rounded-lg border py-2.5 text-[13px]', value === e.value ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{e.label}</button>)}</div>
)

function KeyframeTools({ s, page }: { s: SelectionInfo; page: PageDoc }) {
  const time = useEditor((x) => (x.playing ? null : x.time))
  const m = editor().motion, id = s.ids[0]
  const index = time === null ? -1 : s.keys.findIndex((k) => Math.abs(k.at - time) < 0.03)
  const k = s.keys[index]
  const put = (patch: Partial<Keyframe>) => m.patchKey(id, index, patch)
  const plain = s.kind === 'text' || s.kind === 'shape' || s.kind === 'line' || s.kind === 'drawing'
  return (
    <div className="space-y-4">
      <p className="text-xs text-soft">Add a keyframe, move the playhead, then move, turn or resize the element. The change is kept at that moment.</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {s.keys.map((x, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => m.seek(x.at)} className={cx('h-8 rounded-lg border px-2.5 text-[13px] tabular-nums', i === index ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{x.at.toFixed(2)} s</button>)}
        <Button size="sm" icon={Diamond} onClick={() => { useEditor.setState({ timeline: true }); m.addKey([id]) }}>Add keyframe</Button>
      </div>
      {k && <>
        <div className="grid grid-cols-2 gap-2.5">
          <NumberField label="Moment" value={k.at} min={0} max={page.duration} suffix="s" onCommit={(at) => { put({ at }); m.seek(at) }} />
          <NumberField label="Rotation" value={Math.round(k.angle)} min={-3600} max={3600} suffix="°" onCommit={(angle) => put({ angle })} />
          <NumberField label="Move across" value={Math.round(k.dx)} onCommit={(dx) => put({ dx })} />
          <NumberField label="Move down" value={Math.round(k.dy)} onCommit={(dy) => put({ dy })} />
        </div>
        <Slider label="Scale" min={1} max={400} value={Math.round(k.scale * 100)} resetTo={100} format={(v) => `${v}%`} onChange={(v) => put({ scale: v / 100 })} />
        <Slider label="Opacity" min={0} max={100} value={Math.round(k.opacity * 100)} resetTo={100} format={(v) => `${v}%`} onChange={(v) => put({ opacity: v / 100 })} />
        {plain && <div className="flex items-center justify-between text-[13px]">Colour at this moment<PaintButton solidOnly label="Keyframe colour" value={k.fill ? { type: 'color', color: k.fill } : s.fill} onChange={(p) => p?.type === 'color' && put({ fill: p.color })} /></div>}
        <label className="flex items-center justify-between gap-4 text-[13px]">Way to the next<select className="field w-40" value={k.ease} onChange={(e) => put({ ease: e.target.value as Easing })}>{EASINGS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-2"><Button size="sm" icon={CopyPlus} onClick={() => m.duplicateKey(id, index)}>Duplicate</Button><Button size="sm" icon={Trash2} onClick={() => m.removeKey(id, index)}>Delete</Button></div>
      </>}
    </div>
  )
}

function Animate({ s }: { s: SelectionInfo | null }) {
  const page = useEditor((x) => x.pages.find((p) => p.id === x.pageId))!
  const timeline = useEditor((x) => x.timeline)
  const [tab, setTab] = useState<'enter' | 'leave' | 'repeat' | 'keys'>('enter')
  const ed = editor(), m = ed.motion
  const board = useEditor((x) => x.kind === 'whiteboard')
  const timing = (a: ElementAnimation, put: (a: ElementAnimation) => void) => a.effect !== 'none' && <div className="mt-4 space-y-3">
    <Slider label="Starts after" min={0} max={page.duration} step={0.1} value={Math.min(a.delay, page.duration)} format={seconds} onChange={(delay) => put({ ...a, delay })} />
    <Slider label="Lasts" min={0.1} max={Math.max(3, a.duration)} step={0.1} value={a.duration} format={seconds} onChange={(duration) => put({ ...a, duration })} />
  </div>
  const enter = s?.animation ?? { effect: 'none' as const, delay: 0, duration: 0.6 }
  const leave = s?.exit ?? { effect: 'none' as const, delay: Math.max(0, Math.round((page.duration - 0.6) * 10) / 10), duration: 0.6 }
  const loop = s?.loop
  const setLeave = (exit: ElementAnimation) => m.set(s!.ids, { exit })
  const setLoop = (v: LoopAnimation | null) => m.set(s!.ids, { loop: v })
  return (
    <div className="space-y-6">
      {s?.nested ? <p className="text-[13px] text-soft">A group moves as one. Select the whole group to animate it, or ungroup it to animate its parts.</p> : s ? <>
        <Segmented label="Kind of animation" value={tab} onChange={setTab} options={[{ value: 'enter', label: 'Enter' }, { value: 'leave', label: 'Leave' }, { value: 'repeat', label: 'Repeat' }, { value: 'keys', label: 'Keys' }]} />
        {tab === 'enter' && <section><Label>How this element enters</Label><Choice value={enter.effect} options={EFFECTS} onPick={(effect) => ed.setAnimation({ ...enter, effect })} />{timing(enter, (a) => ed.setAnimation(a))}</section>}
        {tab === 'leave' && <section><Label>How this element leaves</Label><Choice value={leave.effect} options={EFFECTS} onPick={(effect) => setLeave({ ...leave, effect })} />{timing(leave, setLeave)}<p className="mt-3 text-xs text-soft">Shown in videos and GIFs. While presenting, elements stay until you go to the next page.</p></section>}
        {tab === 'repeat' && <section><Label>Movement that keeps going</Label><Choice<LoopAnimation['effect'] | 'none'> value={loop?.effect ?? 'none'} options={[{ value: 'none', label: 'None' }, ...LOOPS]} onPick={(v) => setLoop(v === 'none' ? null : { period: 2, delay: 0, ...loop, effect: v })} />
          {loop && <div className="mt-4 space-y-3"><Slider label="One round takes" min={0.3} max={10} step={0.1} value={loop.period} format={seconds} onChange={(period) => setLoop({ ...loop, period })} /><Slider label="Starts after" min={0} max={page.duration} step={0.1} value={Math.min(loop.delay, page.duration)} format={seconds} onChange={(delay) => setLoop({ ...loop, delay })} /></div>}</section>}
        {tab === 'keys' && (s.ids.length === 1 ? <KeyframeTools s={s} page={page} /> : <p className="text-[13px] text-soft">Select one element to edit its keyframes.</p>)}
      </> : <section><Label>Animate the whole page</Label><p className="mb-2 text-xs text-soft">Elements enter one after another, top to bottom.</p><Choice value={null} options={EFFECTS} onPick={(e) => ed.animatePage(e)} /></section>}
      <section className="border-t border-line pt-5"><Label>This page</Label><PageTiming page={page} /></section>
      <div className="space-y-2">
        <Button icon={Play} variant="soft" className="w-full" onClick={() => m.play()}>Play on the page</Button>
        {!timeline && !board && <Button icon={ChartNoAxesGantt} className="w-full" onClick={() => useEditor.setState({ timeline: true })}>Open the timeline</Button>}
      </div>
    </div>
  )
}

const PlotEditor = lazy(() => import('@/features/sheets/PlotEditor'))

function ChartEditor({ spec }: { spec: ChartSpec }) {
  const [draft, setDraft] = useState(spec)
  const put = (p: Partial<ChartSpec>) => { const next = { ...draft, ...p }; setDraft(next); void editor().setChart(next) }
  const single = draft.kind === 'progress', pair = draft.kind === 'compare'
  const [pasting, setPasting] = useState('')
  const [names, setNames] = [draft.series ?? ['First', 'Second'], (series: [string, string]) => put({ series })]
  const read = () => { const got = parseRows(pasting); if (!got.rows.length) return toast('No numbers were found. Put a name and a number on every line.', 'error'); put({ rows: got.rows, ...(got.series ? { series: got.series } : {}) }); setPasting('') }
  const rows = single ? draft.rows.slice(0, 1) : draft.rows
  const multi = draft.kind === 'pie' || draft.kind === 'donut'
  return (
    <div className="space-y-6">
      <section><Label>Type</Label><div className="grid grid-cols-3 gap-2">{CHART_KINDS.map((c) => <button key={c.value} type="button" aria-pressed={draft.kind === c.value} onClick={() => put({ kind: c.value, height: c.value === 'progress' ? 140 : Math.max(draft.height, 420) })} className={cx('rounded-lg border py-2 text-[13px]', draft.kind === c.value ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{c.label}</button>)}</div></section>
      <section><Label>Data</Label>
        {pair && <div className="mb-3 grid grid-cols-2 gap-1.5">{names.map((n, i) => <input key={i} aria-label={`Name of series ${i + 1}`} className="field h-9" value={n} onChange={(e) => setNames(i ? [names[0], e.target.value] : [e.target.value, names[1]])} />)}</div>}
        <div className="space-y-1.5">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input aria-label={`Label ${i + 1}`} className="field h-9 min-w-0" value={r.label} onChange={(e) => put({ rows: draft.rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <NumberField hideLabel label={`Value ${i + 1}`} value={r.value} min={0} className={pair ? 'w-16 shrink-0' : 'w-20 shrink-0'} onCommit={(value) => put({ rows: draft.rows.map((x, j) => (j === i ? { ...x, value } : x)) })} />
              {pair && <NumberField hideLabel label={`Second value ${i + 1}`} value={r.other ?? 0} min={0} className="w-16 shrink-0" onCommit={(other) => put({ rows: draft.rows.map((x, j) => (j === i ? { ...x, other } : x)) })} />}
              {!single && <IconButton icon={Trash2} size={14} tip="none" className="size-8" label={`Remove row ${i + 1}`} disabled={rows.length < 2} onClick={() => put({ rows: draft.rows.filter((_, j) => j !== i) })} />}
            </div>
          ))}
        </div>
        {!single && rows.length < 12 && <Button size="sm" icon={Plus} className="mt-2" onClick={() => put({ rows: [...draft.rows, { label: `Item ${rows.length + 1}`, value: 20, ...(pair ? { other: 15 } : {}) }] })}>Add row</Button>}
        {!single && <details className="mt-3 text-[13px]"><summary className="rounded text-brand-deep">Paste from a spreadsheet</summary><textarea aria-label="Data to paste" className="field mt-2 min-h-24 font-mono text-xs" placeholder={pair ? 'Spring, 34, 28\nSummer, 58, 44' : 'Spring, 34\nSummer, 58'} value={pasting} onChange={(e) => setPasting(e.target.value)} /><Button size="sm" className="mt-2" disabled={!pasting.trim()} onClick={read}>Use this data</Button></details>}
      </section>
      <section className="space-y-3"><Label>Look</Label><Toggle label="Show values" checked={draft.showValues} onChange={(showValues) => put({ showValues })} />
        <div className="flex items-center justify-between text-[13px]">{multi ? 'Slice colours' : pair ? 'Colours' : 'Colour'}<span className="flex">{draft.colors.slice(0, multi ? Math.min(6, rows.length) : pair ? 2 : 1).map((c, i) => <PaintButton key={i} solidOnly label={`Chart colour ${i + 1}`} value={{ type: 'color', color: c }} onChange={(p) => p?.type === 'color' && put({ colors: draft.colors.map((x, j) => (j === i ? p.color : x)) })} />)}</span></div>
        <div className="flex items-center justify-between text-[13px]">Text colour<PaintButton solidOnly label="Chart text colour" value={{ type: 'color', color: draft.textColor }} onChange={(p) => p?.type === 'color' && put({ textColor: p.color })} /></div>
      </section>
    </div>
  )
}

function Notes() {
  const page = currentPage()!
  return <><p className="mb-2 text-[13px] text-soft">Notes for {pageName(page, useEditor.getState().pages.indexOf(page))}. You see them while presenting; the audience does not.</p><textarea aria-label="Speaker notes" className="field min-h-64 resize-y" placeholder="What do you want to say here?" value={page.notes} onChange={(e) => editor().patchPage(page.id, { notes: e.target.value })} /></>
}

const TITLES: Record<InspectorId, string> = { layers: 'Layers', position: 'Position', effects: 'Effects', adjust: 'Edit photo', animate: 'Animate', chart: 'Chart', comments: 'Comments', notes: 'Speaker notes', background: 'Background', interact: 'Interact', print: 'Print', page: 'Page settings' }

export function Inspector() {
  const { inspector: id, selection: s, designId, pages, pageId, loading } = useEditor(useShallow((x) => ({ inspector: x.inspector, selection: x.selection, designId: x.designId, pages: x.pages, pageId: x.pageId, loading: x.loading })))
  const page = pages.find((p) => p.id === pageId)
  if (!id || !designId || !page || (loading && !pages.length)) return null
  const body = () => {
    switch (id) {
      case 'layers': return <LayersPanel />
      case 'background': return <BackgroundPanel />
      case 'page': return <PageSettings page={page} />
      case 'print': return <PrintPanel />
      case 'interact': return <InteractInspector />
      case 'position': return s ? <Position s={s} /> : <Hint>Select an element to place it precisely</Hint>
      case 'effects': return s ? <Effects s={s} /> : <Hint>Select an element to add an effect</Hint>
      case 'adjust': return s?.image ? <Adjust s={s} /> : <Hint>Select a photo to edit it</Hint>
      case 'animate': return <Animate s={s} />
      case 'chart': return s?.chart?.plot ? <Suspense><PlotEditor key={s.ids[0]} spec={s.chart} /></Suspense> : s?.chart ? <ChartEditor key={s.ids[0]} spec={s.chart} /> : <Hint>Select a chart to edit its data</Hint>
      case 'notes': return <Notes />
      case 'comments': return <CommentsPanel designId={designId} pages={pages} pageId={pageId} objectId={s?.ids.length === 1 ? s.ids[0] : undefined} objectName={s?.name} canMark manage={useLibrary.getState().designs.find((d) => d.id === designId)?.online?.level === 'manage'} onJump={(t) => { editor().goToPage(t.pageId); if (t.objectId) setTimeout(() => editor().select([t.objectId!]), 350) }} />
    }
  }
  return (
    <aside aria-label={TITLES[id]} className="absolute inset-x-0 bottom-0 z-20 flex max-h-[60dvh] flex-col border-t border-line bg-card shadow-pop lg:static lg:max-h-none lg:w-[300px] lg:shrink-0 lg:border-l lg:border-t-0 lg:shadow-none">
      <header className="flex items-center justify-between px-4 pb-1 pt-3"><h2 className="font-semibold">{TITLES[id]}</h2><IconButton icon={X} size={16} tip="none" label="Close" className="size-8" onClick={() => useEditor.setState({ inspector: null })} /></header>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2">{body()}</div>
    </aside>
  )
}
