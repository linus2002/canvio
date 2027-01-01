import { FolderOpen, Plus, Printer, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState, Modal, NumberField, Segmented } from '@/components/ui'
import { brandArtUrl } from '@/editor/elements/art'
import { DesignGrid } from '@/features/projects/DesignCard'
import { TEMPLATES, printGroups } from '@/features/templates'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { PRINT_GROUPS, type PrintGroup } from '@/features/templates/types'
import { useTitle } from '@/hooks'
import { useRight, useWork } from '@/stores/work'
import type { PrintUnit } from '@/types/print'
import { cx } from '@/utils'
import { PRODUCTS, product, type PrintSize, type Product } from './products'
import { startCustom, startPrint } from './setup'
import { DECIMALS, STEPS, shown, sizeText, typed } from './units'

/** The sheet in its real proportions, with its folds. */
function Sheet({ p, s, room }: { p: Product; s: PrintSize; room: number }) {
  const k = room / Math.max(s.w, s.h), w = Math.max(10, s.w * k), h = Math.max(10, s.h * k), spine = s.spine ? [(s.w - s.spine) / 2, (s.w + s.spine) / 2].map((at) => ({ axis: 'x' as const, at })) : []
  return (
    <span aria-hidden className="relative grid place-items-center overflow-hidden rounded-[3px] shadow-sm ring-1 ring-black/5" style={{ width: w, height: h, background: p.tint }}>
      <img src={brandArtUrl(p.art)} alt="" className="max-h-[56%] max-w-[46%]" />
      {[...(s.folds ?? []), ...spine].map((f, i) => <span key={i} className={cx('absolute border-dashed border-[#7100d6]/45', f.axis === 'x' ? 'inset-y-0 border-l' : 'inset-x-0 border-t')} style={f.axis === 'x' ? { left: f.at * k } : { top: f.at * k }} />)}
    </span>
  )
}

