import { Strip } from '@/components/Strip'
import { useRight, useWork } from '@/stores/work'
import { useWorkspace } from '@/stores/workspace'
import { copyText } from '@/features/online/parts'
import { shareKit } from '@/features/online/teamLibrary'
import { Check, Copy, FolderSearch, Plus, Trash2, X, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, EmptyState, IconButton, Popover, Segmented } from '@/components/ui'
import { ColorBoard } from '@/components/ui/ColorPicker'
import { pickAssets } from '@/features/assets/workspace'
import { showDetails } from '@/features/assets/opened'
import { DesignGrid } from '@/features/projects/DesignCard'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { AssetFace } from '@/features/uploads/MediaGrid'
import { useTitle } from '@/hooks'
import { FONT_ACCEPT, IMAGE_ACCEPT, isPicture } from '@/services/assets'
import { weightName } from '@/services/fileInfo'
import { allFonts, fontFamily, fontInfo, loadDesignFonts } from '@/services/fonts'
import { addToKit, removeFromKit } from '@/stores/assets'
import { createBrandKit, deleteBrandKit, patchBrandKit, setActiveBrandKit, useActiveBrandKit, useLibrary } from '@/stores/library'
import { askConfirm, askText, toast } from '@/stores/ui'
import type { Asset, BrandKit, BrandSlot, BrandStyle, ColorRole } from '@/types'
import { cx, uid } from '@/utils'
import { readableOn } from '@/utils/color'
import { styleFromKit } from './apply'
import { COLOR_ROLES, FONT_ROLES, SLOTS, colorAs, readColor } from './kit'
import { StyleCard } from './parts'

void loadDesignFonts()
type Form = 'hex' | 'rgb' | 'hsl'

