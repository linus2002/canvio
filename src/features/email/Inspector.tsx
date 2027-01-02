import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, IconButton, NumberField, Segmented, Slider, Toggle } from '@/components/ui'
import { Group } from '@/editor/sidebar/parts'
import { FinderButton } from '@/features/discover/Finder'
import { UploadButton } from '@/features/uploads/DropZone'
import { AssetFace } from '@/features/uploads/MediaGrid'
import { IMAGE_ACCEPT } from '@/services/assets'
import { useLibrary } from '@/stores/library'
import type { EmailBlock, EmailBox, EmailButton, EmailPic, SocialKind } from '@/types'
import { cx } from '@/utils'
import { choosePicture } from './Canvas'
import { FromVideo } from './fromVideo'
import { typeOf } from './html'
import { SOCIALS, nameOf } from './model'
import { artUrl, isArt } from './pictures'
import { edit, patch, select, setDoc, setStyle, useMail, putPictures, useSelected } from './store'
import { ALIGNS, Address, LINES, LookFields, MailFont, Swatch, WEIGHTS, Words } from './controls'

/* Settings of the selected block, or of the whole email when nothing is selected. */

type Of<T extends EmailBlock['type']> = Extract<EmailBlock, { type: T }>

function Face({ id, className }: { id: string; className?: string }) {
  const a = useLibrary((s) => s.assets.find((x) => x.id === id))
  return <span className={cx('check grid shrink-0 place-items-center overflow-hidden rounded-lg bg-ground', className)}>{isArt(id) ? <img src={artUrl(id)} alt="" className="max-h-full max-w-full" /> : a ? <AssetFace asset={a} /> : <span className="px-1 text-center text-[11px] text-soft">Missing</span>}</span>
}
function Alt({ pic, onChange, label = 'Description' }: { pic: EmailPic; onChange: (p: EmailPic) => void; label?: string }) {
  return (
    <div className="space-y-2.5">
      {!pic.decor && <Words label={label} value={pic.alt} max={400} onChange={(alt) => onChange({ ...pic, alt })} placeholder="What the picture shows" hint="Read aloud, and shown when pictures are blocked." />}
      <Toggle label="Only decoration" checked={!!pic.decor} onChange={(decor) => onChange({ ...pic, decor: decor || undefined })} />
    </div>
  )
}
function PictureFields({ b }: { b: Of<'image' | 'logo' | 'video' | 'product'> }) {
  return (
    <Group title="Picture">
      {b.pic ? <div className="mb-3 flex items-center gap-3"><Face id={b.pic.assetId} className="size-16" /><span className="text-xs text-soft">{b.pic.w} by {b.pic.h} pixels<br />Made smaller for email when you download</span></div> : null}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button size="sm" icon={ImagePlus} onClick={() => choosePicture(b.id)}>{b.pic ? 'Replace' : 'Choose'}</Button>
        <UploadButton size="sm" variant="outline" accept={IMAGE_ACCEPT} label="Upload" multiple={false} onDone={(l) => putPictures(l, undefined, b.id)} />
      </div>
      <FinderButton label="Find photos and graphics" start="photo" className="mb-3 w-full" />
      {b.pic && <Alt pic={b.pic} onChange={(pic) => patch(b.id, { pic }, `${b.id}:alt`)} />}
      {b.pic && <Button size="sm" className="mt-3" onClick={() => patch(b.id, { pic: null }, '')}>Remove the picture</Button>}
    </Group>
  )
}

