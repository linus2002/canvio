import { ArrowDown, ArrowUp, Blocks, BookmarkCheck, ChevronRight, CircleAlert, CircleCheck, Images as ImagesIcon, Info, LayoutTemplate, ListTree, Palette, Pencil, Plus, Settings2, Table2, Tags, Trash2, TriangleAlert, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Modal, Spinner, type IconType } from '@/components/ui'
import { Group, PanelSearch } from '@/editor/sidebar/parts'
import { LibraryButton } from '@/features/assets/Host'
import { assetDrag } from '@/features/assets/workspace'
import { KitColors, KitFiles, KitPicker, NoKit, Styles } from '@/features/brand-kit/parts'
import { FinderButton } from '@/features/discover/Finder'
import { PagePicker } from '@/features/projects/PagePicker'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { MediaTile } from '@/features/uploads/MediaGrid'
import { IMAGE_ACCEPT, isPicture } from '@/services/assets'
import { useActiveBrandKit } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWork } from '@/stores/work'
import type { Asset, BrandKit, BrandStyle, EmailBlock } from '@/types'
import { cx, errorMessage } from '@/utils'
import { contrast, readableOn } from '@/utils/color'
import type { Issue } from './checks'
import { Words } from './controls'
import { dragEnd, dragStart } from './drag'
import { SYSTEM, fieldKey, isSystem } from './merge'
import { PIECES, block, box, each, find, fresh, isSection, nameOf, spotOf } from './model'
import { LinkCheck } from './LinkCheck'
import { guess, readLists, type List } from './people'
import { picOf } from './pictures'
import { plain } from './rich'
import { dropSaved, loadSavedBlocks, renameSaved, useSavedBlocks } from './savedBlocks'
import { add, patch, select, setDoc, step, undo, useMail, putPictures, useTyping, type Panel } from './store'

const TABS: { id: Panel; name: string; icon: IconType }[] = [
  { id: 'blocks', name: 'Blocks', icon: Blocks }, { id: 'order', name: 'Order', icon: ListTree }, { id: 'images', name: 'Pictures', icon: ImagesIcon }, { id: 'designs', name: 'Designs', icon: LayoutTemplate },
  { id: 'brand', name: 'Brand', icon: Palette }, { id: 'fields', name: 'Fields', icon: Tags }, { id: 'check', name: 'Check', icon: CircleCheck },
]

function BlocksPanel() {
  const [q, setQ] = useState(''), saved = useSavedBlocks()
  useEffect(() => { if (!useSavedBlocks.getState().ready) void loadSavedBlocks() }, [])
  const hit = (t: string) => t.toLowerCase().includes(q.trim().toLowerCase()), groups = [...new Set(PIECES.map((p) => p.group))], kept = saved.list.filter((s) => hit(s.name))
  const shown = groups.map((g) => ({ g, list: PIECES.filter((p) => p.group === g && (hit(p.name) || hit(p.hint))) })).filter((x) => x.list.length)
  return (
    <>
      <PanelSearch value={q} onChange={setQ} placeholder="Search blocks" />
      {kept.length > 0 && <Group title="Saved blocks"><ul className="space-y-1.5">{kept.map((s) => (
        <li key={s.id} className="flex items-center gap-1 rounded-lg border border-line pr-1 hover:border-brand">
          <button type="button" draggable onDragStart={dragStart({ kind: 'new', section: isSection(s.block), make: () => fresh(s.block) })} onDragEnd={dragEnd} onClick={() => add(fresh(s.block))} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[13px]"><BookmarkCheck size={15} className="shrink-0 text-brand-deep" /><span className="truncate">{s.name}</span></button>
          <IconButton icon={Pencil} tip="none" size={13} className="size-7" label={`Rename ${s.name}`} onClick={() => void renameSaved(s)} /><IconButton icon={Trash2} tip="none" size={13} className="size-7" label={`Delete ${s.name}`} onClick={() => void dropSaved(s.id)} />
        </li>))}</ul></Group>}
      {shown.map(({ g, list }) => <Group key={g} title={g}><div className="grid grid-cols-2 gap-2">{list.map((p) => (
        <button key={p.id} type="button" title={p.hint} draggable onDragStart={dragStart({ kind: 'new', section: ['columns2', 'columns3', 'header', 'cta', 'footer'].includes(p.id), make: p.make })} onDragEnd={dragEnd} onClick={() => add(p.make())} className="cursor-grab rounded-lg border border-line px-3 py-2.5 text-left hover:border-brand hover:bg-brand-tint">
          <span className="block text-[13px] font-medium">{p.name}</span><span className="block text-[11px] leading-snug text-soft">{p.hint}</span>
        </button>))}</div></Group>)}
      {!shown.length && !kept.length && <p className="py-6 text-center text-[13px] text-soft">No block matches your search</p>}
      {!q && <p className="text-xs text-soft">Click to add a block after the selected one, or drag it to its place. Save a block from its toolbar to use it in other emails.</p>}
    </>
  )
}

