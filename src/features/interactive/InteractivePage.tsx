import { FolderOpen, MousePointerClick, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState } from '@/components/ui'
import { DesignGrid } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { useRight, useWork } from '@/stores/work'
import { STARTS, startInteractive } from './starts'

export default function InteractivePage() {
  useTitle('Interactive')
  const { designs, folders } = useWork(), may = useRight('create'), go = useNavigate(), [busy, setBusy] = useState(false), [q, setQ] = useState(''), [folder, setFolder] = useState('')
  const mine = useMemo(() => designs.filter((d) => d.trashedAt === null && d.categoryId === 'interactive').sort((a, b) => b.updatedAt - a.updatedAt), [designs]), shown = mine.filter((d) => (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div>
      <header><h1 className="text-xl font-semibold">Interactive</h1><p className="mt-0.5 text-[13px] text-soft">Pages that people click through, explore and find their own way in</p></header>
      {may && <section aria-label="Start something" className="mt-6"><h2 className="mb-3 text-base font-semibold">What do you want to make?</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{STARTS.map((s) => <li key={s.id}><button type="button" disabled={busy} onClick={() => { setBusy(true); void startInteractive(go, s).finally(() => setBusy(false)) }} className="group flex w-full items-center gap-3.5 rounded-2xl bg-ground p-3.5 text-left transition-shadow hover:shadow-card">
          <img src={`/brand/sizes/${s.art}.webp`} alt="" width={64} height={64} className="size-16 shrink-0 object-contain transition-transform group-hover:scale-105" /><span><span className="block text-sm font-semibold">{s.name}</span><span className="mt-0.5 block text-xs text-soft">{s.hint}</span></span></button></li>)}</ul>
      </section>}
      <section className="mt-9">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your interactive projects</h2>
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <label className="relative w-full sm:w-52"><span className="sr-only">Search interactive projects</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={MousePointerClick} title={mine.length ? 'No projects here' : 'Nothing interactive yet'} body={mine.length ? 'Try part of the name, or another folder.' : 'Start one above, or open any design and choose Make interactive in its File menu.'} />}
      </section>
      <p className="mt-9 rounded-xl bg-ground p-4 text-[13px] text-soft">Try a project with Preview, then download it as a web page that opens in any browser. A PDF or picture of it keeps the look, but nothing in it can be clicked.</p>
    </div>
  )
}
