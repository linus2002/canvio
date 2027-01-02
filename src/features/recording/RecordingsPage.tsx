import { FolderOpen, Search, Trash2, Video } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button, EmptyState, IconButton } from '@/components/ui'
import { useListed } from '@/features/interactive/listed'
import { DesignGrid } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { report } from '@/services/problems'
import { askConfirm, toast } from '@/stores/ui'
import { useRight, useWork } from '@/stores/work'
import { errorMessage, formatBytes, timeAgo } from '@/utils'
import { finishRecording } from './finish'
import { LAYOUTS, type LayoutId } from './layouts'
import { PickDeck } from './PickDeck'
import { dropDraft, holdDraft, interrupted, type Draft } from './pieces'
import { Scheme } from './Scheme'
import { clock } from './support'

function Unfinished() {
  const [list, setList] = useState<Draft[]>([]), [busy, setBusy] = useState<{ id: string; share: number } | null>(null)
  const read = useCallback(() => void interrupted().then(setList, () => undefined), [])
  useEffect(read, [read])
  const save = async (d: Draft) => {
    const letGo = await holdDraft(d.id)
    if (!letGo) { toast('Another window is working on this recording'); read(); return }
    setBusy({ id: d.id, share: 0 })
    try { await finishRecording(d, (share) => setBusy({ id: d.id, share })); toast('Recording saved') } catch (e) { report('recording', e); toast(errorMessage(e), 'error') }
    setBusy(null); letGo(); read()
  }
  const drop = async (d: Draft) => {
    if (!(await askConfirm({ title: 'Delete this unfinished recording?', body: `"${d.title}" will be deleted for good. This cannot be undone.`, confirmLabel: 'Delete', danger: true }))) return
    await dropDraft(d.id).catch((e: unknown) => report('recording', e)); read()
  }
  if (!list.length) return null
  return (
    <section aria-label="Unfinished recordings" className="mt-7 rounded-2xl bg-warn-tint p-4">
      <h2 className="text-sm font-semibold">Unfinished recordings</h2><p className="mt-0.5 text-[13px] text-soft">These were interrupted. What was recorded until then is still here.</p>
      <ul className="mt-3 space-y-2">{list.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-card px-3.5 py-2.5"><span className="min-w-0 flex-1 basis-52"><span className="block truncate text-[13px] font-medium">{d.title}</span><span className="block text-xs text-soft">About {clock(d.seconds)}, {formatBytes(d.bytes)}, {timeAgo(d.at)}</span></span>
        <Button size="sm" variant="primary" disabled={!!busy} onClick={() => void save(d)}>{busy?.id === d.id ? `Saving ${Math.round(busy.share * 100)}%` : 'Save it'}</Button><IconButton icon={Trash2} label={`Delete ${d.title}`} disabled={!!busy} onClick={() => void drop(d)} /></li>)}</ul>
    </section>
  )
}

const DECKS: { layout: LayoutId; name: string; hint: string }[] = [
  { layout: 'bubble', name: 'Presentation with camera', hint: 'Your slides, with you in the corner' },
  { layout: 'screen', name: 'Presentation with voice', hint: 'Your slides and what you say about them' },
  { layout: 'side', name: 'Presentation side by side', hint: 'You next to your slides' },
]

export default function RecordingsPage() {
  useTitle('Recordings')
  const { designs, folders } = useWork(), may = useRight('create'), [q, setQ] = useState(''), [folder, setFolder] = useState(''), [show, setShow] = useState<'' | 'starred' | 'live' | 'draft'>(''), listed = useListed(), [deck, setDeck] = useState<LayoutId | null>(null)
  const mine = useMemo(() => designs.filter((d) => d.trashedAt === null && d.categoryId === 'recording').sort((a, b) => b.updatedAt - a.updatedAt), [designs]), shown = mine.filter((d) => (!show || (show === 'starred' ? d.starred : (show === 'live') === !!listed.get(d.id)?.live)) && (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div>
      <header><h1 className="text-xl font-semibold">Recordings</h1><p className="mt-0.5 text-[13px] text-soft">Record your screen, your camera and your voice, then edit it like any other video</p></header>
      {may && <section aria-label="Start a recording" className="mt-6"><h2 className="mb-3 text-base font-semibold">New recording</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{LAYOUTS.map((l) => <li key={l.id}><Link to={`/record?layout=${l.id}`} className="group flex h-full items-center gap-3.5 rounded-2xl bg-ground p-3.5 transition-colors hover:bg-brand-tint"><Scheme layout={l.id} className="w-20 shrink-0 transition-transform group-hover:scale-105" /><span><span className="block text-sm font-semibold">{l.name}</span><span className="mt-0.5 block text-xs text-soft">{l.hint}</span></span></Link></li>)}</ul>
        <h2 className="mb-1 mt-7 text-base font-semibold">Record a presentation</h2><p className="mb-3 text-[13px] text-soft">Present your slides here. Each slide becomes a part of its own, so one that went wrong can be recorded again.</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{DECKS.map((l) => <li key={l.layout}><button type="button" onClick={() => setDeck(l.layout)} className="group flex h-full w-full items-center gap-3.5 rounded-2xl bg-ground p-3.5 text-left transition-colors hover:bg-brand-tint"><Scheme layout={l.layout} className="w-20 shrink-0 transition-transform group-hover:scale-105" /><span><span className="block text-sm font-semibold">{l.name}</span><span className="mt-0.5 block text-xs text-soft">{l.hint}</span></span></button></li>)}</ul>
      </section>}
      {deck && <PickDeck layout={deck} onClose={() => setDeck(null)} />}
      {may && <Unfinished />}
      <section className="mt-9">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your recordings</h2>
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <select aria-label="Show" className="field w-auto" value={show} onChange={(e) => setShow(e.target.value as typeof show)}><option value="">All recordings</option><option value="starred">Favourites</option>{listed.size > 0 && <><option value="live">Published</option><option value="draft">Not published</option></>}</select>
          <label className="relative w-full sm:w-52"><span className="sr-only">Search recordings</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search recordings" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={Video} title={mine.length ? 'No recordings here' : 'Nothing recorded yet'} body={mine.length ? 'Try part of the name, or another folder.' : 'Pick a layout above. Your browser asks before anything is recorded.'} />}
      </section>
      <p className="mt-9 rounded-xl bg-ground p-4 text-[13px] text-soft">Recordings stay in this browser until you share or publish them, or move them to a team. Each one opens in Video Studio, where you can cut it, add text, music and subtitles, and download it.</p>
    </div>
  )
}
