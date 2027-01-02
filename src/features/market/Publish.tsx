import { ArrowDown, ArrowLeft, ArrowUp, Check, FileStack, LayoutTemplate, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { CURRENCIES, LICENCES, LICENCE_IDS, MOST, mimesOf, type LicenceId } from '@shared/market.mjs'
import { Button, EmptyState, IconButton, Spinner } from '@/components/ui'
import { pickAssets } from '@/features/assets/workspace'
import { Notice, useAct } from '@/features/online/parts'
import { Preparing, usePreparing } from '@/features/social/MediaField'
import { Card, Label, PageHead, Pick } from '@/features/social/parts'
import { Thumbnail } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { ApiError, api } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import type { Asset, DesignMeta } from '@/types'
import { cx, errorMessage, formatBytes } from '@/utils'
import { categoryFor, fileCategoryFor, fits, inspect, pictureFrom, sendAssets, sendProject, type ReadProject } from './offer'
import { LicenceBox, Picture, many } from './parts'
import { useMyPlace } from './place'
import type { Draft, Shelf, Want } from './types'

const LEGAL = 'I made this, or I have the right to share it and everything in it under this licence. I understand that people can keep using what they got, also after I take it down.'

/* Choosing what to share */

function Choose({ project, onMade }: { project: string | null; onMade: (d: Draft) => void }) {
  const designs = useLibrary((s) => s.designs), mine = useMemo(() => designs.filter((d) => !d.trashedAt).sort((a, b) => b.updatedAt - a.updatedAt), [designs]), [q, setQ] = useState(''), [chosen, setChosen] = useState<DesignMeta>(), [seen, setSeen] = useState<ReadProject>(), [notes, setNotes] = useState(false), [error, setError] = useState(''), { work, run, cancel } = usePreparing()
  const choose = useCallback((d: DesignMeta) => { setChosen(d); setSeen(undefined); setError(''); void inspect(d).then(setSeen, (e) => setError(errorMessage(e))) }, [])
  const first = useRef(false)
  useEffect(() => { if (first.current || !project) return; const d = mine.find((x) => x.id === project); if (d) { first.current = true; choose(d) } }, [project, mine, choose])
  const shown = mine.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase()))
  const start = async (kind: 'template' | 'file', category: string, title: string, send: (id: string) => Promise<Draft>) => {
    const { id } = await api<Draft>('POST', '/market/items', { kind, category, title: title.slice(0, 80) })
    // What could not be sent whole is not kept half.
    try { onMade(await send(id)) } catch (e) { await api('DELETE', `/market/items/${id}`).catch(() => undefined); throw e }
  }
  const goOn = () => void run(({ signal, onProgress: step }) => start('template', categoryFor(chosen!), chosen!.title, (id) => sendProject(id, chosen!, { notes, pics: [], step, signal })))
  const files = () => pickAssets({ title: 'Choose the files to share', multiple: true, accepts: (a) => !a.trashedAt && a.origin?.provider !== 'market', onPick: (list) => void run(({ signal, onProgress: step }) => start('file', fileCategoryFor(list[0]), list[0].name.replace(/\.[^.]+$/, ''), (id) => sendAssets(id, list.slice(0, MOST.files), { had: [], pics: [], step, signal }))) })
  if (work) return <Card title="Getting it ready" note="A copy is made for the marketplace. Your own project is not changed."><Preparing work={work} onCancel={cancel} /></Card>
  if (chosen) return (
    <Card title={`Share "${chosen.title}"`} note="People get a copy they can change. Your project stays yours, and nobody can open it.">
      <div className="flex flex-wrap gap-5"><Thumbnail design={chosen} className="h-40 w-52 shrink-0" />
        <div className="min-w-60 flex-1 space-y-3 text-[13px]">
          {error && <Notice tone="error">{error}</Notice>}
          {!seen && !error && <Spinner label="Looking at what is in it" />}
          {seen && <Inside seen={seen} notes={notes} onNotes={setNotes} />}
          <div className="flex gap-2"><Button variant="primary" disabled={!seen} onClick={goOn}>Continue</Button><Button onClick={() => { setChosen(undefined); setError('') }}>Choose another</Button></div>
        </div></div>
    </Card>
  )
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Files" note="Pictures, drawings, icons, videos, sounds, fonts or PDFs. People add them to their library."><Button icon={FileStack} onClick={files}>Choose files</Button></Card>
        <Card title="A project" note="People get their own copy and change everything in it. Choose one below."><p className="flex items-center gap-2 text-[13px] text-soft"><LayoutTemplate size={15} />{many(mine.length, 'project')} in this workspace</p></Card>
      </div>
      <input type="search" aria-label="Find a project" placeholder="Find a project" className="field max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.length ? <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{shown.slice(0, 60).map((d) => <li key={d.id}><button type="button" onClick={() => choose(d)} className="w-full rounded-xl text-left outline-offset-2"><Thumbnail design={d} className="aspect-[4/3] w-full border border-line hover:border-brand" /><span className="mt-1.5 block truncate text-[13px]">{d.title}</span></button></li>)}</ul> : <EmptyState title={mine.length ? 'No project has this name' : 'You have no projects yet'} body={mine.length ? 'Try another word.' : 'Create a design first, or share files instead.'} />}
    </div>
  )
}