function ButtonFields({ id, button: k, onChange, none }: { id: string; button: EmailButton; onChange: (b: EmailButton, key: string) => void; none?: string }) {
  const s = useMail((x) => x.doc.style), put = (p: Partial<EmailButton>) => onChange({ ...k, ...p }, `${id}:button:${Object.keys(p).join()}`)
  return (
    <Group title="Button">
      <div className="space-y-3">
        <Words label="Words" value={k.label} max={80} onChange={(label) => put({ label })} hint={none} />
        <Address value={k.href} onChange={(href) => put({ href })} />
        <Swatch label="Button colour" value={k.bg} or={s.button} onChange={(bg) => put({ bg })} />
        <Swatch label="Words colour" value={k.color} or={s.buttonText} onChange={(color) => put({ color })} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Corner radius" suffix="px" min={0} max={60} value={k.radius ?? s.buttonRadius} onCommit={(radius) => put({ radius })} />
          <NumberField label="Text size" suffix="px" min={10} max={40} value={k.size ?? s.size} onCommit={(size) => put({ size })} />
          <NumberField label="Room at the sides" suffix="px" min={0} max={80} value={k.padX ?? 26} onCommit={(padX) => put({ padX })} />
          <NumberField label="Room above and below" suffix="px" min={0} max={40} value={k.padY ?? 13} onCommit={(padY) => put({ padY })} />
          <NumberField label="Border" suffix="px" min={0} max={10} value={k.border?.width ?? 0} onCommit={(w) => put({ border: w ? { width: w, color: k.border?.color ?? s.button } : undefined })} />
        </div>
        {k.border && <Swatch label="Border colour" value={k.border.color} onChange={(c) => c && put({ border: { ...k.border!, color: c } })} />}
        <Toggle label="Full width" checked={!!k.full} onChange={(full) => put({ full: full || undefined })} />
      </div>
    </Group>
  )
}

function Rows<T>({ list, onChange, children, add, max = 12, label }: { list: T[]; onChange: (l: T[]) => void; children: (x: T, put: (p: Partial<T>) => void, i: number) => ReactNode; add: () => T | null; max?: number; label: string }) {
  const swap = (i: number, j: number) => { const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div className="space-y-2.5">
      {list.map((x, i) => (
        <div key={i} className="rounded-lg border border-line p-2.5">
          {children(x, (p) => onChange(list.map((y, k) => (k === i ? { ...y, ...p } : y))), i)}
          <div className="mt-2 flex justify-end gap-0.5">
            <IconButton icon={ArrowUp} tip="none" size={14} className="size-7" label={`Move ${label} ${i + 1} up`} disabled={!i} onClick={() => swap(i, i - 1)} />
            <IconButton icon={ArrowDown} tip="none" size={14} className="size-7" label={`Move ${label} ${i + 1} down`} disabled={i === list.length - 1} onClick={() => swap(i, i + 1)} />
            <IconButton icon={Trash2} tip="none" size={14} className="size-7" label={`Remove ${label} ${i + 1}`} onClick={() => onChange(list.filter((_, k) => k !== i))} />
          </div>
        </div>
      ))}
      {list.length < max && <Button size="sm" icon={Plus} onClick={() => { const n = add(); if (n) onChange([...list, n]) }}>Add {label}</Button>}
    </div>
  )
}