/** Takes a colour the way it is written in a brand guide. */
function ColorText({ value, form, onChange }: { value: string; form: Form; onChange: (c: string) => void }) {
  const [text, setText] = useState(colorAs(value, form)), [bad, setBad] = useState(false)
  useEffect(() => { setText(colorAs(value, form)); setBad(false) }, [value, form])
  const commit = () => { const c = readColor(text); if (c) { setBad(false); if (c !== value.toLowerCase()) onChange(c); else setText(colorAs(value, form)) } else setBad(true) }
  return <label className="mb-3 block text-[13px]"><span className="mb-1 block text-soft">HEX, RGB or HSL</span><input className="field" aria-invalid={bad} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />{bad && <span role="alert" className="mt-1 block text-xs text-danger">Write it like #7100D6, rgb(113, 0, 214) or hsl(272, 100%, 42%)</span>}</label>
}

function Swatches({ colors, form, label, onChange }: { colors: string[]; form: Form; label: string; onChange: (c: string[]) => void }) {
  const copy = (c: string) => void copyText(colorAs(c, form), `${colorAs(c, form)} copied`)
  return (
    <ul className="flex flex-wrap gap-2.5">
      {colors.map((c, i) => (
        <li key={i} className="group relative w-32">
          <Popover width={296} panelClass="p-3.5" trigger={({ toggle }) => <button type="button" aria-label={`Edit ${label} ${c}`} onClick={toggle} className="block h-16 w-32 rounded-t-xl ring-1 ring-inset ring-ink/10" style={{ background: c, color: readableOn(c) }} />}>
            <ColorText value={c} form={form} onChange={(v) => onChange(colors.map((x, j) => (j === i ? v : x)))} />
            <ColorBoard value={c} onChange={(v) => onChange(colors.map((x, j) => (j === i ? v : x)))} />
          </Popover>
          <button type="button" aria-label={`Copy ${colorAs(c, form)}`} onClick={() => copy(c)} className="flex w-full items-center gap-1 rounded-b-xl border border-t-0 border-line px-2 py-1.5 text-left text-[11px] tabular-nums hover:bg-ground"><span className="min-w-0 flex-1 truncate">{colorAs(c, form)}</span><Copy size={11} className="shrink-0 text-soft" /></button>
          <button type="button" aria-label={`Remove ${label} ${c}`} onClick={() => onChange(colors.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-shade text-white opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><X size={13} /></button>
        </li>
      ))}
      <li><button type="button" aria-label={`Add ${label} colour`} onClick={() => onChange([...colors, colors.at(-1) ?? '#7100d6'])} className="grid h-24 w-16 place-items-center rounded-xl border border-dashed border-field text-soft hover:bg-ground"><Plus size={18} /></button></li>
    </ul>
  )
}

function Colors({ kit }: { kit: BrandKit }) {
  const [form, setForm] = useState<Form>('hex')
  const role = (r: ColorRole, colors: string[]) => void patchBrandKit(kit.id, { roles: { ...kit.roles, [r]: colors } })
  const palettes = (list: BrandKit['palettes']) => void patchBrandKit(kit.id, { palettes: list })
  const add = async () => { const name = await askText({ title: 'New palette', label: 'Name, for example Summer campaign', value: '', confirmLabel: 'Create' }); if (name) palettes([...kit.palettes, { id: uid(), name, colors: kit.colors.slice(0, 3) }]) }
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Colours</h2><div className="w-52"><Segmented label="Write colours as" value={form} onChange={setForm} options={[{ value: 'hex', label: 'HEX' }, { value: 'rgb', label: 'RGB' }, { value: 'hsl', label: 'HSL' }]} /></div></div>
      <div className="space-y-6">
        {COLOR_ROLES.map((r) => <div key={r.id} data-role={r.id} className="grid gap-2 md:grid-cols-[190px_1fr]"><div><h3 className="text-sm font-medium">{r.name}</h3><p className="text-[13px] text-soft">{r.hint}</p></div><Swatches label={r.name.toLowerCase()} colors={kit.roles[r.id]} form={form} onChange={(c) => role(r.id, c)} /></div>)}
        {kit.palettes.map((p) => <div key={p.id} className="grid gap-2 md:grid-cols-[190px_1fr]"><div className="flex items-start gap-1"><button type="button" className="min-w-0 truncate rounded text-left text-sm font-medium underline-offset-2 hover:underline" onClick={() => void askText({ title: 'Rename palette', label: 'Name', value: p.name, confirmLabel: 'Rename' }).then((name) => { if (name) palettes(kit.palettes.map((x) => (x.id === p.id ? { ...x, name } : x))) })}>{p.name}</button><IconButton icon={Trash2} size={14} tip="none" label={`Delete palette ${p.name}`} className="-mt-1 size-7" onClick={() => palettes(kit.palettes.filter((x) => x.id !== p.id))} /></div><Swatches label={p.name} colors={p.colors} form={form} onChange={(colors) => palettes(kit.palettes.map((x) => (x.id === p.id ? { ...x, colors } : x)))} /></div>)}
      </div>
      <Button size="sm" icon={Plus} className="mt-5" onClick={() => void add()}>Add a palette</Button>
    </section>
  )
}

function Fonts({ kit }: { kit: BrandKit }) {
  useLibrary((s) => s.assets)
  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Fonts</h2><UploadButton variant="outline" accept={FONT_ACCEPT} label="Upload a font" onDone={(a) => toast(`${fontFamily(a[0])} is ready to use. Check that your licence covers it.`, 'success')} /></div>
      <ul className="divide-y divide-line rounded-xl border border-line">{FONT_ROLES.map((r) => {
        const weights = fontInfo(kit.fonts[r.id])?.weights ?? [400, 700]
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4">
            <span className="min-w-0 flex-1 basis-60 truncate" style={{ fontFamily: `"${kit.fonts[r.id]}"`, fontSize: r.size, fontWeight: kit.weights[r.id] }}>{r.sample}</span>
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-soft"><span className="w-20">{r.name}</span>
              <select aria-label={`${r.name} font`} className="field w-44 text-ink" value={kit.fonts[r.id]} onChange={(e) => { const w = fontInfo(e.target.value)?.weights ?? [400]; void patchBrandKit(kit.id, { fonts: { ...kit.fonts, [r.id]: e.target.value }, weights: { ...kit.weights, [r.id]: w.reduce((a, b) => (Math.abs(b - kit.weights[r.id]) < Math.abs(a - kit.weights[r.id]) ? b : a)) } }) }}>{allFonts().map((f) => <option key={f.family}>{f.family}</option>)}</select>
              <select aria-label={`${r.name} weight`} className="field w-32 text-ink" value={kit.weights[r.id]} onChange={(e) => void patchBrandKit(kit.id, { weights: { ...kit.weights, [r.id]: Number(e.target.value) } })}>{[...new Set([...weights, kit.weights[r.id]])].sort((a, b) => a - b).map((w) => <option key={w} value={w}>{weightName(w)}</option>)}</select>
            </span>
          </li>
        )
      })}</ul>
      <p className="mt-2 text-[13px] text-soft">Text you add in the editor starts in these fonts.</p>
    </section>
  )
}

