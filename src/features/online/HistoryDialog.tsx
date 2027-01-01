import { ChevronLeft, ChevronRight, Pencil, RotateCcw } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Button, EmptyState, IconButton, Modal, PageLoader, Segmented, Spinner, Toggle } from '@/components/ui'
import { boardPage, renderPage } from '@/editor/canvas/render'
import { bleedPx } from '@/features/print/units'
import type { PrintSpec } from '@/types/print'
import { GoOnline } from '@/features/collaboration/ShareDialog'
import { api, type Version } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { askConfirm } from '@/stores/ui'
import type { DesignMeta, DocumentDoc, EmailDoc, PageDoc, VideoDoc, WorkbookDoc } from '@/types'
import { cx, timeAgo } from '@/utils'
import { compare } from './compare'
import { compareSheets } from './compareSheets'
import { ActivityList } from './happenings'
import { fullTime, useAct, useOnline } from './parts'
import { sizeOf } from '@/editor/pages/layout'
import { onRoom } from './room'

const VideoViewer = lazy(() => import('@/features/video/Preview').then((m) => ({ default: m.VideoViewer })))
const DocumentViewer = lazy(() => import('@/features/documents/DocumentViewer'))
const EmailViewer = lazy(() => import('@/features/email/EmailViewer'))
const SheetViewer = lazy(() => import('@/features/sheets/SheetViewer'))

interface State { title: string; width: number; height: number; pages?: PageDoc[]; video?: VideoDoc; document?: DocumentDoc; sheet?: WorkbookDoc; email?: EmailDoc; print?: PrintSpec | null }

function Sheet({ c, page, board, label }: { c: State; page: PageDoc; board: boolean; label: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const b = board ? await boardPage(page) : { page, ...sizeOf(page, c) }
      const el = await renderPage(b.page, b.width, b.height, Math.min(1.5, 1100 / Math.max(b.width, b.height)), false, { bleed: bleedPx(c.print) })
      if (!live) return
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); el.className = 'max-h-full max-w-full bg-white shadow-lift'
      host.current?.replaceChildren(el)
    })().catch(() => undefined)
    return () => { live = false }
  }, [c, page, board, label])
  return <div ref={host} className="grid min-h-0 min-w-0 flex-1 place-items-center [&>canvas]:max-h-[44dvh]"><Spinner label="Drawing the page" /></div>
}