const says = (b: EmailBlock): string => (b.type === 'heading' || b.type === 'text' ? plain(b.text) : b.type === 'button' ? b.button.label : b.type === 'product' ? b.name : 'pic' in b ? b.pic?.alt ?? '' : '').replace(/\s+/g, ' ').slice(0, 60)
/** The same email as a list: a way to find, select and move blocks without a mouse. */
function Order() {
  const { blocks } = useMail((s) => s.doc), selected = useMail((s) => s.selected), inside = selected ? spotOf(blocks, selected)?.parent : null, [open, setOpen] = useState<Set<string>>(new Set())
  const row = (b: EmailBlock, i: number, count: number, deep = false): ReactNode => {
    const wide = isSection(b) && (open.has(b.id) || inside === b.id)
    return (
      <li key={b.id}>
        <div className={cx('group flex items-center rounded-lg', deep && 'ml-5', b.id === selected ? 'bg-brand-tint text-brand-deep' : 'hover:bg-ground')}>
          {isSection(b) ? <button type="button" aria-label={`${wide ? 'Close' : 'Open'} ${nameOf(b)}`} aria-expanded={wide} onClick={() => setOpen((s) => { const n = new Set(s); if (!n.delete(b.id)) n.add(b.id); return n })} className="grid size-7 shrink-0 place-items-center"><ChevronRight size={14} className={cx('transition-transform', wide && 'rotate-90')} /></button> : <span className="w-2 shrink-0" />}
          <button type="button" aria-current={b.id === selected || undefined} onClick={() => { select(b.id); document.querySelector(`.mail-canvas [data-block="${b.id}"]`)?.scrollIntoView({ block: 'center' }) }} className="min-w-0 flex-1 py-2 pr-1 text-left text-[13px]"><span className="font-medium">{nameOf(b)}</span>{says(b) && <span className="block truncate text-xs text-soft">{says(b)}</span>}</button>
          <IconButton icon={ArrowUp} tip="none" size={13} className="size-7" label={`Move ${nameOf(b)} up`} disabled={!i} onClick={() => step(b.id, -1)} /><IconButton icon={ArrowDown} tip="none" size={13} className="size-7" label={`Move ${nameOf(b)} down`} disabled={i >= count - 1} onClick={() => step(b.id, 1)} />
        </div>
        {isSection(b) && wide && b.cols.map((c, k) => <div key={k}>{b.cols.length > 1 && <p className="ml-7 py-1 text-xs text-soft">Column {k + 1}{!c.length && ', empty'}</p>}<ul>{c.map((x, n) => row(x, n, c.length, true))}</ul></div>)}
      </li>
    )
  }
  return blocks.length ? <ul aria-label="Blocks in order">{blocks.map((b, i) => row(b, i, blocks.length))}</ul> : <p className="py-6 text-center text-[13px] text-soft">The blocks of your email are listed here</p>
}

function Images() {
  const [q, setQ] = useState(''), all = useWork().assets.filter((a) => !a.hidden && !a.trashedAt && isPicture(a)), shown = all.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <DropZone className="min-h-40">
      <UploadButton accept={IMAGE_ACCEPT} className="mb-3 w-full" label="Upload pictures" onDone={(a) => putPictures(a)} />
      <LibraryButton className="mb-3 w-full" />
      <FinderButton label="Find photos and graphics" start="photo" className="mb-3 w-full" />
      {all.length > 8 && <PanelSearch value={q} onChange={setQ} placeholder="Search pictures" />}
      {shown.length ? <div className="grid grid-cols-2 gap-3">{shown.slice(0, 200).map((a) => <MediaTile key={a.id} asset={a} onUse={(x) => putPictures([x])} drag={assetDrag([a.id])} />)}</div>
        : <p className="py-6 text-center text-[13px] text-soft">{all.length ? 'Nothing matches your search' : 'Pictures you upload anywhere in CANVIO show up here. Drop one on a picture in the email to replace it.'}</p>}
    </DropZone>
  )
}