function ProductDialog({ p, onClose }: { p: Product; onClose: () => void }) {
  const go = useNavigate(), [id, setId] = useState(p.sizes[0].id), [busy, setBusy] = useState(false), s = p.sizes.find((x) => x.id === id)!, templates = TEMPLATES.filter((t) => t.categoryId === p.id)
  const start = async () => { setBusy(true); await startPrint(go, p.id, s); setBusy(false) }
  const unit = s.unit ?? (p.dpi < 150 ? 'cm' : 'mm')
  return (
    <Modal title={p.name} width={760} onClose={onClose} footer={<Button variant="primary" disabled={busy} onClick={() => void start()}>Start with an empty {p.singular.toLowerCase()}</Button>}>
      <p className="text-[13px] text-soft">{p.hint}. {p.pages.length > 1 ? `Starts with ${p.pages.length} pages: ${p.pages.length > 4 ? `${p.pages.slice(0, 2).join(', ')} and so on` : p.pages.join(', ')}.` : ''}</p>
      <div role="radiogroup" aria-label="Size" className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {p.sizes.map((x) => <button key={x.id} type="button" role="radio" aria-checked={x.id === id} onClick={() => setId(x.id)} className={cx('flex flex-col items-center rounded-xl border p-3 text-center', x.id === id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="grid h-20 place-items-center"><Sheet p={p} s={x} room={68} /></span><span className="mt-2 text-[13px] font-medium leading-snug">{x.name}</span><span className="text-[11px] text-soft">{sizeText(x.w, x.h, x.unit ?? unit)}</span></button>)}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">{[['Bleed', sizeOf(p.bleed, unit)], ['Safe area', sizeOf(p.safe, unit)], ['Sharpness', `${p.dpi} dpi`]].map(([a, b]) => <div key={a} className="flex gap-1.5"><dt className="text-soft">{a}</dt><dd>{b}</dd></div>)}</dl>
      {s.note && <p className="mt-2 text-xs text-soft">{s.note}.</p>}
      {templates.length > 0 && <><h3 className="mb-3 mt-6 text-sm font-semibold">Or start from a template</h3><TemplateGrid templates={templates} /></>}
    </Modal>
  )
}
const sizeOf = (mm: number, unit: PrintUnit) => (mm ? `${shown(mm, { unit, ppi: 150 })} ${unit}` : 'None')

function CustomDialog({ onClose }: { onClose: () => void }) {
  const go = useNavigate(), [unit, setUnit] = useState<PrintUnit>('mm'), [w, setW] = useState(150), [h, setH] = useState(150), [busy, setBusy] = useState(false), u = { unit, ppi: 150 }
  const field = (label: string, mm: number, set: (v: number) => void) => <NumberField label={label} value={shown(mm, u)} digits={DECIMALS[unit]} step={STEPS[unit]} min={shown(10, u)} max={shown(5000, u)} suffix={unit} onCommit={(v) => set(typed(v, u))} />
  return (
    <Modal title="Your own print size" width={420} onClose={onClose} footer={<Button variant="primary" disabled={busy} onClick={() => { setBusy(true); void startCustom(go, w, h, unit).finally(() => setBusy(false)) }}>Create</Button>}>
      <p className="mb-4 text-[13px] text-soft">The size after cutting. Room for the bleed is added around it.</p>
      <div className="mb-3"><Segmented label="Unit" value={unit} onChange={setUnit} options={(['mm', 'cm', 'in'] as const).map((v) => ({ value: v as PrintUnit, label: v }))} /></div>
      <div className="grid grid-cols-2 gap-3">{field('Width', w, setW)}{field('Height', h, setH)}</div>
    </Modal>
  )
}

export default function PrintPage() {
  useTitle('Print')
  const { designs, folders } = useWork(), may = useRight('create'), [open, setOpen] = useState<Product | null>(null), [custom, setCustom] = useState(false), [find, setFind] = useState(''), [q, setQ] = useState(''), [folder, setFolder] = useState('')
  const products = PRODUCTS.filter((p) => `${p.name} ${p.hint} ${p.sizes.map((s) => s.name).join(' ')}`.toLowerCase().includes(find.trim().toLowerCase()))
  const mine = useMemo(() => designs.filter((d) => d.trashedAt === null && d.kind === 'design' && product(d.categoryId)).sort((a, b) => b.updatedAt - a.updatedAt), [designs]), shownDesigns = mine.filter((d) => (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))
  const [group, setGroup] = useState<PrintGroup | ''>(''), templates = useMemo(() => TEMPLATES.filter((t) => product(t.categoryId) && (!group || printGroups(t).includes(group))), [group])
  return (
    <div>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Print</h1><p className="mt-0.5 text-[13px] text-soft">Design for paper, with the right size, bleed and inks</p></div>
        {may && <Button variant="primary" icon={Plus} onClick={() => setCustom(true)}>Your own size</Button>}
      </header>
      {may && <section aria-label="Products" className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold">What do you want to print?</h2><label className="relative w-full sm:w-56"><span className="sr-only">Search products</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search products" value={find} onChange={(e) => setFind(e.target.value)} /></label></div>
        {products.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">{products.map((p) => <li key={p.id} className="flex"><button type="button" onClick={() => setOpen(p)} className="group flex w-full flex-col items-center rounded-2xl bg-ground px-3 pb-3.5 pt-4 text-center transition-shadow duration-200 hover:shadow-lift"><span className="grid h-20 place-items-center transition-transform duration-200 group-hover:-translate-y-0.5"><Sheet p={p} s={p.sizes[0]} room={76} /></span><span className="mt-2.5 text-[13px] font-semibold leading-snug">{p.name}</span><span className="mt-0.5 text-[11px] text-soft">{p.hint}</span></button></li>)}</ul>
          : <p className="py-8 text-center text-sm text-soft">No product has that name. Use your own size instead.</p>}
      </section>}
      <section className="mt-9">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your print designs</h2>
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <label className="relative w-full sm:w-52"><span className="sr-only">Search print designs</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search print designs" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shownDesigns.length ? <DesignGrid designs={shownDesigns} /> : <EmptyState icon={Printer} title={mine.length ? 'No print designs here' : 'Nothing to print yet'} body={mine.length ? 'Try part of the name, or another folder.' : 'Pick a product above, or open any design and choose Set up for print in its File menu.'} />}
      </section>
      {may && <section className="mt-9"><h2 className="mb-3 text-base font-semibold">Start from a template</h2>
        <div role="group" aria-label="What it is for" className="mb-4 flex flex-wrap gap-1.5">{(['', ...PRINT_GROUPS] as const).map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={cx('rounded-full border px-3 py-1 text-xs font-medium transition-colors', group === g ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line text-soft hover:bg-brand-soft')}>{g || 'All'}</button>)}</div>
        <TemplateGrid templates={templates} /></section>}
      <p className="mt-9 rounded-xl bg-ground p-4 text-[13px] text-soft">CANVIO prepares files for printing and does not take orders. Download the print-ready PDF and send it to any print shop.</p>
      {open && <ProductDialog p={open} onClose={() => setOpen(null)} />}
      {custom && <CustomDialog onClose={() => setCustom(false)} />}
    </div>
  )
}