/** What goes along with a project that its maker may not think of. */
function Inside({ seen, notes, onNotes }: { seen: ReadProject; notes: boolean; onNotes: (on: boolean) => void }) {
  return (
    <>
      <p>{seen.assets.length ? `${many(seen.assets.length, 'file')} used in it, such as pictures and fonts, go along with the copy.` : 'It uses no files of your library.'} Your name, comments, earlier versions and the people you work with stay behind.</p>
      {seen.hidden > 0 && <p className="flex gap-2 rounded-lg bg-warn-tint p-3 text-warn"><TriangleAlert size={15} className="mt-0.5 shrink-0" /><span>{many(seen.hidden, 'hidden page')} will be in the copy too. Delete {seen.hidden === 1 ? 'it' : 'them'} first if nobody should see {seen.hidden === 1 ? 'it' : 'them'}.</span></p>}
      {seen.fonts.length > 0 && <p className="flex gap-2 rounded-lg bg-warn-tint p-3 text-warn"><TriangleAlert size={15} className="mt-0.5 shrink-0" /><span>It contains the font {seen.fonts.map((f) => f.name).join(', ')}. Most fonts may not be passed on. Check its licence, or use one of the built-in fonts.</span></p>}
      {seen.sources.length > 0 && <div className="rounded-lg bg-ground p-3"><p className="font-medium">Work by others in it</p><p className="text-soft">It is listed on the page of your resource with its own licence. Make sure that licence lets you share it.</p><ul className="mt-1.5 space-y-0.5">{seen.sources.map((s) => <li key={s.id}>{s.name}{s.author && `, by ${s.author}`}, {s.licence}</li>)}</ul></div>}
      {seen.notes && <label className="flex items-center gap-2"><input type="checkbox" className="accent-brand" checked={notes} onChange={(e) => onNotes(e.target.checked)} />Include the speaker notes</label>}
    </>
  )
}

/* Describing it */

type Fields = { title: string; about: string; category: string; tags: string; licence: LicenceId | ''; terms: string; credit: string; note: string }
const fieldsOf = (d: Draft): Fields => ({ title: d.name === 'Untitled' ? '' : d.name, about: d.about, category: d.category, tags: d.tags.split(',').filter(Boolean).join(', '), licence: d.licence, terms: d.terms, credit: d.credit, note: d.note })
const tagsOf = (s: string) => s.split(',').map((t) => t.trim()).filter(Boolean)