/** Reading text stays readable, whatever the kit says. */
const legible = (c: string, on: string, or: string) => (contrast(c, on) >= 4.5 ? c : or)
function Brand() {
  const kit = useActiveBrandKit(), selected = useMail((s) => s.selected)
  if (!kit) return <NoKit />
  const tell = (text: string) => toast(text, 'success', { label: 'Undo', run: undo })
  const whole = (fonts: BrandKit['fonts'], c?: BrandStyle['colors']) => {
    const s = useMail.getState().doc.style, body = c?.background ?? s.body, accent = c?.accent ?? s.button
    setDoc({ style: { ...s, fontFamily: fonts.body, headingFont: fonts.heading, headingWeight: kit.weights.heading, ...(c ? { body, heading: legible(c.heading, body, readableOn(body)), text: legible(c.body, body, readableOn(body)), link: legible(accent, body, readableOn(body)), button: accent, buttonText: readableOn(accent) } : {}) } }, '')
    tell(c ? 'Style applied to the whole email' : 'Brand fonts applied to the whole email')
  }
  const colours = { background: kit.roles.background[0] ?? '#ffffff', heading: kit.roles.text[0] ?? kit.roles.primary[0] ?? '#1b1226', body: kit.roles.text[1] ?? kit.roles.text[0] ?? '#3b3347', accent: kit.roles.accent[0] ?? kit.roles.primary[0] ?? '#7100d6' }
  const color = (c: string) => {
    const e = useTyping.getState().editor, b = find(useMail.getState().doc.blocks, selected)
    if (e) { e.chain().focus().setColor(c).run(); return }
    if (!b) return toast('Select a block first, then pick a colour for it')
    if (b.type === 'heading' || b.type === 'text' || b.type === 'nav' || b.type === 'contact' || b.type === 'unsubscribe') patch(b.id, { look: { ...b.look, color: c } }, '')
    else if (b.type === 'button' || b.type === 'product') patch(b.id, { button: { ...b.button, bg: c, color: undefined } }, '')
    else if (b.type === 'divider' || b.type === 'social') patch(b.id, { color: c }, '')
    else if (b.type === 'video') patch(b.id, { play: c }, '')
    else patch(b.id, { box: { ...b.box, bg: c } }, '')
  }
  const use = (a: Asset) => {
    const { doc } = useMail.getState(), at = find(doc.blocks, selected)
    if ((at && ('pic' in at || at.type === 'gallery')) || ![...kit.files.logo, ...kit.files.altLogos].includes(a.id)) return putPictures([a])
    // A logo goes where the email has room for one.
    const spot = [...each(doc.blocks)].find((b) => b.type === 'logo')
    if (spot) { patch(spot.id, { pic: { ...picOf(a), alt: `${kit.name} logo` } }, ''); select(spot.id) }
    else add(block('logo', { pic: { ...picOf(a), alt: `${kit.name} logo` }, width: 26, align: 'left', href: '', box: box(20) }), { parent: null, col: 0, index: 0 })
  }
  return (
    <>
      <KitPicker />
      <Button variant="primary" className="mb-5 w-full" onClick={() => whole(kit.fonts, colours)}>Use this brand in the email</Button>
      <KitColors kit={kit} keepFocus onPick={color} hint="Colours the words you are typing, or the selected block." />
      <Group title="Fonts">
        <div className="mb-3 space-y-1.5 rounded-lg border border-line p-3">{([['Heading', 'heading'], ['Body text', 'body']] as const).map(([label, r]) => <p key={r} className="flex items-baseline justify-between gap-3"><span className="truncate text-base" style={{ fontFamily: `"${kit.fonts[r]}"`, fontWeight: kit.weights[r] }}>{kit.fonts[r]}</span><span className="text-xs text-soft">{label}</span></p>)}</div>
        <Button className="w-full" onClick={() => whole(kit.fonts)}>Use these fonts</Button><p className="mt-2 text-xs text-soft">Gmail and Outlook show Arial or Georgia when they do not have a font.</p>
      </Group>
      <Styles kit={kit} onApply={(s) => whole(s.fonts, s.colors)} />
      <KitFiles kit={kit} accepts={isPicture} onUse={use} />
    </>
  )
}