function Slot({ kit, slot }: { kit: BrandKit; slot: (typeof SLOTS)[number] }) {
  const assets = useLibrary((s) => s.assets)
  const list = kit.files[slot.id].map((id) => assets.find((a) => a.id === id)).filter((a): a is Asset => !!a && !a.trashedAt)
  const target = { brandKitId: kit.id, brandSlot: slot.id as BrandSlot }
  return (
    <DropZone extra={target} className="rounded-xl border border-line p-4">
      <div className="flex items-start gap-2" data-slot={slot.id}><div className="min-w-0 flex-1"><h3 className="text-sm font-medium">{slot.name}</h3><p className="text-[13px] text-soft">{slot.hint}</p></div></div>
      {list.length > 0 && <ul className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">{list.map((a) => <li key={a.id} className="group relative"><button type="button" aria-label={`Open ${a.name}`} title={a.name} onClick={() => showDetails(a.id)} className="block aspect-square w-full overflow-hidden rounded-lg paper bg-ground ring-1 ring-inset ring-ink/6"><AssetFace asset={a} /></button><button type="button" aria-label={`Take ${a.name} out of ${slot.name.toLowerCase()}`} onClick={() => void removeFromKit(kit.id, slot.id, a.id)} className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-shade text-white opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><X size={13} /></button></li>)}</ul>}
      <div className="mt-3 flex flex-wrap gap-2"><UploadButton size="sm" variant="outline" accept={IMAGE_ACCEPT} label={slot.single && list.length ? 'Replace' : 'Upload'} multiple={!slot.single} extra={target} /><Button size="sm" variant="ghost" icon={FolderSearch} onClick={() => pickAssets({ title: `${slot.name} for ${kit.name}`, accepts: isPicture, multiple: !slot.single, onPick: (l) => void addToKit(kit.id, slot.id, l.map((a) => a.id)) })}>From library</Button></div>
    </DropZone>
  )
}

function StyleEditor({ kit, style: s }: { kit: BrandKit; style: BrandStyle }) {
  const set = (p: Partial<BrandStyle>) => void patchBrandKit(kit.id, { styles: kit.styles.map((x) => (x.id === s.id ? { ...x, ...p } : x)) })
  return (
    <li className="rounded-xl border border-line p-3">
      <StyleCard style={s} />
      <div className="mt-3 flex items-center gap-1.5">
        {(['background', 'heading', 'body', 'accent'] as const).map((k) => <Popover key={k} width={296} panelClass="p-3.5" trigger={({ toggle }) => <button type="button" aria-label={`${s.name}: ${k} colour`} title={k === 'body' ? 'Reading text' : k[0].toUpperCase() + k.slice(1)} onClick={toggle} className="size-7 rounded-full ring-1 ring-inset ring-ink/20" style={{ background: s.colors[k] }} />}><ColorBoard value={s.colors[k]} designColors={kit.colors} onChange={(c) => set({ colors: { ...s.colors, [k]: c } })} /></Popover>)}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => void askText({ title: 'Rename style', label: 'Name', value: s.name, confirmLabel: 'Rename' }).then((name) => { if (name) set({ name }) })}>Rename</Button>
        <IconButton icon={Trash2} size={15} tip="none" label={`Delete style ${s.name}`} className="size-8" onClick={() => void patchBrandKit(kit.id, { styles: kit.styles.filter((x) => x.id !== s.id) })} />
      </div>
    </li>
  )
}

