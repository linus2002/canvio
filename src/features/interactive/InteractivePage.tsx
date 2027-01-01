import { ChartColumn, FolderOpen, MousePointerClick, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState } from '@/components/ui'
import { DesignGrid } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { useRight, useWork } from '@/stores/work'
import { api } from '@/services/workspace/api'
import { onNews, useWorkspace } from '@/stores/workspace'
import type { Listed } from './online'
import { STARTS, startInteractive } from './starts'
import { TemplateShelf } from './TemplateShelf'

/** Which projects have a page, as far as this account can see. */
function useListed(): Map<string, Listed> {
  const me = useWorkspace((s) => s.me?.id), [list, setList] = useState<Listed[]>([])
  useEffect(() => {
    if (!me) { setList([]); return }
    const load = () => void api<Listed[]>('GET', '/plays').then(setList, () => undefined)
    load()
    return onNews((n) => { if (n.type === 'ready' || (n as { type: string }).type === 'answers') load() })
  }, [me])
  return useMemo(() => new Map(list.map((x) => [x.projectId, x])), [list])
}
type Show = '' | 'live' | 'draft'

export default function InteractivePage() {
  useTitle('Interactive')
  const { designs, folders } = useWork(), may = useRight('create'), go = useNavigate(), [busy, setBusy] = useState(false), [q, setQ] = useState(''), [folder, setFolder] = useState(''), listed = useListed(), [show, setShow] = useState<Show>('')
  const mine = useMemo(() => designs.filter((d) => d.trashedAt === null && d.categoryId === 'interactive').sort((a, b) => b.updatedAt - a.updatedAt), [designs]), shown = mine.filter((d) => (!show || (show === 'live') === !!listed.get(d.id)?.live) && (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div>
      <header><h1 className="text-xl font-semibold">Interactive</h1><p className="mt-0.5 text-[13px] text-soft">Pages that people click through, explore and find their own way in</p></header>
      {may && <section aria-label="Start something" className="mt-6"><h2 className="mb-3 text-base font-semibold">What do you want to make?</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{STARTS.map((s) => <li key={s.id}><button type="button" disabled={busy} onClick={() => { setBusy(true); void startInteractive(go, s).finally(() => setBusy(false)) }} className="group flex w-full items-center gap-3.5 rounded-2xl bg-ground p-3.5 text-left transition-shadow hover:shadow-card">
          <img src={`/brand/sizes/${s.art}.webp`} alt="" width={64} height={64} className="size-16 shrink-0 object-contain transition-transform group-hover:scale-105" /><span><span className="block text-sm font-semibold">{s.name}</span><span className="mt-0.5 block text-xs text-soft">{s.hint}</span></span></button></li>)}</ul>
      </section>}
      {mine.some((d) => listed.has(d.id)) && <section className="mt-9" aria-label="Results"><h2 className="mb-3 text-base font-semibold">Results</h2>
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{mine.filter((d) => listed.has(d.id)).slice(0, 6).map((d) => { const p = listed.get(d.id)!; return <li key={d.id}><Link to={`/interactive/${d.id}/results`} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3 hover:bg-ground"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-deep"><ChartColumn size={16} /></span><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{d.title}</span><span className="block text-xs text-soft">{p.live ? 'Online' : 'Offline'}, {p.answers} {p.answers === 1 ? 'answer' : 'answers'}</span></span></Link></li> })}</ul></section>}
      <section className="mt-9">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your interactive projects</h2>
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          {listed.size > 0 && <select aria-label="Show" className="field w-auto" value={show} onChange={(e) => setShow(e.target.value as Show)}><option value="">Published and drafts</option><option value="live">Published</option><option value="draft">Drafts</option></select>}
          <label className="relative w-full sm:w-52"><span className="sr-only">Search interactive projects</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={MousePointerClick} title={mine.length ? 'No projects here' : 'Nothing interactive yet'} body={mine.length ? 'Try part of the name, or another folder.' : 'Start one above, pick a template below, or open any design and choose Make interactive in its File menu.'} />}
      </section>
      {may && <TemplateShelf />}
      <p className="mt-9 rounded-xl bg-ground p-4 text-[13px] text-soft">Try a project with Preview, then publish it at an address of its own, or download it as a web page that opens in any browser. A PDF or picture of it keeps the look, but nothing in it can be clicked.</p>
    </div>
  )
}