/** Chooses the spreadsheet with the people, and which column fills which field. */
function PeopleDialog({ onClose }: { onClose: () => void }) {
  const doc = useMail((s) => s.doc), books = useWork().designs.filter((d) => d.kind === 'sheet' && !d.trashedAt), was = doc.people
  const [id, setId] = useState(books.some((b) => b.id === was?.id) ? was!.id : ''), [lists, setLists] = useState<List[] | null>(null), [sheet, setSheet] = useState(was?.sheet ?? ''), [match, setMatch] = useState<Record<string, string>>(was?.match ?? {}), [bad, setBad] = useState('')
  useEffect(() => {
    if (!id) return
    let live = true
    setLists(null); setBad('')
    void readLists(id).then((l) => { if (!live) return; if (!l?.length) { setBad('This spreadsheet could not be opened'); return } setLists(l); const now = l.find((x) => x.sheet === sheet) ?? l.find((x) => x.rows.length) ?? l[0]; setSheet(now.sheet); setMatch((m) => guess(doc.fields, now.columns, m)) }, (e) => live && setBad(errorMessage(e)))
    return () => { live = false }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- reads again only for another spreadsheet
  }, [id])
  const list = lists?.find((l) => l.sheet === sheet), extra = list ? list.columns.filter((c) => !Object.values(match).includes(c)) : []
  const save = () => {
    setDoc({ people: { id, sheet, match: Object.fromEntries(Object.entries(match).filter(([, c]) => c)) } }, '')
    onClose()
  }
  return (
    <Modal title="People from a spreadsheet" width={520} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!list || !list.rows.length} onClick={save}>Use this list</Button></>}>
      {!books.length ? <p className="text-sm text-soft">You have no spreadsheets yet. <Link to="/sheets" className="text-brand-deep underline">Make one in Sheets</Link> with a row for every person, and names such as "First name" and "Email" on top.</p> : (
        <div className="space-y-4">
          <p className="text-[13px] text-soft">Use the list to preview the email for real people and to make a file for each of them. The people stay in the spreadsheet and are not copied into the email.</p>
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Spreadsheet</span><select className="field" value={id} onChange={(e) => setId(e.target.value)}><option value="" disabled>Choose a spreadsheet</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
          {bad && <p role="alert" className="text-[13px] text-danger">{bad}</p>}
          {id && !lists && !bad && <Spinner label="Reading the spreadsheet" />}
          {lists && lists.length > 1 && <label className="block text-[13px]"><span className="mb-1 block text-soft">Sheet</span><select className="field" value={sheet} onChange={(e) => { setSheet(e.target.value); setMatch(guess(doc.fields, lists.find((l) => l.sheet === e.target.value)!.columns)) }}>{lists.map((l) => <option key={l.sheet} value={l.sheet}>{l.name}</option>)}</select></label>}
          {list && (list.rows.length ? <>
            <p className="text-[13px]">{list.rows.length.toLocaleString()} {list.rows.length === 1 ? 'person' : 'people'} found</p>
            <fieldset className="space-y-1.5"><legend className="mb-1.5 text-[13px] text-soft">Which column fills each field</legend>{doc.fields.map((f) => <label key={f.key} className="flex items-center gap-3 text-[13px]"><span className="w-32 shrink-0 truncate">{f.label}</span><select className="field" value={match[f.key] ?? ''} onChange={(e) => setMatch({ ...match, [f.key]: e.target.value })}><option value="">Not in the list</option>{list.columns.map((c) => <option key={c}>{c}</option>)}</select></label>)}</fieldset>
            {extra.length > 0 && <div><p className="mb-1.5 text-[13px] text-soft">Make a field for another column</p><div className="flex flex-wrap gap-1.5">{extra.map((c) => <button key={c} type="button" className="inline-flex h-8 items-center gap-1 rounded-full border border-field px-3 text-[13px] hover:border-brand" onClick={() => { const key = addField(c); if (key) setMatch({ ...match, [key]: c }) }}><Plus size={13} />{c}</button>)}</div></div>}
          </> : <p className="rounded-lg bg-ground p-3 text-[13px]">This sheet needs the names of its columns in one row and a person in every row below.</p>)}
        </div>
      )}
    </Modal>
  )
}
function addField(label: string): string | null {
  const { fields } = useMail.getState().doc, key = fieldKey(label)
  if (!key || isSystem(key)) { toast('Use a name with letters, such as "Order number"', 'error'); return null }
  if (fields.some((f) => f.key === key)) { toast('That field is already there', 'error'); return null }
  setDoc({ fields: [...fields, { key, label: label.trim().slice(0, 60), fallback: '', sample: '', custom: true }] }, '')
  return key
}