export default function BrandPage() {
  useTitle('Brand kit')
  const { brandKits, designs } = useWork(), may = useRight('kits'), { teams, active } = useWorkspace(), givable = active ? [] : teams.filter((t) => t.can.includes('kits'))
  const kit = useActiveBrandKit()
  const [name, setName] = useState(''), [about, setAbout] = useState('')
  useEffect(() => { setName(kit?.name ?? ''); setAbout(kit?.description ?? '') }, [kit?.id, kit?.name, kit?.description])
  const add = async () => { const n = await askText({ title: 'New brand kit', label: 'Brand name', value: '', confirmLabel: 'Create kit' }); if (n) await createBrandKit(n) }
  if (!kit) return <EmptyState icon={Check} title="No brand kit yet" body="Keep the colours, fonts and logos of a brand in one place, ready in every studio." action={may && <Button variant="primary" onClick={() => void add()}>Create a brand kit</Button>} />
  const remove = async () => { if (await askConfirm({ title: `Delete "${kit.name}"?`, body: 'Its colours, fonts and styles are removed. Logos and files stay in your media library, and finished designs do not change.', confirmLabel: 'Delete kit', danger: true })) await deleteBrandKit(kit.id) }
  const addStyle = async () => { const n = await askText({ title: 'New style', label: 'Name', value: `Style ${kit.styles.length + 1}`, confirmLabel: 'Create' }); if (n) await patchBrandKit(kit.id, { styles: [...kit.styles, styleFromKit(kit, n)] }) }
  const templates = designs.filter((d) => d.isBrandTemplate && !d.trashedAt)
  const slots = (g: 'identity' | 'assets') => <div className="grid gap-4 lg:grid-cols-2">{SLOTS.filter((s) => s.group === g).map((s) => <Slot key={s.id} kit={kit} slot={s} />)}</div>
  return (
    <>
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-xl font-semibold">Brand kit</h1>{givable.map((t) => <Button key={t.id} icon={Users} onClick={() => { toast('Copying the kit and its files'); void shareKit(kit, t.id).then(() => toast(`Copied to ${t.name}`, 'success'), (e: Error) => toast(e.message, 'error')) }}>Copy to {t.name}</Button>)}{may && <Button icon={Plus} onClick={() => void add()}>New kit</Button>}</div>
      {!may && <p className="mt-2 text-[13px] text-soft">You can use this kit in your work. Editors and admins of the team can change it.</p>}
      <Strip role="tablist" aria-label="Brand kits" className="mt-5 flex gap-1 border-b border-line">{brandKits.map((k) => <button key={k.id} role="tab" type="button" aria-selected={k.id === kit.id} onClick={() => setActiveBrandKit(k.id)} className={cx('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm', k.id === kit.id ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}>{k.name}</button>)}</Strip>
      <fieldset disabled={!may} className="contents">
      <section className="mt-8">
        <h2 className="mb-4 text-lg font-semibold">Identity</h2>
        <div className="mb-5 grid gap-4 md:grid-cols-[280px_1fr]">
          <label className="block text-[13px]"><span className="mb-1.5 block text-soft">Brand name</span><input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name.trim() !== kit.name) void patchBrandKit(kit.id, { name: name.trim() }); else setName(kit.name) }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
          <label className="block text-[13px]"><span className="mb-1.5 block text-soft">Description</span><textarea className="field h-20 resize-y py-2" maxLength={1000} placeholder="What the brand stands for, and how it should sound" value={about} onChange={(e) => setAbout(e.target.value)} onBlur={() => about.trim() !== kit.description && void patchBrandKit(kit.id, { description: about.trim() })} /></label>
        </div>
        {slots('identity')}
      </section>
      <Colors kit={kit} />
      <Fonts kit={kit} />
      <section className="mt-12"><div className="mb-4 flex items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Styles</h2><p className="text-[13px] text-soft">Colours and fonts together, applied in one step from the Brand panel.</p></div><Button size="sm" icon={Plus} onClick={() => void addStyle()}>New style</Button></div>{kit.styles.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{kit.styles.map((s) => <StyleEditor key={s.id} kit={kit} style={s} />)}</ul> : <EmptyState title="No styles yet" body="Create one here, or save the look of a page from the Brand panel in the editor." />}</section>
      <section className="mt-12"><h2 className="mb-4 text-lg font-semibold">Brand assets</h2>{slots('assets')}</section>
      </fieldset>
      <section className="mt-12"><h2 className="mb-4 text-lg font-semibold">Brand templates</h2>{templates.length ? <DesignGrid designs={templates} /> : <EmptyState title="No brand templates yet" body="Open the menu on any design and choose Use as brand template." />}</section>
      {(brandKits.length > 1 || !!active) && may && <div className="mt-12 border-t border-line pt-5"><Button icon={Trash2} onClick={() => void remove()}>Delete this kit</Button></div>}
    </>
  )
}