/** Saves what was typed a moment after the last key, one request at a time and in order. */
function useSaving(d: Draft, onSaved: (d: Draft) => void) {
  const [f, setF] = useState(() => fieldsOf(d)), [state, setState] = useState<'saved' | 'waiting' | 'saving' | 'failed'>('saved'), [why, setWhy] = useState(''), left = useRef<Partial<Fields>>({}), timer = useRef(0), line = useRef<Promise<boolean>>(Promise.resolve(true))
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    line.current = line.current.then(async () => {
      const p = left.current
      if (!Object.keys(p).length) return true
      left.current = {}; setState('saving')
      try { onSaved(await api<Draft>('PATCH', `/market/items/${d.id}/draft`, { ...p, ...(p.tags !== undefined ? { tags: tagsOf(p.tags) } : {}) })); setState(Object.keys(left.current).length ? 'waiting' : 'saved'); setWhy(''); return true } catch (e) { left.current = { ...p, ...left.current }; setState('failed'); setWhy(errorMessage(e)); return false }
    })
    return line.current
  }, [d.id, onSaved])
  const change = (p: Partial<Fields>) => { setF((x) => ({ ...x, ...p })); left.current = { ...left.current, ...p }; setState('waiting'); clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 900) }
  useEffect(() => { const ask = (e: BeforeUnloadEvent) => { if (Object.keys(left.current).length) e.preventDefault() }; addEventListener('beforeunload', ask); return () => { removeEventListener('beforeunload', ask); void flush() } }, [flush])
  return { f, change, flush, state, why }
}

function PriceCard({ d, members, sells, onSaved }: { d: Draft; members: boolean; sells: boolean; onSaved: (d: Draft) => void }) {
  const [plan, setPlan] = useState(d.plan), [price, setPrice] = useState(d.price ? String(d.price / 100) : ''), [currency, setCurrency] = useState(d.currency || 'USD'), [sale, setSale] = useState(d.sale ? String(d.sale / 100) : ''), [until, setUntil] = useState(d.saleUntil ? new Date(d.saleUntil).toISOString().slice(0, 10) : ''), [busy, act] = useAct(), cents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100)
  const save = () => act(async () => onSaved(await api<Draft>('PATCH', `/market/items/${d.id}`, plan === 'paid' ? { plan, price: cents(price), currency, sale: sale ? cents(sale) : null, saleUntil: sale && until ? new Date(`${until}T23:59:59`).getTime() : null } : { plan })), 'Price saved')
  const same = plan === d.plan && (plan !== 'paid' || (cents(price) === d.price && currency === d.currency && (sale ? cents(sale) : null) === d.sale && until === (d.saleUntil ? new Date(d.saleUntil).toISOString().slice(0, 10) : '')))
  return (
    <Card title="Price" note={d.live ? 'A new price counts at once. People who have it already keep it.' : undefined} action={!same && <Button size="sm" variant="primary" disabled={busy || (plan === 'paid' && !(cents(price) > 0))} onClick={() => void save()}>Save price</Button>}>
      <fieldset><legend className="sr-only">Price</legend><div className="flex flex-wrap gap-4 text-[13px]">{([['free', 'Free for everybody'], ['paid', 'For a price'], ...(members ? [['premium', 'For members']] : [])] as [typeof plan, string][]).map(([v, l]) => <label key={v} className="flex items-center gap-2"><input type="radio" name="plan" className="accent-brand" checked={plan === v} onChange={() => setPlan(v)} />{l}</label>)}</div></fieldset>
      {plan === 'paid' && <div className="mt-4 space-y-3">{!sells && <Notice>No payment service is connected to this CANVIO. You can set a price now, but nobody can buy or use it until an administrator connects one.</Notice>}
        <div className="flex flex-wrap items-end gap-3"><Label text="Price"><input className="field w-28" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Label><Pick label="Currency" value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => [c, c])} /><Label text="Offer price"><input className="field w-28" inputMode="decimal" placeholder="None" value={sale} onChange={(e) => setSale(e.target.value)} /></Label>{sale && <Label text="Last day of the offer"><input type="date" className="field" value={until} onChange={(e) => setUntil(e.target.value)} /></Label>}</div></div>}
    </Card>
  )
}

