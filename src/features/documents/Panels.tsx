import { useWork } from '@/stores/work'
import { ArrowLeft, FileText, Image, LayoutTemplate, Palette, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button, EmptyState, IconButton, NumberField, Segmented, Spinner, Toggle, type IconType } from '@/components/ui'
import { Group, PanelSearch } from '@/editor/sidebar/parts'
import { LibraryButton } from '@/features/assets/Host'
import { FinderButton } from '@/features/discover/Finder'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { MediaTile } from '@/features/uploads/MediaGrid'
import { KitColors, KitFiles, KitPicker, NoKit, Styles } from '@/features/brand-kit/parts'
import { sizeOf } from '@/editor/pages/layout'
import { useObjectUrl, usePageThumb } from '@/hooks'
import { IMAGE_ACCEPT, createImageAsset } from '@/services/assets'
import { addAssets, readProject, useActiveBrandKit } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { BrandKit, BrandStyle, DesignMeta, DocumentSettings, PageDoc } from '@/types'
import { canvasToBlob, cx, errorMessage, safeFileName } from '@/utils'
import { contrast } from '@/utils/color'
import { MIN_TEXT, PAPERS, paperSize } from './geometry'
import { isPicture } from './importDocument'
import { DRAG_TYPE, getEditor, insertPictures, setSettings, useDoc, type Panel } from './store'

const TABS: { id: Panel; name: string; icon: IconType }[] = [
  { id: 'setup', name: 'Page', icon: FileText }, { id: 'images', name: 'Pictures', icon: Image }, { id: 'designs', name: 'Designs', icon: LayoutTemplate }, { id: 'brand', name: 'Brand', icon: Palette },
]
const SIDES = [{ value: 'left' as const, label: 'Left' }, { value: 'center' as const, label: 'Centre' }, { value: 'right' as const, label: 'Right' }]

function EdgeText({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => { if (draft !== value) onCommit(draft.trim()) }
  return <label className="block text-[13px]"><span className="mb-1 block text-soft">{label}</span><input className="field" maxLength={160} placeholder="Nothing" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} /></label>
}

const PRESETS: [string, DocumentSettings['margins']][] = [['Narrow', { top: 13, right: 13, bottom: 13, left: 13 }], ['Standard', { top: 25, right: 22, bottom: 25, left: 22 }], ['Wide', { top: 32, right: 38, bottom: 32, left: 38 }]]