function Fields() {
  const doc = useMail((s) => s.doc), books = useWork().designs, [name, setName] = useState(''), [open, setOpen] = useState(''), [people, setPeople] = useState(false)
  const book = doc.people && books.find((d) => d.id === doc.people!.id && !d.trashedAt)
  const put = (key: string, p: object) => setDoc({ fields: doc.fields.map((f) => (f.key === key ? { ...f, ...p } : f)) }, `field:${key}:${Object.keys(p).join()}`)
  const insert = (key: string) => {
    const e = useTyping.getState().editor
    if (e) e.chain().focus().insertContent(`{{${key}}}`).run()
    else void navigator.clipboard.writeText(`{{${key}}}`).then(() => toast(`{{${key}}} copied. Paste it where it belongs.`), () => toast(`Type {{${key}}} where it belongs`))
  }
  return (
    <>
      <p className="mb-4 text-[13px] text-soft">A field is filled in for every reader. Click into a text, then insert one here. The fallback shows when nothing is known.</p>
      <ul className="mb-4 space-y-1.5">{doc.fields.map((f) => (
        <li key={f.key} className="rounded-lg border border-line">
          <div className="flex items-center gap-1 py-1 pl-3 pr-1"><button type="button" aria-expanded={open === f.key} onClick={() => setOpen(open === f.key ? '' : f.key)} className="min-w-0 flex-1 text-left"><span className="block truncate text-[13px] font-medium">{f.label}</span><span className="block truncate text-xs text-soft">{f.fallback ? `Or "${f.fallback}"` : 'No fallback'}</span></button><Button size="sm" onMouseDown={(e) => e.preventDefault()} aria-label={`Insert ${f.label}`} onClick={() => insert(f.key)}>Insert</Button></div>
          {open === f.key && <div className="space-y-3 border-t border-line p-3">
            <Words label="Fallback" value={f.fallback} max={80} onChange={(v) => put(f.key, { fallback: v.replace(/[{}|]/g, '') })} placeholder="there" hint={f.key === 'first_name' ? 'Turns "Hi ," into "Hi there,".' : undefined} /><Words label="Sample for the preview" value={f.sample} max={120} onChange={(sample) => put(f.key, { sample })} />
            <p className="text-xs text-soft">Written as <code className="rounded bg-ground px-1">{`{{${f.key}}}`}</code></p>
            {f.custom && <Button size="sm" icon={Trash2} onClick={() => setDoc({ fields: doc.fields.filter((x) => x.key !== f.key) }, '')}>Remove this field</Button>}
          </div>}
        </li>))}</ul>
      <form className="mb-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() && addField(name)) setName('') }}><input aria-label="Name of a new field" className="field min-w-0 flex-1" placeholder="New field, like Order number" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" icon={Plus}>Add</Button></form>
      <Group title="Links your sending service fills in"><ul className="space-y-1">{SYSTEM.map((s) => <li key={s.key} className="flex items-center justify-between gap-2 text-[13px]"><span className="min-w-0">{s.label}</span><Button size="sm" onMouseDown={(e) => e.preventDefault()} aria-label={`Insert ${s.label}`} onClick={() => { const e = useTyping.getState().editor; if (e) e.chain().focus().insertContent([{ type: 'text', text: s.key === 'unsubscribe_link' ? 'Unsubscribe' : s.key === 'preferences_link' ? 'Change what you get' : 'Read online', marks: [{ type: 'link', attrs: { href: `{{${s.key}}}` } }] }]).run(); else insert(s.key) }}>Insert</Button></li>)}</ul></Group>
      <Group title="People"><p className="mb-3 text-[13px] text-soft">{book ? <>From <Link className="text-brand-deep underline" to={`/sheet/${book.id}`}>{book.title}</Link></> : doc.people ? 'The spreadsheet with the people is gone or not shared with you.' : 'Link a spreadsheet to preview the email for the people in it.'}</p>
        <div className="flex gap-2"><Button size="sm" icon={Table2} onClick={() => setPeople(true)}>{doc.people ? 'Change' : 'Choose a spreadsheet'}</Button>{doc.people && <Button size="sm" onClick={() => setDoc({ people: undefined }, '')}>Unlink</Button>}</div></Group>
      {people && <PeopleDialog onClose={() => setPeople(false)} />}
    </>
  )
}

