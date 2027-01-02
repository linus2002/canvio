import { AlertTriangle, CheckCircle2, CircleAlert, Info, Images, Loader2, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Strip } from '@/components/Strip'
import { Button, Modal } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { pickAssets } from '@/features/assets/workspace'
import { keep } from '@/features/discover/place'
import { useFeed } from '@/features/discover/state'
import type { Ask, Found } from '@/features/discover/types'
import { useEditor } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { Asset, PageDoc } from '@/types'
import { cx, errorMessage } from '@/utils'
import { change } from './change'
import { repair, replacePicture } from './fixes'
import type { Report } from './inspect'
import { BACKDROP, verdict, type Item, type Level, type Photo, type Problem } from './preflight'
import { MM_PER_INCH, sizeText } from './units'

export const Spinner = ({ size = 18 }: { size?: number }) => <Loader2 size={size} className="animate-spin" aria-hidden />

/** Runs the checks again whenever the design changes, a moment after the last change. */
export function useReport(pages: PageDoc[], base: ReturnType<typeof useEditor.getState>['base']): { report: Report | null; busy: boolean; failed: string | null; again: () => void } {
  const [state, setState] = useState<{ report: Report | null; busy: boolean; failed: string | null }>({ report: null, busy: true, failed: null }), [round, setRound] = useState(0), first = useRef(true)
  useEffect(() => {
    const ctrl = new AbortController(), wait = first.current ? 0 : 250
    first.current = false
    setState((s) => ({ ...s, busy: true, failed: null }))
    const t = setTimeout(() => {
      void import('./inspect').then(({ inspect }) => inspect(pages, base, ctrl.signal)).then((report) => { if (!ctrl.signal.aborted) setState({ report, busy: false, failed: null }) }, (e: unknown) => { if (!ctrl.signal.aborted) setState({ report: null, busy: false, failed: errorMessage(e) }) })
    }, wait)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [pages, base, round])
  return { ...state, again: () => setRound((n) => n + 1) }
}

const LOOK: Record<Level, { icon: typeof Info; tint: string; name: string }> = { error: { icon: CircleAlert, tint: 'bg-bad-tint text-danger', name: 'To fix' }, warning: { icon: AlertTriangle, tint: 'bg-warn-tint text-warn', name: 'To look at' }, info: { icon: Info, tint: 'bg-brand-tint text-brand-deep', name: 'Good to know' } }

/** The sentence at the top, which also stands above the download. */
export function Verdict({ report, busy }: { report: Report | null; busy: boolean }) {
  if (!report) return <p role="status" className="flex items-center gap-2 rounded-xl bg-ground px-4 py-3 text-[13px] text-soft"><Spinner size={15} />Checking your pages</p>
  const v = verdict(report.problems), Icon = v.level === 'good' ? CheckCircle2 : LOOK[v.level].icon
  return <p role="status" className={cx('flex items-center gap-2 rounded-xl px-4 py-3 text-[13px] font-medium', v.level === 'good' ? 'bg-good-tint text-good' : LOOK[v.level].tint)}><Icon size={17} aria-hidden />{v.text}{busy && <Spinner size={14} />}</p>
}

export function Check({ state, pages, onShow }: { state: ReturnType<typeof useReport>; pages: PageDoc[]; onShow: () => void }) {
  const [picture, setPicture] = useState<{ item: Item; photo: Photo } | null>(null), [working, setWorking] = useState(''), { report, busy, failed, again } = state
  const dpi = useEditor((s) => s.base.print?.dpi ?? 300)
  if (failed) return <div role="alert" className="rounded-xl bg-bad-tint p-4 text-[13px] text-danger"><p>The check could not be finished. {failed}</p><Button size="sm" variant="outline" className="mt-3" onClick={again}>Try again</Button></div>
  if (!report) return <Verdict report={null} busy />
  const show = (x: Item, rule: string) => {
    if (x.page < 0) { useEditor.setState({ inspector: 'print' }); return onShow() }
    onShow()
    void editor().goToPage(pages[x.page].id).then(() => { if (x.id === BACKDROP) useEditor.setState({ inspector: rule === 'no-bleed' ? 'print' : 'background' }); else if (x.id) editor().select([x.own ?? x.id]) })
  }
  const fix = async (p: Problem) => { setWorking(`${p.rule}${p.page}`); if (await change((list, size, print) => repair(p, list, size, print))) toast('Fixed. You can undo it', 'success'); setWorking('') }
  const photoOf = (x: Item): Photo | undefined => { const p = report.facts.pages.find((f) => f.number === x.page); return x.id === BACKDROP ? p?.backdrop : p?.items.find((f) => f.own === x.own && f.photo)?.photo }
  const photos = report.facts.pages.flatMap((p) => [...(p.backdrop ? [{ page: p.number, name: 'Background picture', photo: p.backdrop }] : []), ...p.items.flatMap((x) => (x.photo ? [{ page: p.number, name: x.name, photo: x.photo }] : []))])
  const levels = (['error', 'warning', 'info'] as Level[]).map((l) => [l, report.problems.filter((p) => p.level === l)] as const).filter(([, l]) => l.length)
  return (
    <div className="space-y-5">
      <Verdict report={report} busy={busy} />
      {levels.map(([level, list]) => { const { icon: Icon, tint, name } = LOOK[level]; return (
        <section key={level} aria-label={name}>
          <h3 className="mb-2 text-[13px] font-semibold">{name}</h3>
          <ul className="space-y-2">{list.map((p) => (
            <li key={`${p.rule}${p.page ?? ''}`} data-rule={p.rule} className="flex gap-3 rounded-xl border border-line p-3">
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-lg', tint)}><Icon size={15} aria-hidden /></span>
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="font-medium">{p.title}{p.page !== undefined && pages.length > 1 && <span className="font-normal text-soft">, page {p.page + 1}</span>}</p>
                <p className="mt-0.5 text-xs text-soft">{p.why}</p>
                {p.items.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{p.items.slice(0, 12).map((x, i) => (
                  <li key={i}><button type="button" onClick={() => (p.fix?.kind === 'replace' && photoOf(x) ? setPicture({ item: x, photo: photoOf(x)! }) : show(x, p.rule))} aria-label={p.fix?.kind === 'replace' ? `${p.fix.label} for ${x.name}` : `Show ${x.name}`} className="flex max-w-56 items-center gap-1.5 rounded-md border border-line bg-card px-2 py-1 text-xs hover:bg-brand-soft">
                    {p.rule === 'gamut' && <span className="flex" aria-hidden><span className="size-3.5 rounded-l-sm" style={{ background: x.name }} /><span className="size-3.5 rounded-r-sm" style={{ background: x.detail }} /></span>}
                    <span className="truncate">{p.page === undefined && pages.length > 1 && x.page >= 0 && x.id ? `${x.page + 1}: ` : ''}{x.name}</span>{x.detail && p.rule !== 'gamut' && <span className="shrink-0 text-soft">{x.detail}</span>}</button></li>))}
                  {p.items.length > 12 && <li className="py-1 text-xs text-soft">and {p.items.length - 12} more</li>}</ul>}
              </div>
              {p.fix && (p.fix.kind !== 'replace' || p.items.length === 1) && <Button size="sm" variant="outline" className="shrink-0 self-start" disabled={busy || !!working} onClick={() => { const only = p.fix!.kind === 'replace' && photoOf(p.items[0]); if (only) setPicture({ item: p.items[0], photo: only }); else void fix(p) }}>{p.fix.label}</Button>}
            </li>))}</ul>
        </section>) })}
      {photos.length > 0 && <details className="rounded-xl border border-line p-3 text-[13px]"><summary className="rounded font-medium">Every picture and its sharpness</summary>
        <Strip className="flex mt-2"><table className="w-full text-left text-xs"><thead className="text-soft"><tr>{['Picture', 'Page', 'Pixels used', 'Size on paper', 'Sharpness'].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{photos.slice(0, 200).map((x, i) => <tr key={i} className="border-t border-line"><td className="max-w-40 truncate py-1.5 pr-3">{x.name}</td><td className="pr-3">{x.page + 1}</td><td className="pr-3">{x.photo.missing ? 'Missing' : x.photo.drawing ? 'Drawing' : `${x.photo.used[0]} × ${x.photo.used[1]}`}</td><td className="pr-3">{sizeText(x.photo.size[0], x.photo.size[1], 'mm')}</td><td className={cx(!x.photo.drawing && x.photo.dpi < dpi * 0.5 && 'font-medium text-danger', !x.photo.drawing && x.photo.dpi >= dpi * 0.5 && x.photo.dpi < dpi * 0.8 && 'font-medium text-warn')}>{x.photo.missing ? '' : x.photo.drawing ? 'Any size' : `${Math.round(x.photo.dpi)} dpi`}</td></tr>)}</tbody></table></Strip></details>}
      <p className="text-xs text-soft">These are CANVIO's own checks. Your print shop may ask for more, so send them a proof first when the order is large.</p>
      {picture && <Sharper item={picture.item} photo={picture.photo} dpi={dpi} onClose={() => setPicture(null)} />}
    </div>
  )
}

/** Looks in the photo libraries for a picture with enough pixels for this place. */
function Sharper({ item, photo, dpi, onClose }: { item: Item; photo: Photo; dpi: number; onClose: () => void }) {
  const plain = /^(image|photo|picture|background picture|frame|img[ _-]?\d*|dsc.*|untitled)$/i.test(item.name) ? '' : item.name.replace(/\.[a-z]+$/i, '').replace(/[_\-\d]+/g, ' ').trim()
  const [typed, setTyped] = useState(plain), [q, setQ] = useState(plain), [busy, setBusy] = useState(''), want: [number, number] = [Math.round((photo.size[0] / MM_PER_INCH) * dpi), Math.round((photo.size[1] / MM_PER_INCH) * dpi)]
  const ask: Ask = { q, type: 'photo', filters: {} }, feed = useFeed(ask, !!q, 36), need = 0.8
  const enough = (w = 0, h = 0) => Math.min(w / want[0], h / want[1]) >= need
  const list = feed.state.items.filter((f) => enough(f.width, f.height))
  const put = async (a: Asset) => {
    if (!enough(a.width, a.height)) toast('This one is still smaller than the place asks for')
    if (await change(async (pages, size, print) => ({ pages: replacePicture(pages, item, a), size, print }))) { toast('Picture replaced. You can undo it', 'success'); onClose() }
  }
  const take = async (f: Found) => { setBusy(f.id); try { await put(await keep(f)) } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy('') } }
  return (
    <Modal title="Choose a sharper picture" width={620} onClose={onClose} footer={<Button variant="outline" icon={Images} onClick={() => pickAssets({ title: 'Choose a picture', accepts: (a) => a.type === 'image', onPick: (l) => { if (l[0]) void put(l[0]) } })}>From my media library</Button>}>
      <p className="text-[13px] text-soft">This place asks for about {want[0]} × {want[1]} pixels.{!photo.missing && <> Now it shows {photo.used[0]} × {photo.used[1]}.</>} The new picture gets the same size, place and mask.</p>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setQ(typed.trim()) }}><input aria-label="Search for photos" className="field" placeholder="What should it show?" value={typed} onChange={(e) => setTyped(e.target.value)} /><Button type="submit" icon={Search} disabled={!typed.trim()}>Search</Button></form>
      <div className="mt-3 max-h-80 min-h-32 overflow-y-auto" aria-busy={feed.state.loading}>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{list.map((f) => <li key={f.id}><button type="button" disabled={!!busy} onClick={() => void take(f)} title={`${f.name}${f.author ? `, by ${f.author}` : ''}`} className="tile relative block w-full overflow-hidden rounded-lg border border-line text-left hover:border-brand"><img src={f.thumb} alt={f.name} loading="lazy" className="aspect-square w-full object-cover" /><span className="block truncate bg-card px-2 py-1 text-[11px] text-soft">{f.width} × {f.height}</span>{busy === f.id && <span className="absolute inset-0 grid place-items-center bg-scrim/45 text-white"><Spinner /></span>}</button></li>)}</ul>
        {q && feed.state.loading && <p className="flex items-center gap-2 py-4 text-[13px] text-soft"><Spinner size={15} />Looking for photos</p>}
        {q && !feed.state.loading && !list.length && <p className="py-4 text-[13px] text-soft">No photos with enough pixels were found. Try other words, or use one of your own.</p>}
        {q && !feed.state.loading && !feed.state.done && <Button size="sm" variant="outline" className="mt-3" onClick={() => void feed.more(24)}>Look further</Button>}
      </div>
    </Modal>
  )
}