function Form({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const d = draft, go = useNavigate(), { place, reload } = useMyPlace(), { f, change: put, flush, state, why } = useSaving(d, onChange), { work, run, cancel } = usePreparing(), [busy, act] = useAct(), [wants, setWants] = useState<Want[]>(), [agreed, setAgreed] = useState(false), assets = useLibrary((s) => s.assets), designs = useLibrary((s) => s.designs)
  const shelves = (place?.categories ?? []).filter((c) => (d.kind === 'template' ? c.projects.includes(d.facts.kind ?? 'design') : c.files.length)), shelf: Shelf | undefined = place?.categories.find((c) => c.id === f.category), missing = (x: string) => wants?.find((w) => w.field === x)?.why
  /** What was missing is asked again when it is sent in, so the message goes as soon as somebody works on it. */
  const change = (p: Partial<Fields>) => { put(p); setWants((w) => w?.filter((x) => !(x.field in p))) }
  const patch = (b: object) => act(async () => { await flush(); onChange(await api<Draft>('PATCH', `/market/items/${d.id}/draft`, b)) })
  const move = (k: number, by: number) => { const ids = d.pics.map((p) => p.id), [x] = ids.splice(k, 1); ids.splice(k + by, 0, x); void patch({ pics: ids }) }
  const addPics = (list: FileList | null) => { const add = [...(list ?? [])].slice(0, MOST.pictures - d.pics.length); if (add.length) void run(async ({ onProgress }) => { const ids = d.pics.map((p) => p.id); for (const [k, x] of add.entries()) { onProgress(k / add.length, `Picture ${k + 1} of ${add.length}`); ids.push((await pictureFrom(d.id, x)).id) } onChange(await api<Draft>('PATCH', `/market/items/${d.id}/draft`, { pics: ids })) }) }
  const addFiles = () => pickAssets({ title: 'Choose files to add', multiple: true, accepts: (a: Asset) => !a.trashedAt && a.origin?.provider !== 'market' && (!shelf || fits(shelf, a)), onPick: (list) => void run(async ({ signal, onProgress: step }) => { await flush(); onChange(await sendAssets(d.id, list, { had: d.files.map((x) => x.id), pics: d.pics.map((p) => p.id), step, signal })) }) })
  const source = designs.find((x) => x.id === d.source), again = () => source && void run(async ({ signal, onProgress: step }) => { await flush(); onChange(await sendProject(d.id, source, { notes: false, pics: [], step, signal })); toast('The copy is up to date with your project', 'success') })
  const send = async () => {
    if (!(await flush())) return
    await act(async () => {
      const r = await api<{ wants: Want[] }>('GET', `/market/me/items/${d.id}/check`)
      setWants(r.wants)
      if (r.wants.length) { toast(r.wants.length === 1 ? r.wants[0].why : `${r.wants.length} things are still missing`, 'error'); document.getElementById(`p-${r.wants[0].field}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return }
      try { await api('POST', `/market/items/${d.id}/submit`, { agree: true }) } catch (e) { if (e instanceof ApiError && e.status === 422) setWants([{ field: e.code ?? '', why: e.message }]); throw e }
      reload(); toast('Sent. A reviewer looks at it before others can see it.', 'success'); void go('/market/studio')
    })
  }
  const bad = (of: string) => (missing(of) ? <span role="alert" className="mt-1 block text-xs font-normal text-danger">{missing(of)}</span> : null)
  return (
    <>
      <PageHead title={d.live ? `New version of "${d.name}"` : 'Publish to the marketplace'} note={d.live ? 'What is on the shelves stays as it is until a reviewer approved this version.' : 'Saved as a draft while you work. A reviewer looks at it before others can see it.'}><span role="status" className={cx('self-center text-[13px]', state === 'failed' ? 'text-danger' : 'text-soft')}>{state === 'saved' ? <span className="inline-flex items-center gap-1"><Check size={13} />Saved</span> : state === 'failed' ? `Not saved. ${why}` : 'Saving'}</span>{state === 'failed' && <Button size="sm" onClick={() => void flush()}>Try again</Button>}</PageHead>
      {d.working === 'changes' || d.working === 'rejected' ? <div className="mb-5 rounded-xl bg-warn-tint p-4 text-[13px] text-warn"><p className="font-medium">{d.working === 'changes' ? 'A reviewer asks for changes' : 'A reviewer did not approve this version'}</p><p className="mt-1 whitespace-pre-wrap">{d.reason}</p></div> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {work && <Preparing work={work} onCancel={cancel} />}
          <Card title="Pictures" note={`What people see first. Up to ${MOST.pictures}, and the first one is the cover.`} action={<label className="inline-flex h-[30px] cursor-pointer items-center rounded-lg border border-field px-2.5 text-xs font-medium hover:bg-ground focus-within:outline-2 focus-within:outline-brand">Add pictures<input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!work} onChange={(e) => { addPics(e.target.files); e.target.value = '' }} /></label>}>
            <ul id="p-pics" className="grid grid-cols-2 gap-3 sm:grid-cols-4">{d.pics.map((p, k) => <li key={p.id} className="overflow-hidden rounded-lg border border-line"><div className="h-28 bg-ground"><Picture pic={p} name={`Picture ${k + 1}`} className="!p-1" /></div><div className="flex justify-between"><IconButton icon={ArrowUp} label={`Move picture ${k + 1} forward`} disabled={!k || busy} onClick={() => move(k, -1)} /><IconButton icon={ArrowDown} label={`Move picture ${k + 1} back`} disabled={k === d.pics.length - 1 || busy} onClick={() => move(k, 1)} /><IconButton icon={X} label={`Remove picture ${k + 1}`} disabled={busy} onClick={() => void patch({ pics: d.pics.filter((x) => x.id !== p.id).map((x) => x.id) })} /></div></li>)}</ul>{!d.pics.length && <p className="text-[13px] text-soft">No pictures yet.</p>}{bad('pics')}
          </Card>
          <Card title="Details"><div className="space-y-4">
            <div id="p-title"><Label text="Name"><input className="field" maxLength={80} value={f.title} onChange={(e) => change({ title: e.target.value })} /></Label>{bad('title')}</div>
            <div id="p-category"><Label text="Category"><select className="field" value={f.category} onChange={(e) => change({ category: e.target.value })}>{!shelves.some((c) => c.id === f.category) && <option value={f.category}>{shelf?.name ?? 'Choose a category'}</option>}{shelves.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>{bad('category')}</div>
            <div id="p-about"><Label text="Description" hint="What it is, who it is for and what people can change"><textarea className="field min-h-28" maxLength={MOST.about} value={f.about} onChange={(e) => change({ about: e.target.value })} /></Label>{bad('about')}</div>
            <div id="p-tags"><Label text="Tags" hint={`Separate them with commas, at most ${MOST.tags}. ${tagsOf(f.tags).length} so far`}><input className="field" placeholder="For example: minimal, menu, restaurant" value={f.tags} onChange={(e) => change({ tags: e.target.value })} /></Label>{bad('tags')}</div>
            {!!d.live && <div id="p-note"><Label text="What is new in this version"><textarea className="field min-h-16" maxLength={500} value={f.note} onChange={(e) => change({ note: e.target.value })} /></Label>{bad('note')}</div>}
          </div></Card>
          <Card title="Licence" note="What others may do with it. People accept this when they get it."><div id="p-licence" className="space-y-4">
            <select aria-label="Licence" className="field" value={f.licence} onChange={(e) => change({ licence: e.target.value as LicenceId })}><option value="" disabled>Choose a licence</option>{LICENCE_IDS.map((l) => <option key={l} value={l}>{LICENCES[l].name}</option>)}</select>{bad('licence')}
            {f.licence && LICENCES[f.licence].terms && <div id="p-terms"><Label text="Your terms"><textarea className="field min-h-28" maxLength={MOST.about} value={f.terms} onChange={(e) => change({ terms: e.target.value })} /></Label>{bad('terms')}</div>}
            {f.licence && LICENCES[f.licence].credit && <div id="p-credit"><Label text="How people name you" hint="For example: Design by Ana Cruz, anacruz.example"><input className="field" maxLength={300} value={f.credit} onChange={(e) => change({ credit: e.target.value })} /></Label>{bad('credit')}</div>}
            {f.licence && <div className="rounded-xl bg-ground p-4"><LicenceBox licence={f.licence} terms={f.terms} credit={f.credit} /></div>}
          </div></Card>
          <PriceCard key={`${d.plan}-${d.price}-${d.sale}`} d={d} members={!!place?.members} sells={!!place?.sells} onSaved={onChange} />
        </div>
        <aside className="space-y-5 lg:sticky lg:top-20">
          <Card title={d.kind === 'template' ? 'The project' : 'Files'}>
            {d.kind === 'template' ? <div id="p-project" className="space-y-3 text-[13px]"><p>{d.facts.pages && d.facts.pages > 1 ? `${d.facts.pages} pages, ` : ''}{d.facts.width} × {d.facts.height} px, with {many(d.files.length, 'file')}</p><p className="text-soft">This is a copy from when you chose it. Later changes to your project are not in it.</p>{source ? <Button size="sm" disabled={!!work} onClick={again}>Update from my project</Button> : <p className="text-soft">The project it came from is not in this workspace.</p>}{bad('project')}</div>
              : <div id="p-files"><ul className="thin-scroll max-h-72 space-y-1 overflow-y-auto text-[13px]">{d.files.map((x) => <li key={x.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{x.name}</span><span className="shrink-0 text-xs text-soft">{formatBytes(x.size)}</span><IconButton icon={X} label={`Remove ${x.name}`} disabled={busy} onClick={() => void patch({ files: d.files.filter((y) => y.id !== x.id).map((y) => y.id) })} /></li>)}</ul>{bad('files')}<Button size="sm" className="mt-3" disabled={!!work || !assets.length} onClick={addFiles}>Add files</Button>{shelf && <p className="mt-2 text-xs text-soft">{shelf.name} takes {[...new Set(mimesOf(shelf).map((m) => m.split('/')[1].replace('svg+xml', 'SVG').replace('mpeg', 'MP3').replace('jpeg', 'JPG').toUpperCase()))].join(', ')}</p>}</div>}
          </Card>
          <Card title="Send it in"><label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1 accent-brand" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />{LEGAL}</label>
            <Button variant="primary" className="mt-4 w-full" disabled={!agreed || busy || !!work} onClick={() => void send()}>Send for review</Button>
            {d.live ? <Button className="mt-2 w-full" disabled={busy} onClick={async () => { if (await askConfirm({ title: 'Throw away this version?', body: 'What is on the shelves stays as it is.', confirmLabel: 'Throw away', danger: true })) void act(async () => { await api('DELETE', `/market/items/${d.id}/draft`); void go('/market/studio') }) }}>Throw this version away</Button> : <Button className="mt-2 w-full" onClick={() => void flush().then(() => go('/market/studio'))}>Finish later</Button>}
          </Card>
        </aside>
      </div>
    </>
  )
}

export default function Publish() {
  const [p, setP] = useSearchParams(), item = p.get('item'), { place } = useMyPlace(), [d, setD] = useState<Draft>(), [error, setError] = useState(''), [busy, act] = useAct()
  useTitle('Publish')
  useEffect(() => { if (!item) { setD(undefined); return } let on = true; void api<Draft>('GET', `/market/me/items/${item}`).then((x) => { if (on) setD(x) }, (e) => { if (on) setError(errorMessage(e)) }); return () => { on = false } }, [item])
  const back = <Link to="/market/studio" className="mb-4 inline-flex items-center gap-1.5 rounded text-[13px] text-soft hover:text-ink"><ArrowLeft size={14} />Creator studio</Link>
  if (place?.blocked) return <EmptyState title="Your creator account is closed" body="Ask an administrator of this CANVIO why." />
  if (error) return <>{back}<Notice tone="error">{error}</Notice></>
  if (!item) return <>{back}<PageHead title="Publish to the marketplace" note="Share your own work with everybody who uses this CANVIO. Choose what to share; you describe it in the next step." /><Choose project={p.get('project')} onMade={(x) => { setD(x); setP({ item: x.id }, { replace: true }) }} /></>
  if (!d || d.id !== item) return <Spinner />
  if (d.state === 'removed') return <>{back}<Notice tone="error">The marketplace removed this resource. {d.hiddenWhy}</Notice></>
  if (d.working === 'waiting') return <>{back}<Card title={d.name} note="A reviewer is looking at this version. You get a notification when it is decided."><Button disabled={busy} onClick={() => void act(async () => setD(await api<Draft>('POST', `/market/items/${d.id}/recall`)), 'Taken back. You can change it again')}>Take it back to change it</Button></Card></>
  return <>{back}<Form key={d.id} draft={d} onChange={setD} /></>
}