function Content({ b }: { b: EmailBlock }) {
  const doc = useMail((s) => s.doc), s = doc.style
  const put = (p: object) => patch(b.id, p), look = (l: object) => patch(b.id, { look: l }, `${b.id}:look`), base = (level?: 1 | 2 | 3) => typeOf(s, {}, level)
  switch (b.type) {
    case 'heading': return <>
      <Group title="Heading"><Segmented label="Size of heading" value={String(b.level)} options={[{ value: '1', label: 'Large' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Small' }]} onChange={(v) => put({ level: Number(v) })} /><p className="mt-2 text-xs text-soft">Click the words in the email to change them.</p></Group>
      <Group title="Text style"><LookFields look={b.look} base={base(b.level)} onChange={look} /></Group>
    </>
    case 'text': return <Group title="Text style"><p className="mb-3 text-xs text-soft">Click the words in the email to change them. This sets the look of the whole block.</p><LookFields look={b.look} base={base()} onChange={look} /></Group>
    case 'image': case 'logo': return <>
      <PictureFields b={b} />
      <Group title="Size and place"><div className="space-y-3">
        <Slider label="Width" value={b.width} min={5} max={100} format={(v) => `${Math.round(v)}%`} onChange={(width) => put({ width })} />
        <Segmented label="Alignment" value={b.align} options={ALIGNS} onChange={(align) => put({ align })} />
        <NumberField label="Corner radius" suffix="px" min={0} max={300} value={b.radius ?? 0} onCommit={(radius) => put({ radius: radius || undefined })} />
      </div></Group>
      <Group title="Link"><Address label="Opens when clicked" value={b.href} onChange={(href) => put({ href })} /></Group>
    </>
    case 'video': return <>
      <Group title="Video"><Address label="Address of the video" value={b.href} onChange={(href) => put({ href })} placeholder="https://youtube.com/watch?v=…" /><p className="mt-2 text-xs text-soft">Mailboxes do not play videos. Readers see this picture and the video opens in their browser.</p></Group>
      <FromVideo id={b.id} />
      <PictureFields b={b} />
      <Group title="Look"><div className="space-y-3"><Swatch label="Play button" value={b.play} onChange={(play) => play && put({ play })} /><NumberField label="Corner radius" suffix="px" min={0} max={60} value={b.radius ?? 0} onCommit={(radius) => put({ radius: radius || undefined })} /></div></Group>
    </>
    case 'button': return <>
      <ButtonFields id={b.id} button={b.button} onChange={(button, key) => patch(b.id, { button }, key)} />
      <Group title="Text style"><div className="space-y-3"><Segmented label="Alignment" value={b.look.align ?? 'left'} options={ALIGNS} onChange={(align) => look({ ...b.look, align })} /><MailFont wide value={b.look.fontFamily ?? s.fontFamily} onChange={(fontFamily) => look({ ...b.look, fontFamily })} />
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Weight</span><select className="field" value={b.look.weight ?? 600} onChange={(e) => look({ ...b.look, weight: Number(e.target.value) })}>{WEIGHTS.map((w) => <option key={w} value={w}>{{ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[w]}</option>)}</select></label></div></Group>
    </>
    case 'product': return <>
      <Group title="Product"><div className="space-y-3">
        <Words label="Name" value={b.name} max={160} onChange={(name) => put({ name })} /><Words label="About it" lines={3} max={1000} value={b.text} onChange={(text) => put({ text })} />
        <div className="grid grid-cols-2 gap-3"><Words label="Price" value={b.price} max={40} onChange={(price) => put({ price })} /><Words label="Price before" value={b.was} max={40} onChange={(was) => put({ was })} /></div>
        <Segmented label="Picture position" value={b.layout} options={[{ value: 'top', label: 'Picture on top' }, { value: 'side', label: 'Beside it' }]} onChange={(layout) => put({ layout })} />
      </div></Group>
      <PictureFields b={b} />
      <ButtonFields id={b.id} button={b.button} none="Leave empty for no button." onChange={(button, key) => patch(b.id, { button }, key)} />
      <Group title="Text style"><LookFields look={b.look} base={base()} onChange={look} /></Group>
    </>
    case 'gallery': return <>
      <Group title="Pictures" action={<span className="text-xs text-soft">{b.pics.length} of 24</span>}>
        <div className="mb-3 grid grid-cols-2 gap-2"><Button size="sm" icon={ImagePlus} onClick={() => choosePicture(b.id)}>Choose</Button><UploadButton size="sm" variant="outline" accept={IMAGE_ACCEPT} label="Upload" onDone={(l) => putPictures(l, undefined, b.id)} /></div>
        {b.pics.length > 0 && <Rows list={b.pics} label="picture" max={0} add={() => null} onChange={(pics) => patch(b.id, { pics }, `${b.id}:pics`)}>{(p, set, i) => <div className="space-y-2.5"><Face id={p.assetId} className="h-20 w-full" /><Alt pic={p} label={`Description of picture ${i + 1}`} onChange={set} /><Address value={p.href ?? ''} onChange={(href) => set({ href: href || undefined })} /></div>}</Rows>}
      </Group>
      <Group title="Layout"><div className="space-y-3"><Segmented label="Pictures in a row" value={String(b.columns)} options={['2', '3', '4'].map((v) => ({ value: v, label: `${v} in a row` }))} onChange={(v) => put({ columns: Number(v) })} /><Slider label="Space between" value={b.gap} min={0} max={40} format={(v) => `${v} px`} onChange={(gap) => put({ gap })} /><NumberField label="Corner radius" suffix="px" min={0} max={60} value={b.radius ?? 0} onCommit={(radius) => put({ radius: radius || undefined })} /></div></Group>
    </>
    case 'nav': return <>
      <Group title="Links"><Rows list={b.links} label="link" add={() => ({ label: 'New link', href: '' })} onChange={(links) => patch(b.id, { links }, `${b.id}:links`)}>{(l, set) => <div className="space-y-2"><Words label="Words" value={l.label} max={80} onChange={(label) => set({ label })} /><Address value={l.href} onChange={(href) => set({ href })} /></div>}</Rows></Group>
      <Group title="Look"><div className="space-y-3"><Slider label="Space between" value={b.gap} min={0} max={60} format={(v) => `${v} px`} onChange={(gap) => put({ gap })} /><LookFields look={b.look} base={{ ...base(), weight: 600 }} onChange={look} /></div></Group>
    </>
    case 'social': return <>
      <Group title="Pages"><Rows list={b.links} label="page" add={() => { const free = (Object.keys(SOCIALS) as SocialKind[]).find((k) => !b.links.some((l) => l.kind === k)) ?? 'website'; return { kind: free, href: '' } }} onChange={(links) => patch(b.id, { links }, `${b.id}:links`)}>{(l, set, i) => <div className="space-y-2"><label className="block text-[13px]"><span className="sr-only">Page {i + 1}</span><select className="field" value={l.kind} onChange={(e) => set({ kind: e.target.value as SocialKind })}>{Object.entries(SOCIALS).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select></label><Address label={`${SOCIALS[l.kind].name} address`} placeholder={SOCIALS[l.kind].hint} value={l.href} onChange={(href) => set({ href })} /></div>}</Rows><p className="mt-2 text-xs text-soft">Icons without an address are left out of the email.</p></Group>
      <Group title="Look"><div className="space-y-3">
        <Segmented label="Shape" value={b.shape} options={[{ value: 'circle', label: 'Round' }, { value: 'square', label: 'Square' }, { value: 'plain', label: 'Plain' }]} onChange={(shape) => put({ shape })} />
        <Segmented label="Alignment" value={b.align} options={ALIGNS} onChange={(align) => put({ align })} />
        <Slider label="Size" value={b.size} min={16} max={64} format={(v) => `${v} px`} onChange={(size) => put({ size })} /><Slider label="Space between" value={b.gap} min={0} max={40} format={(v) => `${v} px`} onChange={(gap) => put({ gap })} />
        <Swatch label="One colour for all" value={b.color} none="Each has its own" onChange={(color) => put({ color })} />
      </div></Group>
    </>
    case 'divider': return <Group title="Line"><div className="space-y-3"><Segmented label="Line style" value={b.style} options={LINES} onChange={(style) => put({ style })} /><Slider label="Thickness" value={b.thick} min={1} max={20} format={(v) => `${v} px`} onChange={(thick) => put({ thick })} /><Slider label="Width" value={b.width} min={5} max={100} format={(v) => `${v}%`} onChange={(width) => put({ width })} /><Swatch label="Colour" value={b.color} onChange={(color) => color && put({ color })} /></div></Group>
    case 'spacer': return <Group title="Empty room"><Slider label="Height" value={b.height} min={4} max={200} format={(v) => `${v} px`} onChange={(height) => put({ height })} /></Group>
    case 'contact': return <>
      <Group title="Contact"><div className="space-y-3"><Words label="Company" value={b.company} onChange={(company) => put({ company })} /><Words label="Postal address" lines={2} max={500} value={b.address} onChange={(address) => put({ address })} hint="Many countries ask for this in marketing emails." /><Words label="Phone" value={b.phone} max={60} onChange={(phone) => put({ phone })} /><Words label="Email" value={b.email} max={200} onChange={(email) => put({ email })} /><Words label="Website" value={b.site} onChange={(site) => put({ site })} /></div></Group>
      <Group title="Text style"><LookFields look={b.look} base={base()} onChange={look} /></Group>
    </>
    case 'unsubscribe': return <>
      <Group title="Unsubscribe"><div className="space-y-3"><Words label="Why they get this email" lines={3} max={800} value={b.note} onChange={(note) => put({ note })} /><Words label="Words of the link" value={b.label} max={80} onChange={(label) => put({ label })} /><Address value={b.href} onChange={(href) => put({ href })} /><Words label="Link to preferences" value={b.prefs} max={80} onChange={(prefs) => put({ prefs })} hint="Leave empty to leave it out." /><Words label="Link to the online version" value={b.online} max={80} onChange={(online) => put({ online })} hint="Leave empty to leave it out." /></div>
        <p className="mt-3 rounded-lg bg-ground p-2.5 text-xs text-soft">Your sending service fills in these links when the email goes out. Choose it when you download, or type an address of your own. What the law asks for differs by country, so check the rules that apply to you.</p></Group>
      <Group title="Text style"><LookFields look={b.look} base={base()} onChange={look} /></Group>
    </>
    case 'columns': {
      const n = b.cols.length, setCount = (count: number) => edit(b.id, (x) => {
        if (x.type !== 'columns') return x
        // Nothing gets lost: what was in a column that goes moves to the one before it.
        const cols = count > n ? [...x.cols, ...Array.from({ length: count - n }, () => [])] : [...x.cols.slice(0, count - 1), x.cols.slice(count - 1).flat()]
        return { ...x, cols, widths: cols.map(() => Math.round(10000 / count) / 100) }
      })
      const SPLITS: [string, number[]][] = n === 2 ? [['Equal', [50, 50]], ['Wide left', [67, 33]], ['Wide right', [33, 67]]] : n === 3 ? [['Equal', [33.33, 33.33, 33.33]], ['Wide middle', [25, 50, 25]]] : []
      return <>
        <Group title="Columns"><div className="space-y-3">
          <Words label="Name of this section" value={b.name} max={60} onChange={(name) => put({ name })} />
          <Segmented label="Number of columns" value={String(n)} options={['1', '2', '3'].map((v) => ({ value: v, label: v }))} onChange={(v) => setCount(Number(v))} />
          {SPLITS.length > 0 && <div className="grid grid-cols-3 gap-1.5">{SPLITS.map(([name, w]) => <button key={name} type="button" aria-label={name} title={name} aria-pressed={w.every((x, i) => Math.abs(x - b.widths[i]) < 1)} onClick={() => put({ widths: w })} className={cx('flex h-9 gap-1 rounded-lg border p-1.5', w.every((x, i) => Math.abs(x - b.widths[i]) < 1) ? 'border-brand bg-brand-tint' : 'border-field hover:bg-ground')}>{w.map((x, i) => <span key={i} className="h-full rounded-sm bg-brand/35" style={{ width: `${x}%` }} />)}</button>)}</div>}
          {n > 1 && <><Slider label="Space between" value={b.gap} min={0} max={80} format={(v) => `${v} px`} onChange={(gap) => put({ gap })} />
            <Segmented label="Line up at the" value={b.valign} options={[{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} onChange={(valign) => put({ valign })} />
            <Toggle label="Stack on phones" checked={b.stack} onChange={(stack) => put({ stack })} /></>}
        </div></Group>
      </>
    }
  }
}

function BoxFields({ b }: { b: EmailBlock }) {
  const x = b.box, [all, setAll] = useState(false), put = (p: Partial<EmailBox>) => patch(b.id, { box: Object.fromEntries(Object.entries({ ...x, ...p }).filter(([, v]) => v !== undefined)) }, `${b.id}:box:${Object.keys(p).join()}`)
  const o = x.outer ?? { top: 0, side: 0, bottom: 0 }, outer = (p: Partial<typeof o>) => { const n = { ...o, ...p }; put({ outer: n.top || n.side || n.bottom ? n : undefined }) }
  const even = x.left === x.right
  return (
    <>
      <Group title="Spacing inside" action={<button type="button" aria-expanded={all || !even} className="text-xs text-brand-deep hover:underline" onClick={() => setAll(!all)}>{all ? 'Less' : 'Each side'}</button>}>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Top" suffix="px" min={0} max={160} value={x.top} onCommit={(top) => put({ top })} /><NumberField label="Bottom" suffix="px" min={0} max={160} value={x.bottom} onCommit={(bottom) => put({ bottom })} />
          {all || !even ? <><NumberField label="Left" suffix="px" min={0} max={160} value={x.left} onCommit={(left) => put({ left })} /><NumberField label="Right" suffix="px" min={0} max={160} value={x.right} onCommit={(right) => put({ right })} /></> : <NumberField label="Left and right" suffix="px" min={0} max={160} value={x.left} onCommit={(v) => put({ left: v, right: v })} />}
        </div>
      </Group>
      <Group title="Background and border"><div className="space-y-3">
        <Swatch label="Background" value={x.bg} none="None" onChange={(bg) => put({ bg })} />
        <div className="grid grid-cols-2 gap-3"><NumberField label="Border" suffix="px" min={0} max={20} value={x.border?.width ?? 0} onCommit={(w) => put({ border: w ? { width: w, color: x.border?.color ?? '#d9d0e3', style: x.border?.style ?? 'solid' } : undefined })} /><NumberField label="Corner radius" suffix="px" min={0} max={60} value={x.radius ?? 0} onCommit={(r) => put({ radius: r || undefined })} /></div>
        {x.border && <><Segmented label="Border style" value={x.border.style} options={LINES} onChange={(style) => put({ border: { ...x.border!, style } })} /><Swatch label="Border colour" value={x.border.color} onChange={(c) => c && put({ border: { ...x.border!, color: c } })} /></>}
      </div></Group>
      <Group title="Space around"><div className="grid grid-cols-3 gap-2"><NumberField label="Above" min={0} max={80} value={o.top} onCommit={(top) => outer({ top })} /><NumberField label="Sides" min={0} max={80} value={o.side} onCommit={(side) => outer({ side })} /><NumberField label="Below" min={0} max={80} value={o.bottom} onCommit={(bottom) => outer({ bottom })} /></div></Group>
      <Group title="Show on"><Segmented label="Show on" value={b.hide ?? 'all'} options={[{ value: 'all', label: 'All' }, { value: 'phone', label: 'Computers' }, { value: 'computer', label: 'Phones' }]} onChange={(v) => patch(b.id, { hide: v === 'all' ? undefined : v }, '')} />{b.hide && <p className="mt-2 text-xs text-soft">Some mailboxes ignore this. {b.hide === 'phone' ? 'They show the block everywhere.' : 'They leave the block out.'}</p>}</Group>
    </>
  )
}

const LANGS: [string, string][] = [['en', 'English'], ['nl', 'Dutch'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['pt', 'Portuguese'], ['fil', 'Filipino'], ['id', 'Indonesian'], ['ms', 'Malay'], ['vi', 'Vietnamese'], ['th', 'Thai'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['pl', 'Polish'], ['sv', 'Swedish'], ['tr', 'Turkish'], ['uk', 'Ukrainian']]
function Whole() {
  const doc = useMail((s) => s.doc), s = doc.style
  return (
    <>
      <p className="mb-5 text-xs text-soft">These apply to the whole email. Select a block to change just that one.</p>
      <Group title="Layout"><div className="space-y-3">
        <NumberField label="Content width" suffix="px" min={320} max={800} value={s.width} onCommit={(width) => setStyle({ width: Math.round(width) })} /><p className="text-xs text-soft">600 pixels fits almost every mailbox.</p>
        <Swatch label="Around the email" value={s.page} onChange={(page) => page && setStyle({ page })} /><Swatch label="Email background" value={s.body} onChange={(body) => body && setStyle({ body })} />
        <NumberField label="Corner radius" suffix="px" min={0} max={40} value={s.radius} onCommit={(radius) => setStyle({ radius })} />
      </div></Group>
      <Group title="Text"><div className="space-y-3">
        <MailFont wide value={s.fontFamily} onChange={(fontFamily) => setStyle({ fontFamily })} />
        <div className="grid grid-cols-2 gap-3"><NumberField label="Size" suffix="px" min={10} max={28} value={s.size} onCommit={(size) => setStyle({ size: Math.round(size) })} /><NumberField label="Line height" min={1} max={2.4} value={s.line} onCommit={(line) => setStyle({ line })} /></div>
        <Swatch label="Text colour" value={s.text} onChange={(text) => text && setStyle({ text })} /><Swatch label="Link colour" value={s.link} onChange={(link) => link && setStyle({ link })} />
      </div></Group>
      <Group title="Headings"><div className="space-y-3">
        <MailFont wide value={s.headingFont} onChange={(headingFont) => setStyle({ headingFont })} />
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Weight</span><select className="field" value={s.headingWeight} onChange={(e) => setStyle({ headingWeight: Number(e.target.value) })}>{WEIGHTS.map((w) => <option key={w} value={w}>{{ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[w]}</option>)}</select></label>
        <Swatch label="Heading colour" value={s.heading} onChange={(heading) => heading && setStyle({ heading })} />
      </div></Group>
      <Group title="Buttons"><div className="space-y-3"><Swatch label="Button colour" value={s.button} onChange={(button) => button && setStyle({ button })} /><Swatch label="Words colour" value={s.buttonText} onChange={(buttonText) => buttonText && setStyle({ buttonText })} /><NumberField label="Corner radius" suffix="px" min={0} max={60} value={s.buttonRadius} onCommit={(buttonRadius) => setStyle({ buttonRadius })} /></div></Group>
      <Group title="About this email"><div className="space-y-4">
        <Toggle label="Marketing email" hint="Checks for an unsubscribe link and your address" checked={doc.marketing} onChange={(marketing) => setDoc({ marketing }, '')} />
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Language</span><select className="field" value={doc.lang} onChange={(e) => setDoc({ lang: e.target.value }, '')}>{(LANGS.some(([k]) => k === doc.lang) ? LANGS : [[doc.lang, doc.lang] as [string, string], ...LANGS]).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      </div></Group>
    </>
  )
}

export function Inspector() {
  const b = useSelected(), open = useMail((s) => s.settings)
  return (
    <aside aria-label={b ? `${nameOf(b)} settings` : 'Email settings'} className={cx('flex min-h-0 w-72 shrink-0 flex-col border-l border-line bg-card max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:max-w-full max-xl:shadow-lift', !open && 'max-xl:hidden')}>
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-line pl-4 pr-2"><h2 className="truncate text-sm font-semibold">{b ? nameOf(b) : 'Email settings'}</h2>
        <span className="flex items-center">{b && <button type="button" className="rounded px-1.5 text-xs text-brand-deep hover:underline" onClick={() => { select(null); useMail.setState({ settings: true }) }}>Email settings</button>}<span className="xl:hidden"><IconButton icon={X} label="Close settings" tip="none" onClick={() => useMail.setState({ settings: false })} /></span></span>
      </header>
      <div key={b?.id ?? 'all'} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">{b ? <><Content b={b} /><BoxFields b={b} /></> : <Whole />}</div>
    </aside>
  )
}
