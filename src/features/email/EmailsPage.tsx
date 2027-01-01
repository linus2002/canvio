import { ArrowDownUp, FolderOpen, Mail, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { DesignGrid } from '@/features/projects/DesignCard'
import { EMAILS } from '@/features/studios/studios'
import { useTitle } from '@/hooks'
import { createFolder } from '@/stores/library'
import { askText } from '@/stores/ui'
import { useRight, useWork } from '@/stores/work'
import type { DesignMeta } from '@/types'
import { cx } from '@/utils'
import { TemplateGrid } from './TemplateGrid'
import { artUrl } from './pictures'
import { startEmail } from './start'
import { ART, STARTS } from './templates'

const VIEWS = [{ id: 'recent', name: 'Recent' }, { id: 'drafts', name: 'Drafts' }, { id: 'waiting', name: 'In review' }, { id: 'approved', name: 'Approved' }, { id: 'starred', name: 'Starred' }, { id: 'shared', name: 'Shared with you' }, { id: 'trash', name: 'Trash' }] as const
type View = (typeof VIEWS)[number]['id']
const SORTS: Record<string, { label: string; by: (a: DesignMeta, b: DesignMeta) => number }> = { edited: { label: 'Last edited', by: (a, b) => b.updatedAt - a.updatedAt }, created: { label: 'Date created', by: (a, b) => b.createdAt - a.createdAt }, name: { label: 'Name', by: (a, b) => a.title.localeCompare(b.title) } }
const NONE: Record<View, [string, string]> = {
  recent: ['No emails yet', 'Start with an empty one or use a template.'], drafts: ['No drafts', 'Emails that are not approved yet are listed here.'], waiting: ['Nothing waits for review', 'Share an email and use Review in the editor to ask someone to look at it.'], approved: ['Nothing approved yet', 'Emails a reviewer approved are listed here.'],
  starred: ['Nothing starred', 'Star an email to find it here.'], shared: ['Nothing shared with you', 'Emails that others share with you are listed here.'], trash: ['The trash is empty', 'Deleted emails stay here until you remove them for good.'],
}
const fits = (d: DesignMeta, v: View): boolean => {
  if (v === 'trash') return d.trashedAt !== null
  const r = d.online?.review ?? 'none'
  return d.trashedAt === null && (v === 'recent' || (v === 'drafts' ? r !== 'approved' && r !== 'waiting' : v === 'waiting' ? r === 'waiting' : v === 'approved' ? r === 'approved' : v === 'starred' ? d.starred : d.origin === 'shared'))
}

export default function EmailsPage() {
  const go = useNavigate(), { designs, folders } = useWork(), may = useRight('create'), [view, setView] = useState<View>('recent'), [folder, setFolder] = useState(''), [q, setQ] = useState(''), [sort, setSort] = useState('edited'), [busy, setBusy] = useState('')
  useTitle('Email')
  const mine = useMemo(() => designs.filter((d) => d.kind === 'email'), [designs]), shown = mine.filter((d) => fits(d, view) && (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase())).sort(SORTS[sort].by)
  const start = async (id: string, template?: string) => { if (busy) return; setBusy(id); await startEmail(go, template); setBusy('') }
  const addFolder = async () => { const name = await askText({ title: 'New folder', label: 'Name', value: '', confirmLabel: 'Create' }); if (name?.trim()) { const f = await createFolder(name.trim()); if (f) setFolder(f.id) } }
  return (
    <div>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><img src="/brand/studios/email.webp" alt="" width={52} height={52} className="size-13" /><div><h1 className="text-xl font-semibold">Email</h1><p className="mt-0.5 text-[13px] text-soft">{EMAILS.line}</p></div></div>
        {may && <Button variant="primary" icon={Plus} disabled={!!busy} onClick={() => void start('blank')}>New email</Button>}
      </header>
      {may && <section aria-label="Start an email" className="mt-6"><ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{STARTS.map((s) => <li key={s.id}><button type="button" disabled={!!busy} onClick={() => void start(s.id, s.template ?? undefined)} className="flex h-full w-full items-center gap-3 rounded-xl border border-line bg-white p-3 text-left max-sm:gap-2.5 max-sm:p-2.5 max-sm:[&_img]:size-9 transition hover:border-brand hover:shadow-lift"><img src={artUrl(`${ART}${s.art}-square`)} alt="" width={44} height={44} className="size-11 shrink-0 rounded-lg" /><span className="min-w-0"><span className="block text-[13px] font-medium">{s.name}</span><span className="block text-xs text-soft">{s.about}</span></span></button></li>)}</ul></section>}
      <section className="mt-9">
        <h2 className="mb-3 text-base font-semibold">Your emails</h2>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Which emails" className="mr-auto flex flex-wrap gap-1.5">{VIEWS.map((x) => <button key={x.id} type="button" aria-pressed={view === x.id} onClick={() => setView(x.id)} className={cx('h-8 rounded-full border px-3 text-xs', view === x.id ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{x.name}</button>)}</div>
          <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => (e.target.value === '+' ? void addFolder() : setFolder(e.target.value))}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}{may && <option value="+">New folder</option>}</select></label>
          <label className="relative w-full sm:w-52"><span className="sr-only">Search emails</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search emails" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <label className="relative"><span className="sr-only">Sort by</span><ArrowDownUp size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto pl-9" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></label>
        </div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={Mail} title={q || folder ? 'No emails here' : NONE[view][0]} body={q ? 'Try part of the name.' : folder ? 'Use Move on an email to put it in this folder.' : NONE[view][1]} />}
      </section>
      {may && <section className="mt-9"><h2 className="mb-3 text-base font-semibold">Start from a template</h2><TemplateGrid busy={busy} onUse={(t) => void start(t.id, t.id)} /></section>}
    </div>
  )
}
