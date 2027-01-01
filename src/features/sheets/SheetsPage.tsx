import { ArrowDownUp, FileUp, Plus, Search, Table2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { startBlank } from '@/features/projects/actions'
import { DesignGrid } from '@/features/projects/DesignCard'
import { SHEETS } from '@/features/studios/studios'
import { useTitle } from '@/hooks'
import { useRight, useWork } from '@/stores/work'
import { toast } from '@/stores/ui'
import type { DesignMeta } from '@/types'
import { cx, errorMessage } from '@/utils'
import type { SheetTemplate } from './templates'

const VIEWS = [{ id: 'recent', name: 'Recent' }, { id: 'starred', name: 'Starred' }, { id: 'shared', name: 'Shared with you' }, { id: 'trash', name: 'Trash' }] as const
type View = (typeof VIEWS)[number]['id']
const SORTS: Record<string, { label: string; by: (a: DesignMeta, b: DesignMeta) => number }> = { edited: { label: 'Last edited', by: (a, b) => b.updatedAt - a.updatedAt }, created: { label: 'Date created', by: (a, b) => b.createdAt - a.createdAt }, name: { label: 'Name', by: (a, b) => a.title.localeCompare(b.title) } }
const NONE: Record<View, [string, string]> = { recent: ['No spreadsheets yet', 'Start blank, use a template or open a file.'], starred: ['Nothing starred', 'Star a spreadsheet to find it here.'], shared: ['Nothing shared with you', 'Spreadsheets that others share with you are listed here.'], trash: ['The trash is empty', 'Deleted spreadsheets stay here until you remove them for good.'] }

function Templates({ go }: { go: (path: string) => void }) {
  const [list, setList] = useState<SheetTemplate[]>([]), [group, setGroup] = useState(''), [art, setArt] = useState<Record<string, string>>({}), [busy, setBusy] = useState('')
  useEffect(() => {
    let live = true
    const made: string[] = []
    void (async () => {
      const { TEMPLATES } = await import('./templates')
      if (live) setList(TEMPLATES)
      const { templateArt } = await import('./templates/art')
      for (const t of TEMPLATES) { if (!live) return; const url = await templateArt(t).catch(() => ''); if (!url) continue; if (!live) { URL.revokeObjectURL(url); return } made.push(url); setArt((a) => ({ ...a, [t.id]: url })) }
    })()
    return () => { live = false; made.forEach((u) => URL.revokeObjectURL(u)) }
  }, [])
  const use = async (t: SheetTemplate) => {
    if (busy) return
    setBusy(t.id)
    try { const { createDesign } = await import('@/stores/library'), d = await createDesign({ title: t.name, categoryId: 'sheet', width: 1200, height: 750, kind: 'sheet', sheet: t.make(), extra: { templateId: `sheet-${t.id}` } }); if (d) go(`/sheet/${d.id}`) } finally { setBusy('') }
  }
  const groups = [...new Set(list.map((t) => t.group))]
  return (
    <section className="mt-9">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Start from a template</h2>
        <div role="group" aria-label="Kinds of template" className="flex flex-wrap gap-1.5">{['', ...groups].map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={cx('h-7 rounded-full border px-3 text-xs', group === g ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{g || 'All'}</button>)}</div>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-7">
        {list.filter((t) => !group || t.group === group).map((t) => (
          <li key={t.id}>
            <button type="button" disabled={!!busy} onClick={() => void use(t)} className="group w-full rounded-xl text-left">
              <span aria-hidden className="block aspect-[8/5] overflow-hidden rounded-xl border border-line bg-white transition group-hover:border-brand group-hover:shadow-lift">{art[t.id] && <img src={art[t.id]} alt="" className="size-full object-cover object-left-top" />}</span>
              <span className="mt-1.5 block truncate px-0.5 text-[13px] font-medium">{t.name}</span><span className="block truncate px-0.5 text-xs text-soft">{t.line}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function SheetsPage() {
  const nav = useNavigate(), go = (p: string) => void nav(p), { designs } = useWork(), may = useRight('create'), file = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<View>('recent'), [q, setQ] = useState(''), [sort, setSort] = useState('edited'), [busy, setBusy] = useState(false), [over, setOver] = useState(false)
  useTitle('Sheets')
  const mine = useMemo(() => designs.filter((d) => d.kind === 'sheet'), [designs])
  const shown = mine.filter((d) => (view === 'trash' ? d.trashedAt !== null : d.trashedAt === null && (view !== 'starred' || d.starred) && (view !== 'shared' || d.origin === 'shared')) && d.title.toLowerCase().includes(q.trim().toLowerCase())).sort(SORTS[sort].by)
  const open = async (f: File | undefined) => {
    if (!f || busy) return
    setBusy(true)
    try {
      if (/\.canvio$/i.test(f.name)) { await (await import('@/features/projects/actions')).openSharedFile(nav, f); return }
      const d = await (await import('./files/open')).spreadsheetFromFile(f)
      if (d) go(`/sheet/${d.id}`)
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className={cx('rounded-2xl', over && 'outline-2 outline-dashed outline-offset-8 outline-brand')} onDragOver={(e) => { if (may && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e) => { if (may && e.dataTransfer.files.length) { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]) } }}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><img src="/brand/studios/sheet.webp" alt="" width={52} height={52} className="size-13" /><div><h1 className="text-xl font-semibold">Sheets</h1><p className="mt-0.5 text-[13px] text-soft">{SHEETS.line}</p></div></div>
        {may && <div className="flex gap-2">
          <input ref={file} type="file" hidden accept=".xlsx,.xlsm,.csv,.tsv,.txt,.canvio" aria-label="Spreadsheet file" data-testid="open-sheet-file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          <Button icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening' : 'Open a file'}</Button>
          <Button variant="primary" icon={Plus} onClick={() => void startBlank(nav, 'sheet', { width: 1200, height: 750, name: 'Spreadsheet', kind: 'sheet' })}>Blank spreadsheet</Button>
        </div>}
      </header>
      {may && <Templates go={go} />}
      <section className="mt-9">
        <h2 className="mb-3 text-base font-semibold">Your spreadsheets</h2>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Which spreadsheets" className="mr-auto flex flex-wrap gap-1.5">{VIEWS.map((x) => <button key={x.id} type="button" aria-pressed={view === x.id} onClick={() => setView(x.id)} className={cx('h-8 rounded-full border px-3 text-xs', view === x.id ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{x.name}</button>)}</div>
          <label className="relative w-full sm:w-60"><span className="sr-only">Search spreadsheets</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search spreadsheets" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <label className="relative"><span className="sr-only">Sort by</span><ArrowDownUp size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto pl-9" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></label>
        </div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={Table2} title={q ? 'No spreadsheets match' : NONE[view][0]} body={q ? 'Try part of the name.' : NONE[view][1]} />}
      </section>
    </div>
  )
}
