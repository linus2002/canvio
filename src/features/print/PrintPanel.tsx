import { ChevronDown, FileDown, Plus, RectangleHorizontal, RectangleVertical, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton, NumberField, Segmented, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import { PROFILE_ACCEPT } from '@/services/assets'
import { markUsed, patchDesign, useLibrary } from '@/stores/library'
import { useRight, useWork } from '@/stores/work'
import type { Asset } from '@/types'
import type { PrintLine, PrintSpec, PrintUnit } from '@/types/print'
import { cx } from '@/utils'
import { cleanPrint } from '../../../shared/print.mjs'
import { InkList } from './InkList'
import { change } from './change'
import { UploadButton } from '@/features/uploads/DropZone'
import { PROFILE_LIST } from './color'
import { boxSheet } from './geometry'
import { PRODUCTS, paperOf, product, sizeOfPage, specFor, type PrintSize } from './products'
import { bleedTo, guessProduct, moveAreas, resize, setUp, spineFor, turned, type Fit } from './setup'
import { DECIMALS, STEPS, UNIT_NAMES, lengthText, shown, sizeText, typed } from './units'

/* How a design is printed: its size on paper, the room around it, its folds and its inks. */

const patch = (next: Partial<PrintSpec>): void => { const { print } = useEditor.getState().base; if (print) editor().setPrint(cleanPrint({ ...print, ...next })) }
const setColor = (next: Partial<PrintSpec['color']>): void => { const { print } = useEditor.getState().base; if (print) patch({ color: { ...print.color, ...next } }) }

function Part({ title, note, open, children }: { title: string; note?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-t border-line py-3 first:border-t-0 first:pt-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded text-[13px] font-medium [&::-webkit-details-marker]:hidden">{title}{note && <span className="ml-auto truncate text-xs font-normal text-soft">{note}</span>}<ChevronDown size={14} className={cx('shrink-0 text-soft transition-transform group-open:rotate-180', !note && 'ml-auto')} /></summary>
      <div className="space-y-3 pt-3">{children}</div>
    </details>
  )
}
const Pick = ({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) => (
  <label className="block text-[13px]"><span className="mb-1 block text-soft">{label}</span><select className="field" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select></label>
)
function Length({ label, mm, print: p, min = 0, max = 5000, onSet }: { label: string; mm: number; print: PrintSpec; min?: number; max?: number; onSet: (mm: number) => void }) {
  return <NumberField label={label} value={shown(mm, p)} digits={DECIMALS[p.unit]} step={STEPS[p.unit]} min={shown(min, p)} max={shown(max, p)} suffix={p.unit} onCommit={(v) => onSet(typed(v, p))} />
}

/** The listed size, or the closest one when a design gets print settings. */
const closest = (sizes: PrintSize[], w: number, h: number): PrintSize => [...sizes].sort((a, b) => Math.abs(Math.log(a.w / a.h / (w / h))) - Math.abs(Math.log(b.w / b.h / (w / h))))[0]

function SetUp() {
  const { base, designId } = useEditor(useShallow((s) => ({ base: s.base, designId: s.designId })))
  const own = useLibrary((s) => s.designs.find((d) => d.id === designId)?.categoryId), [id, setId] = useState(() => guessProduct(own, base.width, base.height).id), p = product(id)!
  const [size, setSize] = useState<string | null>(null), at = p.sizes.find((s) => s.id === size) ?? closest(p.sizes, base.width, base.height), same = Math.abs(base.width / base.height / (at.w / at.h) - 1) < 0.01
  const start = async () => { if (await change((pages, from) => setUp(pages, from, p, at)) && designId) void patchDesign(designId, { categoryId: p.id }) }
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-soft">Give this design a size on paper, with room to cut and the right inks. Your work stays as it is.</p>
      <Pick label="What will it be?" value={id} onChange={(v) => { setId(v); setSize(null) }}>{PRODUCTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>
      <Pick label="Size" value={at.id} onChange={setSize}>{p.sizes.map((s) => <option key={s.id} value={s.id}>{s.name}, {sizeText(s.w, s.h, s.unit ?? 'mm')}</option>)}</Pick>
      {!same && <p className="rounded-lg bg-warn-tint p-3 text-xs text-warn">This size has another shape than your design. Everything is scaled to fit and centred, and you can undo it.</p>}
      <Button variant="primary" className="w-full" onClick={() => void start()}>Set up for print</Button>
    </div>
  )
}

function Lines({ kind, list, print: p, w, h, onChange }: { kind: 'Fold' | 'Guide'; list: PrintLine[]; print: PrintSpec; w: number; h: number; onChange: (l: PrintLine[]) => void }) {
  const put = (i: number, next: Partial<PrintLine>) => onChange(list.map((l, j) => (j === i ? { ...l, ...next } : l)))
  return (
    <div className="space-y-2">
      {list.map((l, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <select aria-label={`${kind} ${i + 1} direction`} className="field w-auto flex-1" value={l.axis} onChange={(e) => { const axis = e.target.value as 'x' | 'y'; put(i, { axis, at: (axis === 'x' ? w : h) / 2 }) }}><option value="x">From left</option><option value="y">From top</option></select>
          <NumberField hideLabel label={`${kind} ${i + 1} position`} className="w-28" value={shown(l.at, p)} digits={DECIMALS[p.unit]} step={STEPS[p.unit]} suffix={p.unit} onCommit={(v) => put(i, { at: Math.min(l.axis === 'x' ? w : h, Math.max(0, typed(v, p))) })} />
          <IconButton icon={Trash2} label={`Delete ${kind.toLowerCase()} ${i + 1}`} tip="none" className="size-8" onClick={() => onChange(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div className="flex gap-2"><Button size="sm" icon={Plus} onClick={() => onChange([...list, { axis: 'x', at: w / 2 }])}>Upright {kind.toLowerCase()}</Button><Button size="sm" icon={Plus} onClick={() => onChange([...list, { axis: 'y', at: h / 2 }])}>Level {kind.toLowerCase()}</Button></div>
    </div>
  )
}

/** The profiles that come with CANVIO and the ones in the library. A print shop that has its own can be asked for it. */
function Profile({ color: c }: { color: PrintSpec['color'] }) {
  const mine = useWork().assets.filter((a) => a.type === 'icc' && !a.trashedAt), may = useRight('upload'), nameOf = (a: Asset) => a.description || a.name
  const choose = (v: string) => { const own = mine.find((a) => `asset:${a.id}` === v); if (own) markUsed([own.id]); setColor({ profile: v, profileName: own ? nameOf(own) : v === c.profile ? c.profileName : '' }) }
  return (
    <>
      <Pick label="Paper and press" value={c.profile} onChange={choose}>{PROFILE_LIST.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}{mine.map((a) => <option key={a.id} value={`asset:${a.id}`}>{nameOf(a)}</option>)}{c.profile.startsWith('asset:') && !mine.some((a) => `asset:${a.id}` === c.profile) && <option value={c.profile}>{c.profileName || 'Your profile'}</option>}</Pick>
      {may && <UploadButton size="sm" variant="outline" multiple={false} accept={PROFILE_ACCEPT} label="Add your printer's profile" onDone={([a]) => { if (a) setColor({ profile: `asset:${a.id}`, profileName: nameOf(a) }) }} />}
    </>
  )
}

function Spine({ print: p, w, h }: { print: PrintSpec; w: number; h: number }) {
  const [pages, setPages] = useState(120), [paper, setPaper] = useState(0.1), side = (w - p.spine) / 2
  const set = (next: { side?: number; h?: number; spine?: number }) => { const spine = next.spine ?? p.spine, s = next.side ?? side; void change((list, from, print) => moveAreas(list, from, print, s * 2 + spine, next.h ?? h, { spine })) }
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5"><Length label="Front width" mm={side} min={20} max={1000} print={p} onSet={(v) => set({ side: v })} /><Length label="Height" mm={h} min={20} max={1500} print={p} onSet={(v) => set({ h: v })} /><Length label="Spine" mm={p.spine} max={200} print={p} onSet={(v) => set({ spine: v })} /></div>
      <details className="text-[13px]"><summary className="rounded text-brand-deep">Work out the spine</summary>
        <div className="mt-2 space-y-2 rounded-lg bg-ground p-3"><div className="grid grid-cols-2 gap-2"><NumberField label="Inside pages" value={pages} min={2} max={2000} onCommit={(v) => setPages(Math.round(v))} /><NumberField label="Paper thickness" suffix="mm" digits={3} step={0.01} value={paper} min={0.03} max={1} onCommit={setPaper} /></div>
          <p className="text-xs text-soft">About {lengthText(spineFor(pages, paper), p)} thick. Paper differs, so ask your printer for the exact spine before you order.</p><Button size="sm" onClick={() => set({ spine: spineFor(pages, paper) })}>Use this spine</Button></div>
      </details>
    </>
  )
}

const TOGGLES = [['printBleed', 'Bleed', '#d22f27'], ['printTrim', 'Cut line', '#7b8a84'], ['printSafe', 'Safe area', '#1b7f52'], ['printMargins', 'Margins', '#2f6f9f'], ['printFolds', 'Folds and spine', '#a000e8'], ['printGuides', 'Guides', '#0b87a3'], ['printMarks', 'Crop and registration marks', '#7b8a84']] as const

/** Which production lines are shown. Also in the view options of the editor. */
export function PrintLines() {
  const view = useEditor(useShallow((s) => ({ printBleed: s.printBleed, printTrim: s.printTrim, printSafe: s.printSafe, printMargins: s.printMargins, printFolds: s.printFolds, printGuides: s.printGuides, printMarks: s.printMarks })))
  return <div className="space-y-2.5">{TOGGLES.map(([k, l, c]) => <div key={k} className="flex items-center gap-2.5"><span aria-hidden className="h-0.5 w-4 shrink-0 rounded" style={{ background: c }} /><div className="flex-1 [&_label]:text-[13px]"><Toggle label={l} checked={view[k]} onChange={(on) => editor().setView({ [k]: on })} /></div></div>)}</div>
}

function Settings({ print: p }: { print: PrintSpec }) {
  const { base, pages, designId } = useEditor(useShallow((s) => ({ base: s.base, pages: s.pages, designId: s.designId })))
  const [fit, setFit] = useState<Fit>('scale'), item = product(p.product), { w, h } = paperOf(base, p), listed = sizeOfPage(item, w, h), flat = p.look !== 'box' && p.look !== 'cover'
  const scaled = (list: PrintLine[], nw: number, nh: number) => list.map((l) => ({ axis: l.axis, at: l.at * (l.axis === 'x' ? nw / w : nh / h) }))
  const toSize = (nw: number, nh: number) => { if (Math.abs(nw - w) > 0.005 || Math.abs(nh - h) > 0.005) void change((list, from, print) => resize(list, from, print, nw, nh, fit, { folds: scaled(p.folds, nw, nh), guides: scaled(p.guides, nw, nh) })) }
  const toListed = (id: string) => {
    const s = item?.sizes.find((x) => x.id === id)
    if (!s || !item) return
    const next = specFor(item, s, p), rest = { folds: next.folds, look: next.look, box: next.box, spine: next.spine, guides: [] }
    void change((list, from, print) => (flat ? resize(list, from, print, s.w, s.h, fit, rest) : moveAreas(list, from, print, s.w, s.h, rest)))
  }
  const toProduct = async (id: string) => {
    const next = product(id)
    if (!next) return
    const s = sizeOfPage(next, w, h) ?? next.sizes[0], spec = specFor(next, s, p)
    if (await change((list, from, print) => resize(list, from, print, s.w, s.h, 'scale', { ...spec, unit: print.unit, ppi: print.ppi })) && designId) void patchDesign(designId, { categoryId: id })
  }
  const toBox = (b: NonNullable<PrintSpec['box']>) => { const s = boxSheet(b); void change((list, from, print) => moveAreas(list, from, print, s.width, s.height, { box: b, folds: s.folds })) }
  return (
    <div>
      <Part title="Size" open>
        <Pick label="Product" value={item ? item.id : 'custom'} onChange={(v) => void toProduct(v)}>{!item && <option value="custom">Your own size</option>}{PRODUCTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>
        {item && <Pick label="Size" value={listed?.id ?? ''} onChange={toListed}>{!listed && <option value="">Your own size</option>}{item.sizes.map((s) => <option key={s.id} value={s.id}>{s.name}, {sizeText(s.w, s.h, s.unit ?? 'mm')}</option>)}</Pick>}
        {listed?.note && <p className="text-xs text-soft">{listed.note}.</p>}
        <Pick label="Show lengths in" value={p.unit} onChange={(v) => patch({ unit: v as PrintUnit })}>{(Object.keys(UNIT_NAMES) as PrintUnit[]).map((u) => <option key={u} value={u}>{UNIT_NAMES[u]}</option>)}</Pick>
        {p.look === 'box' && p.box ? <div className="grid grid-cols-3 gap-2">{([['w', 'Width'], ['h', 'Height'], ['d', 'Depth']] as const).map(([k, l]) => <Length key={k} label={l} mm={p.box![k]} min={5} max={1500} print={p} onSet={(v) => toBox({ ...p.box!, [k]: v })} />)}</div>
          : p.look === 'cover' ? <Spine print={p} w={w} h={h} /> : <>
            <div className="grid grid-cols-2 gap-2.5"><Length label="Width" mm={w} min={5} print={p} onSet={(v) => toSize(v, h)} /><Length label="Height" mm={h} min={5} print={p} onSet={(v) => toSize(w, v)} /></div>
            <div className="flex items-center gap-2">{([['Portrait', RectangleVertical, w < h], ['Landscape', RectangleHorizontal, w > h]] as const).map(([l, I, on]) => <Button key={l} size="sm" variant={on ? 'soft' : 'outline'} icon={I} aria-pressed={on} className="flex-1" onClick={() => { if (!on && w !== h) void change((list, from, print) => resize(list, from, print, h, w, fit, turned(print))) }}>{l}</Button>)}</div>
            <div><p className="mb-1 text-[13px] text-soft">When the size changes</p><Segmented label="When the size changes" value={fit} onChange={setFit} options={[{ value: 'scale', label: 'Scale all' }, { value: 'page', label: 'Only the page' }]} /></div>
          </>}
      </Part>
      <Part title="Bleed and margins" note={`${lengthText(p.bleed, p)} bleed`} open>
        <div className="grid grid-cols-3 gap-2"><Length label="Bleed" mm={p.bleed} max={50} print={p} onSet={(v) => void change((list, size, print) => bleedTo(list, size, print, v))} /><Length label="Safe area" mm={p.safe} max={Math.min(w, h) / 3} print={p} onSet={(safe) => patch({ safe })} /><Length label="Margin" mm={p.margin} max={Math.min(w, h) / 3} print={p} onSet={(margin) => patch({ margin })} /></div>
        <p className="text-xs text-soft">Bleed is cut away. It keeps white lines off the edges when the cut is a little off. Keep words inside the safe area.</p>
        <Button size="sm" className="w-full" disabled={!p.bleed} onClick={() => void change((list, size, print) => bleedTo(list, size, print))}>Run backgrounds into the bleed</Button>
        <Pick label="Sharpness" value={String(p.dpi)} onChange={(v) => patch({ dpi: Number(v) })}>{[...new Set([72, 100, 150, 200, 300, 350, 600, p.dpi])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} dpi{d === 300 ? ', held in the hand' : d === 150 ? ', seen from a step away' : d === 100 ? ', large signs' : ''}</option>)}</Pick>
      </Part>
      <Part title="Lines on screen">
        <PrintLines />
        <p className="text-xs text-soft">These only help you place things. They are never printed as part of your design.</p>
      </Part>
      {flat && <Part title="Folds" note={p.folds.length ? String(p.folds.length) : 'None'}><Lines kind="Fold" list={p.folds} print={p} w={w} h={h} onChange={(folds) => patch({ folds, look: folds.length ? (p.look === 'flat' || p.look === 'sides' ? 'folded' : p.look) : p.look === 'folded' ? 'sides' : p.look })} />{pages.length > 1 && <p className="text-xs text-soft">On the back they are mirrored by themselves.</p>}</Part>}
      <Part title="Guides" note={p.guides.length ? String(p.guides.length) : 'None'}><p className="text-xs text-soft">With the rulers on, you can also drag a guide out of a ruler, and back into it to remove it.</p><Lines kind="Guide" list={p.guides} print={p} w={w} h={h} onChange={(guides) => patch({ guides })} /><p className="text-xs text-soft">Elements snap to guides, folds and the safe area.</p></Part>
      <Part title="Colours" note={p.color.mode === 'cmyk' ? 'CMYK' : 'RGB'} open>
        <Segmented label="Colours in the file" value={p.color.mode} onChange={(mode) => setColor({ mode })} options={[{ value: 'cmyk', label: 'CMYK inks' }, { value: 'rgb', label: 'RGB' }]} />
        {p.color.mode === 'cmyk' ? <>
          <Profile color={p.color} />
          <p className="text-xs text-soft">{PROFILE_LIST.find((x) => x.id === p.color.profile)?.about ?? 'A profile you added.'} You design in screen colours. They are turned into inks when you download.</p>
          <Pick label="Pure black prints as" value={p.color.black} onChange={(v) => setColor({ black: v as PrintSpec['color']['black'] })}><option value="k">Black ink only, for sharp text</option><option value="rich">Deep black on large areas</option><option value="profile">Whatever the profile says</option></Pick>
          <p className="text-xs text-soft">{p.color.black === 'rich' ? 'Areas larger than about 10 mm use C60 M40 Y40 K100. Text stays in black ink only.' : p.color.black === 'k' ? 'Large areas in one ink can look dark grey. Choose deep black for them if your printer agrees.' : 'Black text in four inks can look blurred when the inks are a little out of line.'}</p>
          <Pick label="Colours the press cannot reach" value={p.color.intent} onChange={(v) => setColor({ intent: v as PrintSpec['color']['intent'] })}><option value="relative">Move only those colours</option><option value="perceptual">Shift all a little, better for photos</option></Pick>
          <InkList color={p.color} />
          <div className="space-y-2"><p className="text-[13px] font-medium">Spot colours</p>
            {p.color.spots.map((s, i) => <div key={i} className="flex items-center gap-1.5"><PaintButton solidOnly label={`Spot colour ${i + 1}`} value={{ type: 'color', color: s.color }} onChange={(c) => c?.type === 'color' && setColor({ spots: p.color.spots.map((x, j) => (j === i ? { ...x, color: c.color.slice(0, 7) } : x)) })} /><input key={s.name} aria-label={`Name of spot colour ${i + 1}`} className="field flex-1" maxLength={60} defaultValue={s.name} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== s.name) setColor({ spots: p.color.spots.map((x, j) => (j === i ? { ...x, name } : x)) }) }} /><IconButton icon={Trash2} label={`Delete spot colour ${i + 1}`} tip="none" className="size-8" onClick={() => setColor({ spots: p.color.spots.filter((_, j) => j !== i) })} /></div>)}
            <Button size="sm" icon={Plus} disabled={p.color.spots.length >= 12} onClick={() => setColor({ spots: [...p.color.spots, { name: `Spot ${p.color.spots.length + 1}`, color: '#7100d6' }] })}>Add a spot colour</Button>
            <p className="text-xs text-soft">Everything in exactly this colour gets a plate of its own, under the name your printer uses for the ink. Photos are not affected.</p></div>
        </> : <p className="rounded-lg bg-warn-tint p-3 text-xs text-warn">The file keeps screen colours, and the printer turns them into inks. Bright colours can come out duller than you see here. Choose CMYK unless your printer asks for RGB.</p>}
      </Part>
      <div className="space-y-2 border-t border-line pt-4">
        <p className="text-xs text-soft">{sizeText(w, h, p.unit === 'px' ? 'mm' : p.unit)}, {pages.length} {pages.length === 1 ? 'page' : 'pages'}{p.bleed ? `, ${sizeText(w + p.bleed * 2, h + p.bleed * 2, p.unit === 'px' ? 'mm' : p.unit)} with bleed` : ''}.</p>
        <Button variant="primary" icon={FileDown} className="w-full" onClick={() => { editor().flush(); useEditor.setState({ dialog: 'print' }) }}>Check and download</Button>
        <Button size="sm" variant="ghost" className="w-full" onClick={() => editor().setPrint(null)}>Remove print settings</Button>
      </div>
    </div>
  )
}

export function PrintPanel() {
  const print = useEditor((s) => s.base.print)
  return print ? <Settings print={print} /> : <SetUp />
}