function Preview({ d, version }: { d: DesignMeta; version: Version }) {
  const { data, error } = useOnline<Version & { content: State }>(`/projects/${d.id}/versions/${version.id}`)
  const [beside, setBeside] = useState(false), [i, setI] = useState(0)
  const { data: now } = useOnline<{ content: State }>(beside ? `/projects/${d.id}/content` : null)
  const changes = useMemo(() => (data?.content.pages && now?.content.pages ? compare(data.content.pages, now.content.pages) : null), [data, now])
  const cells = useMemo(() => (data?.content.sheet && now?.content.sheet ? compareSheets(data.content.sheet.sheets, now.content.sheet.sheets) : null), [data, now])
  if (error) return <p className="p-6 text-sm text-soft">{error.message}</p>
  if (!data) return <div className="grid flex-1 place-items-center"><Spinner label="Opening the version" /></div>
  const c = data.content, pages = c.pages ?? [], page = pages[Math.min(i, pages.length - 1)], board = d.kind === 'whiteboard'
  const twin = page && now?.content.pages?.find((x) => x.id === page.id)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {c.document && <div className="thin-scroll max-h-[52dvh] overflow-auto rounded-xl bg-stage p-3"><Suspense fallback={<PageLoader />}><DocumentViewer document={c.document} width={520} /></Suspense></div>}
      {c.email && <div className="thin-scroll h-[52dvh] overflow-auto rounded-xl bg-stage p-3"><Suspense fallback={<PageLoader />}><EmailViewer email={c.email} width={520} /></Suspense></div>}
      {c.video && <div className="rounded-xl bg-stage p-3"><Suspense><VideoViewer doc={c.video} width={c.width} height={c.height} /></Suspense></div>}
      {c.sheet && <>
        <div className="flex h-[44dvh] min-h-[260px] gap-3 rounded-xl bg-stage p-3 max-sm:flex-col">
          <figure className="flex min-w-0 flex-1 flex-col gap-1.5">{beside && <figcaption className="text-center text-xs text-soft">This version</figcaption>}<div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line"><Suspense fallback={<PageLoader />}><SheetViewer sheet={c.sheet} marked={beside ? cells?.cells : undefined} bare={beside} /></Suspense></div></figure>
          {beside && <figure className="flex min-w-0 flex-1 flex-col gap-1.5"><figcaption className="text-center text-xs text-soft">Now</figcaption><div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line">{now?.content.sheet ? <Suspense><SheetViewer sheet={now.content.sheet} marked={cells?.cells} bare /></Suspense> : <div className="grid h-full place-items-center"><Spinner label="Opening" /></div>}</div></figure>}
        </div>
        <div className="flex justify-end"><Toggle label="Compare with now" checked={beside} onChange={setBeside} /></div>
        {beside && cells && <ul aria-label="Changes since this version" className="space-y-1 rounded-xl bg-ground p-3 text-[13px]">{cells.words.length ? cells.words.map((x) => <li key={x}>{x}</li>) : <li>Nothing changed since this version</li>}</ul>}
      </>}
      {page && <>
        <div className="flex min-h-[240px] gap-3 rounded-xl bg-stage p-3 max-sm:flex-col">
          <figure className="flex min-w-0 flex-1 flex-col gap-1.5">{beside && <figcaption className="text-center text-xs text-soft">This version</figcaption>}<Sheet c={c} page={page} board={board} label={`This version, page ${i + 1}`} /></figure>
          {beside && <figure className="flex min-w-0 flex-1 flex-col gap-1.5"><figcaption className="text-center text-xs text-soft">Now</figcaption>{twin ? <Sheet c={now!.content} page={twin} board={board} label={`Now, page ${i + 1}`} /> : <p className="grid flex-1 place-items-center text-[13px] text-soft">{now ? 'This page was deleted since' : 'Reading'}</p>}</figure>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {pages.length > 1 ? <span className="flex items-center gap-1.5 text-[13px]"><IconButton icon={ChevronLeft} label="Previous page" tip="none" disabled={i === 0} onClick={() => setI(i - 1)} />{i + 1} of {pages.length}<IconButton icon={ChevronRight} label="Next page" tip="none" disabled={i >= pages.length - 1} onClick={() => setI(i + 1)} /></span> : <span />}
          <Toggle label="Compare with now" checked={beside} onChange={setBeside} />
        </div>
        {beside && changes && <ul aria-label="Changes since this version" className="space-y-1 rounded-xl bg-ground p-3 text-[13px]">{changes.length ? changes.map((x) => <li key={x}>{x}</li>) : <li>Nothing changed since this version</li>}</ul>}
      </>}
    </div>
  )
}

const nameOf = (v: Version) => v.name || (v.kind === 'auto' ? 'Saved automatically' : 'Version')

function Versions({ d, before, onDone }: { d: DesignMeta; before?: () => void | Promise<void>; onDone: () => void }) {
  const { data: list, error, reload } = useOnline<Version[]>(`/projects/${d.id}/versions`)
  const [open, setOpen] = useState<string>(), [busy, act] = useAct()
  const [form, setForm] = useState<{ id?: string; name: string; description: string } | null>(null)
  useEffect(() => onRoom(d.id, (m) => { if (m.type === 'versions') reload() }), [d.id, reload])
  if (!list) return error ? <p className="py-10 text-center text-sm text-soft">{error.message}</p> : <div className="grid h-60 place-items-center"><Spinner label="Reading the versions" /></div>
  const v = list.find((x) => x.id === open) ?? list[0]
  const save = () => void act(async () => {
    const body = { name: form!.name.trim(), description: form!.description.trim() }
    if (form!.id) await api('PATCH', `/projects/${d.id}/versions/${form!.id}`, body)
    else { await before?.(); const made = await api<Version>('POST', `/projects/${d.id}/versions`, body); setOpen(made.id) }
    setForm(null)
  }, form!.id ? 'Version renamed' : 'Version saved').then(reload)
  const restore = async () => {
    if (!(await askConfirm({ title: `Go back to "${nameOf(v)}"?`, body: 'The project changes for everyone. How it is now is kept as a version first, so you can return to it.', confirmLabel: 'Go back to it' }))) return
    if (await act(async () => { await before?.(); await api('POST', `/projects/${d.id}/versions/${v.id}/restore`, {}) }, 'The project is back at that version')) onDone()
  }
  return (
    <div className="flex min-h-[380px] flex-col gap-5 md:flex-row">
      <div className="flex shrink-0 flex-col gap-3 md:w-64">
        {form ? (
          <form className="space-y-2 rounded-xl border border-line p-3" onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) save() }}>
            <label className="block text-[13px]"><span className="mb-1 block text-soft">Name</span><input autoFocus className="field" maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block text-[13px]"><span className="mb-1 block text-soft">Description</span><textarea rows={2} className="field resize-none" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <div className="flex justify-end gap-1.5"><Button size="sm" onClick={() => setForm(null)}>Cancel</Button><Button size="sm" type="submit" variant="primary" disabled={busy || !form.name.trim()}>Save</Button></div>
          </form>
        ) : <Button size="sm" onClick={() => setForm({ name: '', description: '' })}>Save a version now</Button>}
        <ul aria-label="Versions" className="thin-scroll space-y-1 overflow-y-auto md:max-h-[52dvh]">
          {list.map((x) => (
            <li key={x.id}><button type="button" aria-pressed={x === v} onClick={() => setOpen(x.id)} className={cx('w-full rounded-lg px-3 py-2 text-left text-[13px]', x === v ? 'bg-brand-tint' : 'hover:bg-ground')}>
              <span className="block truncate font-medium">{nameOf(x)}</span>
              <span className="block truncate text-xs text-soft" title={fullTime(x.createdAt)}>{timeAgo(x.createdAt)}{x.authors.length ? ` by ${x.authors.map((a) => a.name).join(', ')}` : x.author ? ` by ${x.author.name}` : ''}</span>
            </button></li>
          ))}
          {!list.length && <li className="px-1 py-4 text-[13px] text-soft">Versions are saved by themselves while you work. The first one appears after your next edits.</li>}
        </ul>
      </div>
      {v && (
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1"><h3 className="truncate font-medium">{nameOf(v)}</h3><p className="text-xs text-soft">{fullTime(v.createdAt)}</p>{v.description && <p className="mt-1 whitespace-pre-wrap text-[13px]">{v.description}</p>}</div>
            <IconButton icon={Pencil} size={15} tip="none" label="Rename this version" onClick={() => setForm({ id: v.id, name: v.name, description: v.description })} />
            <Button size="sm" variant="primary" icon={RotateCcw} disabled={busy} onClick={() => void restore()}>Go back to it</Button>
          </div>
          <Preview key={v.id} d={d} version={v} />
        </div>
      )}
    </div>
  )
}

/** Earlier states of a project, and who did what to it. */
export default function HistoryDialog({ designId, before, onClose }: { designId: string; before?: () => void | Promise<void>; onClose: () => void }) {
  const d = useLibrary((s) => s.designs.find((x) => x.id === designId)), [tab, setTab] = useState<'versions' | 'activity'>('versions')
  if (!d) return null
  return (
    <Modal title="History" width={940} onClose={onClose}>
      {!d.online ? <EmptyState icon={RotateCcw} title="Keep earlier versions of this project" body="An online project keeps versions by itself, so you can look at them, compare and go back. Only you can open it until you share it." action={<GoOnline d={d} before={before} label="Put online" from="history" />} /> : <>
        <div className="mb-4 max-w-64"><Segmented label="History" value={tab} onChange={setTab} options={[{ value: 'versions', label: 'Versions' }, { value: 'activity', label: 'Activity' }]} /></div>
        {tab === 'versions' ? <Versions d={d} before={before} onDone={onClose} /> : <div className="min-h-[380px]"><ActivityList path={`/projects/${d.id}/activity`} projectId={d.id} link={false} /></div>}
      </>}
    </Modal>
  )
}