const LEVELS = { error: { icon: CircleAlert, name: 'Fix first', tone: 'text-danger' }, warning: { icon: TriangleAlert, name: 'Worth fixing', tone: 'text-amber-700' }, tip: { icon: Info, name: 'Tips', tone: 'text-soft' } } as const
function Check({ issues }: { issues: Issue[] }) {
  const marketing = useMail((s) => s.doc.marketing)
  return (
    <>
      {!issues.some((i) => i.level !== 'tip') && <p className="mb-4 flex gap-2 rounded-lg bg-emerald-50 p-3 text-[13px] text-emerald-900"><CircleCheck size={16} className="mt-0.5 shrink-0" />Nothing in the way. Send yourself a test before you send it to others.</p>}
      {(['error', 'warning', 'tip'] as const).map((l) => { const list = issues.filter((i) => i.level === l), L = LEVELS[l]; return list.length > 0 && <Group key={l} title={`${L.name} (${list.length})`}><ul className="space-y-1.5">{list.map((i, k) => (
        <li key={k}><button type="button" disabled={!i.block} onClick={() => { select(i.block!); useMail.setState({ settings: true }); document.querySelector(`.mail-canvas [data-block="${i.block}"]`)?.scrollIntoView({ block: 'center' }) }} className="flex w-full gap-2 rounded-lg border border-line p-2.5 text-left text-[13px] enabled:hover:border-brand"><L.icon size={15} className={cx('mt-0.5 shrink-0', L.tone)} /><span><span className="block">{i.text}</span>{i.fix && <span className="mt-0.5 block text-xs text-soft">{i.fix}</span>}</span></button></li>))}</ul></Group> })}
      <LinkCheck />
      {marketing && <p className="rounded-lg bg-ground p-3 text-xs text-soft">These checks help, but they are not legal advice. Rules such as GDPR and CAN-SPAM also cover who you may write to and how you store their data.</p>}
    </>
  )
}

const BODY: Record<Exclude<Panel, 'check'>, () => ReactNode> = { blocks: BlocksPanel, order: Order, images: Images, designs: () => <PagePicker where="an email" onUse={putPictures} />, brand: Brand, fields: Fields }
export function Panels({ issues }: { issues: Issue[] }) {
  const panel = useMail((s) => s.panel), Body = panel && panel !== 'check' ? BODY[panel] : null, bad = issues.filter((i) => i.level === 'error').length
  return (
    <div className="flex shrink-0 flex-col-reverse border-line max-md:border-t md:flex-row md:border-r">
      <Strip as="nav" aria-label="Tools" className="flex shrink-0 bg-card p-1.5 md:w-18 md:flex-col md:gap-0.5">
        {TABS.map((t) => <button key={t.id} type="button" aria-pressed={panel === t.id} onClick={() => useMail.setState({ panel: panel === t.id ? null : t.id })} className={cx('relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] max-sm:px-0 max-sm:text-[10px] md:min-w-0 md:flex-none', panel === t.id ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground hover:text-ink')}><t.icon size={17} />{t.name}{t.id === 'check' && bad > 0 && <span aria-hidden className="absolute right-3 top-1.5 size-2 rounded-full bg-danger" />}</button>)}
        <button type="button" onClick={() => useMail.setState({ settings: true, panel: innerWidth < 768 ? null : panel })} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] max-sm:px-0 max-sm:text-[10px] text-soft hover:bg-ground hover:text-ink md:min-w-0 md:flex-none xl:hidden"><Settings2 size={17} />Edit</button>
      </Strip>
      {panel && (
        <aside aria-label={TABS.find((t) => t.id === panel)!.name} className="flex min-h-0 flex-col border-line bg-card max-md:h-[46dvh] max-md:border-b md:w-70 md:border-l">
          <header className="flex shrink-0 items-center justify-between py-2 pl-4 pr-2"><h2 className="text-sm font-semibold">{TABS.find((t) => t.id === panel)!.name}</h2><IconButton icon={X} label="Close panel" tip="none" onClick={() => useMail.setState({ panel: null })} /></header>
          {/* oxlint-disable-next-line react/static-components -- picked from a fixed list, not made here */}
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6">{Body ? <Body /> : <Check issues={issues} />}</div>
        </aside>
      )}
    </div>
  )
}