function Setup() {
  const s = useDoc((x) => x.settings)
  const { w, h } = paperSize(s)
  const margin = (side: keyof DocumentSettings['margins'], opposite: keyof DocumentSettings['margins'], room: number) => (
    <NumberField label={side[0].toUpperCase() + side.slice(1)} suffix="mm" value={s.margins[side]} min={0} max={Math.max(0, Math.floor(room - MIN_TEXT - s.margins[opposite]))} onCommit={(v) => setSettings({ margins: { ...s.margins, [side]: Math.round(v * 10) / 10 } })} />
  )
  return (
    <>
      <Group title="Paper">
        <div className="space-y-3">
          <select aria-label="Paper size" className="field" value={s.paper} onChange={(e) => setSettings({ paper: e.target.value as DocumentSettings['paper'] })}>{Object.entries(PAPERS).map(([id, p]) => <option key={id} value={id}>{p.name}, {p.note}</option>)}</select>
          <Segmented label="Orientation" value={s.orientation} onChange={(orientation) => setSettings({ orientation })} options={[{ value: 'portrait', label: 'Upright' }, { value: 'landscape', label: 'Sideways' }]} />
        </div>
      </Group>
      <Group title="Margins">
        <div className="mb-3 grid grid-cols-3 gap-2">{PRESETS.map(([name, m]) => <button key={name} type="button" aria-pressed={JSON.stringify(m) === JSON.stringify(s.margins)} onClick={() => setSettings({ margins: m })} className={cx('rounded-lg border py-2 text-[13px]', JSON.stringify(m) === JSON.stringify(s.margins) ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line hover:bg-ground')}>{name}</button>)}</div>
        <div className="grid grid-cols-2 gap-3">{margin('top', 'bottom', h)}{margin('bottom', 'top', h)}{margin('left', 'right', w)}{margin('right', 'left', w)}</div>
      </Group>
      <Group title="Header and footer">
        <div className="space-y-3">
          <EdgeText label="Header" value={s.header} onCommit={(header) => setSettings({ header })} />
          {s.header && <Segmented label="Header position" value={s.headerAlign} options={SIDES} onChange={(headerAlign) => setSettings({ headerAlign })} />}
          <EdgeText label="Footer" value={s.footer} onCommit={(footer) => setSettings({ footer })} />
          {s.footer && <Segmented label="Footer position" value={s.footerAlign} options={SIDES} onChange={(footerAlign) => setSettings({ footerAlign })} />}
        </div>
      </Group>
      <Group title="Page numbers">
        <div className="space-y-3">
          <Segmented label="Page number position" value={s.numbers} options={[{ value: 'none' as const, label: 'Off' }, ...SIDES]} onChange={(numbers) => setSettings({ numbers })} />
          {s.numbers !== 'none' && <NumberField label="Start counting at" value={s.numberStart} min={0} max={9999} onCommit={(v) => setSettings({ numberStart: Math.round(v) })} />}
          <Toggle label="Keep the first page clean" hint="No header, footer or number on it" checked={s.cleanFirst} onChange={(cleanFirst) => setSettings({ cleanFirst })} />
        </div>
      </Group>
    </>
  )
}

function Images() {
  const [q, setQ] = useState('')
  const all = useWork().assets.filter((a) => !a.hidden && !a.trashedAt && isPicture(a))
  const shown = all.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <DropZone className="min-h-40">
      <UploadButton accept={IMAGE_ACCEPT} className="mb-3 w-full" label="Upload pictures" onDone={(a) => insertPictures(a)} />
      <LibraryButton className="mb-3 w-full" />
      <FinderButton label="Find photos and graphics" start="photo" className="mb-3 w-full" />
      {all.length > 8 && <PanelSearch value={q} onChange={setQ} placeholder="Search pictures" />}
      {shown.length ? <div className="grid grid-cols-2 gap-3">{shown.map((a) => <MediaTile key={a.id} asset={a} onUse={(x) => insertPictures([x])} drag={{ draggable: true, onDragStart: (e) => e.dataTransfer.setData(DRAG_TYPE, a.id) }} />)}</div>
        : <p className="py-6 text-center text-[13px] text-soft">{all.length ? 'Nothing matches your search' : 'Pictures you upload anywhere in CANVIO show up here. They go in after the paragraph with the cursor.'}</p>}
    </DropZone>
  )
}

const Card = ({ url, name, note, onClick, busy }: { url?: string; name: string; note?: string; onClick: () => void; busy?: boolean }) => (
  <button type="button" disabled={busy} onClick={onClick} className="min-w-0 rounded-lg text-left disabled:opacity-60">
    <span className="grid h-28 place-items-center overflow-hidden rounded-lg bg-ground p-2 hover:bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full shadow-sm" />}</span>
    <span className="mt-1 block truncate text-xs font-medium">{name}</span>{note && <span className="block text-[11px] text-soft">{note}</span>}
  </button>
)
function DesignCard({ d, onClick }: { d: DesignMeta; onClick: () => void }) { return <Card url={useObjectUrl(d.thumbnail)} name={d.title} note={`${d.pageCount} ${d.pageCount === 1 ? 'page' : 'pages'}`} onClick={onClick} /> }
function PageCard({ page, d, busy, onClick }: { page: PageDoc; d: DesignMeta; busy: boolean; onClick: () => void }) {
  const s = sizeOf(page, d)
  return <Card url={usePageThumb(page, s.width, s.height, 0)} name={page.name} busy={busy} onClick={onClick} />
}

/** Pages from the design studios go in as pictures. */
function Designs() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ d: DesignMeta; pages: PageDoc[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const all = useWork().designs.filter((d) => (d.kind === 'design' || d.kind === 'animation') && !d.trashedAt)
  const shown = all.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase()))
  const pick = async (d: DesignMeta) => {
    const c = await readProject(d.id).catch(() => undefined)
    if (c?.pages.length) setOpen({ d, pages: c.pages })
    else toast(`${d.title} could not be opened`, 'error')
  }
  const use = async (d: DesignMeta, p: PageDoc) => {
    setBusy(true)
    try {
      const { renderPage } = await import('@/editor/canvas/render'), s = sizeOf(p, d)
      const c = await renderPage(p, s.width, s.height, Math.min(2, 1800 / Math.max(s.width, s.height)))
      const a = await createImageAsset(await canvasToBlob(c), `${safeFileName(`${d.title} ${p.name}`)}.png`, c.width, c.height, { hidden: true })
      addAssets([a])
      insertPictures([a])
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  if (open) return (
    <>
      <Button size="sm" icon={ArrowLeft} className="mb-3" onClick={() => setOpen(null)}>All designs</Button>
      <p className="mb-3 text-[13px] font-medium">{open.d.title}</p>
      <div className="grid grid-cols-2 gap-3">{open.pages.map((p) => <PageCard key={p.id} page={p} d={open.d} busy={busy} onClick={() => void use(open.d, p)} />)}</div>
      {busy && <div className="mt-3"><Spinner label="Adding the page" /></div>}
    </>
  )
  if (!all.length) return <EmptyState title="No designs yet" body="Pages of designs and presentations you make in CANVIO can go in a document as pictures." />
  return <>{all.length > 8 && <PanelSearch value={q} onChange={setQ} placeholder="Search designs" />}<div className="grid grid-cols-2 gap-3">{shown.map((d) => <DesignCard key={d.id} d={d} onClick={() => void pick(d)} />)}</div></>
}

function Brand() {
  const kit = useActiveBrandKit()
  if (!kit) return <NoKit />
  const apply = (fonts: BrandKit['fonts'], colors?: BrandStyle['colors']) => {
    const e = getEditor()
    if (!e) return
    const { state, view } = e
    const type = state.schema.marks.textStyle, tr = state.tr
    state.doc.descendants((node, pos, parent) => {
      if (!node.isText || !parent) return
      const big = parent.type.name === 'heading' ? Number(parent.attrs.level) <= 2 ? 'heading' : 'subheading' : parent.attrs.variant === 'title' ? 'heading' : parent.attrs.variant === 'subtitle' ? 'subheading' : 'body'
      const family = fonts[big]
      const old = node.marks.find((m) => m.type === type)
      tr.addMark(pos, pos + node.nodeSize, type.create({ ...old?.attrs, fontFamily: family === 'Poppins' ? null : /^[A-Za-z][\w-]*( [A-Za-z][\w-]*)*$/.test(family) ? family : `"${family}"`, ...(colors ? { color: onPaper(big === 'body' ? colors.body : colors.heading) } : {}) }))
    })
    if (tr.docChanged) view.dispatch(tr)
    toast(colors ? 'Style applied to the whole document' : 'Brand fonts applied to the whole document', 'success', { label: 'Undo', run: () => void getEditor()?.commands.undo() })
  }
  return (
    <>
      <KitPicker />
      <KitColors kit={kit} keepFocus onPick={(c) => getEditor()?.chain().focus().setColor(c).run()} hint="Colours the selected text, or what you type next." />
      <Group title="Fonts">
        <div className="mb-3 space-y-1.5 rounded-lg border border-line p-3">{([['Heading', 'heading'], ['Subheading', 'subheading'], ['Body text', 'body']] as const).map(([label, r]) => <p key={r} className="flex items-baseline justify-between gap-3"><span className="truncate text-base" style={{ fontFamily: `"${kit.fonts[r]}"`, fontWeight: kit.weights[r] }}>{label}</span><span className="text-[11px] text-soft">{kit.fonts[r]}</span></p>)}</div>
        <Button className="w-full" onClick={() => apply(kit.fonts)}>Use in the whole document</Button>
      </Group>
      <Styles kit={kit} onApply={(s) => apply(s.fonts, s.colors)} />
      <KitFiles kit={kit} accepts={isPicture} onUse={(a) => insertPictures([a])} />
    </>
  )
}
/** Documents are white, so a colour made for a dark background gives way to a readable one. */
const onPaper = (c: string) => (contrast(c, '#ffffff') >= 3 ? c : '#1b1226')

const BODY: Record<Panel, () => ReactNode> = { setup: Setup, images: Images, designs: Designs, brand: Brand }

export function Panels() {
  const panel = useDoc((s) => s.panel)
  const Body = panel && BODY[panel]
  return (
    <div className="flex shrink-0 flex-col-reverse border-line max-md:border-t md:flex-row md:border-r">
      <nav aria-label="Tools" className="flex shrink-0 justify-around bg-white p-1.5 md:w-20 md:flex-col md:justify-start md:gap-1">
        {TABS.map((t) => <button key={t.id} type="button" aria-pressed={panel === t.id} onClick={() => useDoc.setState({ panel: panel === t.id ? null : t.id })} className={cx('flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px]', panel === t.id ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground hover:text-ink')}><t.icon size={19} />{t.name}</button>)}
      </nav>
      {Body && (
        <aside aria-label={TABS.find((t) => t.id === panel)!.name} className="flex min-h-0 flex-col border-line bg-white max-md:h-[46dvh] max-md:border-b md:w-74 md:border-l">
          <header className="flex shrink-0 items-center justify-between py-2 pl-4 pr-2"><h2 className="text-sm font-semibold">{TABS.find((t) => t.id === panel)!.name}</h2><IconButton icon={X} label="Close panel" tip="none" onClick={() => useDoc.setState({ panel: null })} /></header>
          {/* oxlint-disable-next-line react/static-components -- picked from a fixed list, not made here */}
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6"><Body /></div>
        </aside>
      )}
    </div>
  )
}
