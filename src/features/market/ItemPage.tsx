import { ArrowLeft, Download, FolderPlus, LibraryBig, Link2, PencilLine, ShoppingBag, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { priceOf } from '@shared/market.mjs'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { Notice, copyText, useAct, useOnline } from '@/features/online/parts'
import { useTitle } from '@/hooks'
import { ApiError, BASE, api } from '@/services/workspace/api'
import { openLibrary } from '@/features/assets/workspace'
import { toast } from '@/stores/ui'
import { cx, errorMessage, formatBytes, formatTime } from '@/utils'
import { AddToCollection } from './collections'
import { ItemRow, LicenceBox, Long, MakerName, Picture, Price, ReportButton, ReportDialog, SaveButton, Stars, day, many, money, useAccount, useSaved } from './parts'
import { Reviews } from './Reviews'
import { addToLibrary, download, openAsProject } from './take'
import type { Detail, Taken } from './types'

const KIND: Record<string, string> = { design: 'Design', animation: 'Animation', whiteboard: 'Whiteboard', video: 'Video', document: 'Document', sheet: 'Spreadsheet', email: 'Email' }

/** One thing at a time, with how far it is. */
export function useTaking() {
  const [work, setWork] = useState<{ share: number; label: string } | null>(null), [error, setError] = useState('')
  const run = async (fn: (step: (share: number, label: string) => void) => Promise<Taken>): Promise<Taken | undefined> => {
    setError(''); setWork({ share: 0, label: 'Starting' })
    try { return await fn((share, label) => setWork({ share, label })) } catch (e) { setError(errorMessage(e)); if (e instanceof ApiError && e.code === 'licence') setError('The terms changed since you opened this page. Read them again, then go on.'); return undefined } finally { setWork(null) }
  }
  return { work, error, run }
}
export const sayCredit = (t: Taken): void => { if (t.licence === 'credit' && t.credit) toast(`Name the maker when you publish: ${t.credit}`, 'info', { label: 'Copy', run: () => void copyText(t.credit) }) }

function Actions({ item: i, again }: { item: Detail; again: () => void }) {
  const go = useNavigate(), signed = useAccount(), { work, error, run } = useTaking(), [busy, act] = useAct(), has = i.own || !!i.mine?.got, paid = i.plan === 'paid' && !has, wanted = { id: i.id, licence: i.licence, pic: i.pics[0], terms: i.terms }
  const use = async () => { if (!signed()) return; const t = await run((step) => openAsProject(go, wanted, step)); if (t) sayCredit(t) }
  const add = async () => { if (!signed()) return; const t = await run((step) => addToLibrary(wanted, step)); if (t) { toast(`${many(t.files.length, 'file')} added to your library`, 'success', { label: 'Open', run: openLibrary }); sayCredit(t); again() } }
  const save = async () => { if (!signed()) return; const t = await run((step) => download(wanted, step)); if (t) { sayCredit(t); again() } }
  const buy = () => { if (signed()) void act(async () => { const r = await api<{ url: string }>('POST', `/market/items/${i.id}/buy`, { price: priceOf(i), currency: i.currency, licence: i.licence }); location.assign(r.url) }) }
  if (work) return <div role="status" className="rounded-xl bg-ground p-3.5 text-[13px]">{work.label}<span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round(work.share * 100)}%` }} /></span></div>
  return (
    <div className="space-y-2">
      {i.hidden && !i.own && has && <Notice>This is no longer offered. You got it before, so you can still use it.</Notice>}
      {paid ? i.sells ? <Button variant="primary" className="w-full" icon={ShoppingBag} disabled={busy} onClick={buy}>{busy ? 'Opening the payment page' : `Buy for ${money(priceOf(i), i.currency)}`}</Button> : <Notice>This has a price, and no payment service is connected to this CANVIO yet, so it cannot be bought.</Notice>
        : i.kind === 'template' ? <Button variant="primary" className="w-full" icon={Sparkles} onClick={() => void use()}>Use this template</Button>
          : <><Button variant="primary" className="w-full" icon={LibraryBig} onClick={() => void add()}>Add to my library</Button><Button className="w-full" icon={Download} onClick={() => void save()}>Download</Button></>}
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {!paid && <p className="text-xs text-soft">{i.own ? 'This is your own resource. Using it makes a copy and is not counted.' : i.mine?.got ? `You got this on ${day(i.mine.got.at)}.${i.mine.got.version < i.n ? ` Version ${i.n} is new since then.` : ''}` : i.kind === 'template' ? 'You get your own copy. Changing it does not change the original. By using it you accept the licence below.' : 'By getting it you accept the licence below.'}</p>}
    </div>
  )
}

function Gallery({ item: i }: { item: Detail }) {
  const [at, setAt] = useState(0), pic = i.pics[at] ?? i.pics[0] ?? null
  return (
    <div>
      <div className="h-[min(46dvh,540px)] sm:h-[min(62dvh,540px)] overflow-hidden rounded-2xl border border-line bg-ground"><Picture pic={pic} name={`${i.name}, picture ${at + 1}`} className="!p-4" /></div>
      {i.pics.length > 1 && <Strip as="ul" className="mt-3 flex gap-2 p-0.5">{i.pics.map((p, k) => <li key={p.id}><button type="button" aria-label={`Picture ${k + 1}`} aria-current={k === at} onClick={() => setAt(k)} className={cx('block h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-ground', k === at && 'outline-2 outline-brand')}><Picture pic={p} name="" fill /></button></li>)}</Strip>}
    </div>
  )
}

export default function ItemPage() {
  const { id = '' } = useParams(), { data: i, error, reload } = useOnline<Detail>(`/market/items/${id}`), [saved, change] = useSaved(), [report, setReport] = useState(false), [collect, setCollect] = useState(false), signed = useAccount(), [busy, act] = useAct(), seen = useRef('')
  const { state } = useLocation(), back = (state as { from?: string } | null)?.from ?? '/market'
  useTitle(i?.name ?? 'Marketplace')
  useEffect(() => { if (i && seen.current !== i.id) { seen.current = i.id; void api('POST', `/market/items/${i.id}/view`, {}).catch(() => undefined) } }, [i])
  useEffect(() => { scrollTo({ top: 0 }) }, [id])
  if (!i) return error ? <EmptyState title={error.status === 404 ? 'This resource is not offered' : 'This could not be opened'} body={error.status === 404 ? 'It was taken off the shelves, or the address is wrong.' : error.message} action={<Link to="/market" className="font-medium text-brand-deep hover:underline">Back to the marketplace</Link>} /> : <Spinner />
  const type = i.kind === 'template' ? KIND[i.facts.kind ?? 'design'] : i.type || 'Files'
  const follow = () => { if (signed()) void act(async () => { await api(i.mine?.follows ? 'DELETE' : 'PUT', `/market/creators/${i.creator.username}/follow`, i.mine?.follows ? undefined : {}); reload() }, i.mine?.follows ? 'You no longer follow them' : 'You hear about their next resources') }
  const facts: [string, React.ReactNode][] = [['Type', type], ...(i.kind === 'template' ? [['Pages', String(i.pages ?? 1)], ['Size', `${i.width} × ${i.height} px`]] as [string, string][] : [['Files', `${i.contents.length}, ${formatBytes(i.contents.reduce((n, f) => n + f.size, 0))}`]] as [string, string][]), ['Version', `${i.n}, ${day(i.updatedAt)}`], ['First published', i.publishedAt ? day(i.publishedAt) : 'Not yet'], ...(i.got ? [['Got by', many(i.got, 'person', 'people')] as [string, string]] : [])]
  return (
    <div>
      <Link to={back} className="mb-4 inline-flex items-center gap-1.5 rounded text-[13px] text-soft hover:text-ink"><ArrowLeft size={14} />Marketplace</Link>
      {i.own && i.hidden && <div className="mb-4"><Notice tone={i.hidden === 'withdrawn' ? 'info' : 'error'}>{i.hidden === 'withdrawn' ? 'You took this off the shelves, so only you can see it here.' : `The marketplace took this down. ${i.hiddenWhy}`}</Notice></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0"><Gallery item={i} /></div>
        <aside className="min-w-0 space-y-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-20">
          <div><h1 className="break-words text-xl font-semibold">{i.name}</h1><p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-soft"><Price item={i} className="text-base text-ink" />{i.stars !== null && <a href="#reviews" className="rounded hover:underline"><Stars value={i.stars} count={i.reviews} /></a>}</p></div>
          <Actions item={i} again={reload} />
          <div className="flex items-center gap-2">
            <SaveButton id={i.id} name={i.name} saved={saved.has(i.id)} onChange={(on) => change(i.id, on)} className="border border-field !shadow-none" />
            <Button size="sm" icon={Link2} onClick={() => void copyText(`${location.origin}/market/item/${i.id}`, 'Link copied')}>Copy link</Button><Button size="sm" icon={FolderPlus} onClick={() => { if (signed()) setCollect(true) }}>Collect</Button>
            {i.own && <Link to={`/market/publish?item=${i.id}`} className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-field px-2.5 text-xs font-medium hover:bg-ground"><PencilLine size={14} />Edit</Link>}
          </div>
          <section aria-label="Licence" className="rounded-xl border border-line p-4"><LicenceBox licence={i.licence} terms={i.terms} credit={i.credit} /></section>
          <dl className="space-y-1.5 text-[13px]">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-soft">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-4 text-[13px]"><MakerName maker={i.creator} size={30} />{!i.own && <Button size="sm" disabled={busy} aria-pressed={!!i.mine?.follows} onClick={follow}>{i.mine?.follows ? 'Following' : 'Follow'}</Button>}</div>
          {!i.own && <ReportButton onClick={() => setReport(true)}>Report or claim copyright</ReportButton>}
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <section><h2 className="mb-2 text-base font-semibold">About</h2><Long text={i.about} /></section>
          {i.tags && <ul aria-label="Tags" className="mt-4 flex flex-wrap gap-1.5">{i.tags.split(',').map((t) => <li key={t}><Link to={`/market?q=${encodeURIComponent(t)}`} className="inline-block rounded-full bg-ground px-2.5 py-1 text-xs hover:bg-brand-tint hover:text-brand-deep">{t}</Link></li>)}</ul>}
          {i.kind === 'file' && <section className="mt-6"><h2 className="mb-2 text-base font-semibold">What you get</h2><ul className="divide-y divide-line rounded-xl border border-line">{i.contents.map((f, k) => <li key={k} className="px-3.5 py-2.5 text-[13px]"><span className="flex justify-between gap-3"><span className="truncate">{f.name}</span><span className="shrink-0 text-xs text-soft">{[f.width && f.height && `${f.width} × ${f.height}`, f.duration && formatTime(f.duration), f.family, formatBytes(f.size)].filter(Boolean).join(', ')}</span></span>
            {f.play && (f.mime.startsWith('audio/') ? <audio controls preload="none" src={`${BASE}${f.play}`} aria-label={`Play ${f.name}`} className="mt-2 h-9 w-full" /> : <video controls preload="none" src={`${BASE}${f.play}`} aria-label={`Play ${f.name}`} className="mt-2 max-h-80 w-full rounded-lg bg-shade" />)}</li>)}</ul></section>}
          {!!i.facts.sources?.length && <section className="mt-6"><h2 className="text-base font-semibold">Work by others in it</h2><p className="mb-2 mt-0.5 text-[13px] text-soft">These parts keep their own licence. The licence of this resource does not change it.</p><ul className="space-y-1 text-[13px]">{i.facts.sources.map((s, k) => <li key={k}>{s.page ? <a href={s.page} target="_blank" rel="noreferrer noopener" className="text-brand-deep underline">{s.name}</a> : s.name}{s.author && `, by ${s.author}`}, {s.licence}{s.credit && <span className="text-warn">. Needs credit</span>}</li>)}</ul></section>}
          <Reviews item={i} onChange={reload} />
          {i.history.length > 1 && <section className="mt-8"><h2 className="mb-2 text-base font-semibold">Versions</h2><ul className="space-y-1.5 text-[13px]">{i.history.map((h) => <li key={h.n}><span className="font-medium">Version {h.n}</span> <span className="text-soft">{day(h.at)}</span>{h.note && <p>{h.note}</p>}</li>)}</ul></section>}
        </div>
      </div>
      <ItemRow title={`More by ${i.creator.name}`} items={i.more} to={`/market/creator/${i.creator.username}`} />
      <ItemRow title="Similar resources" items={i.related} />
      {report && <ReportDialog about="item" id={i.id} name={i.name} onClose={() => setReport(false)} />}
      {collect && <AddToCollection item={i.id} onClose={() => setCollect(false)} />}
    </div>
  )
}
