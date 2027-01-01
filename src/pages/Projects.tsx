import { useRight, useWork } from '@/stores/work'
import { useTeam } from '@/stores/workspace'
import { ArrowDownUp, Ellipsis, FolderPlus, FolderOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, EmptyState, IconButton, Menu, MenuItem } from '@/components/ui'
import { DESIGN_DRAG, DesignGrid } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { createFolder, deleteFolder, patchDesign, renameFolder } from '@/stores/library'
import { askConfirm, askText, toast, useUi } from '@/stores/ui'
import type { DesignMeta, Folder } from '@/types'
import { cx } from '@/utils'

const SORTS: Record<string, { label: string; by: (a: DesignMeta, b: DesignMeta) => number }> = {
  edited: { label: 'Last edited', by: (a, b) => b.updatedAt - a.updatedAt },
  created: { label: 'Date created', by: (a, b) => b.createdAt - a.createdAt },
  name: { label: 'Name', by: (a, b) => a.title.localeCompare(b.title) },
}

function FolderTile({ folder: f, count }: { folder: Folder; count: number }) {
  const [over, setOver] = useState(false)
  const rename = async () => { const name = await askText({ title: 'Rename folder', label: 'Folder name', value: f.name, confirmLabel: 'Rename' }); if (name) await renameFolder(f.id, name) }
  const remove = async () => { if (await askConfirm({ title: `Delete "${f.name}"?`, body: 'The designs inside move back to the top level. None are deleted.', confirmLabel: 'Delete folder', danger: true })) await deleteFolder(f.id) }
  return (
    <li
      className={cx('flex items-center rounded-xl border pr-1', over ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DESIGN_DRAG)) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const id = e.dataTransfer.getData(DESIGN_DRAG); if (id) void patchDesign(id, { folderId: f.id }).then(() => toast(`Moved to ${f.name}`, 'success')) }}
    >
      <Link to={`/projects/${f.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3">
        <span className="size-10 shrink-0 rounded-lg" style={{ background: f.color }} />
        <span className="min-w-0"><span className="block truncate text-sm font-medium">{f.name}</span><span className="text-xs text-soft">{count} {count === 1 ? 'design' : 'designs'}</span></span>
      </Link>
      <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label={`More for ${f.name}`} tip="none" aria-expanded={open} onClick={toggle} />}>
        <MenuItem icon={Pencil} onSelect={() => void rename()}>Rename</MenuItem>
        <MenuItem icon={Trash2} danger onSelect={() => void remove()}>Delete folder</MenuItem>
      </Menu>
    </li>
  )
}

export default function Projects() {
  const { folderId } = useParams()
  const go = useNavigate()
  const { designs, folders } = useWork(), team = useTeam(), may = useRight('create'), home = team ? 'Team projects' : 'Your projects'
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('edited')
  const folder = folders.find((f) => f.id === folderId)
  useTitle(folder?.name ?? home)
  const own = designs.filter((d) => !d.trashedAt)
  // Searching looks everywhere; browsing shows one level.
  const shown = own.filter((d) => (q ? d.title.toLowerCase().includes(q.toLowerCase()) : folderId ? d.folderId === folderId : !d.folderId)).sort(SORTS[sort].by)
  const add = async () => { const name = await askText({ title: 'New folder', label: 'Folder name', value: '', confirmLabel: 'Create folder' }); if (name) await createFolder(name) }

  if (folderId && !folder) return <EmptyState icon={FolderOpen} title="This folder no longer exists" body={`Its designs are in ${home}.`} action={<Button onClick={() => void go('/projects')}>Open {home}</Button>} />

  return (
    <>
      {folder && <Link to="/projects" className="mb-1 inline-block rounded text-[13px] text-brand-deep hover:underline">{home}</Link>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{folder?.name ?? home}</h1>
        <div className="flex gap-2">
          {!folder && may && <Button icon={FolderPlus} onClick={() => void add()}>New folder</Button>}
          {may && <Button variant="primary" icon={Plus} onClick={() => useUi.getState().setCreateOpen(true)}>Create a design</Button>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <label className="relative w-full max-w-sm">
          <span className="sr-only">Search projects</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
          <input className="field pl-9" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="relative">
          <span className="sr-only">Sort by</span>
          <ArrowDownUp size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
          <select className="field w-auto pl-9" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
        </label>
      </div>
      {!folder && !q && folders.length > 0 && <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{folders.map((f) => <FolderTile key={f.id} folder={f} count={own.filter((d) => d.folderId === f.id).length} />)}</ul>}
      <div className="mt-6">
        {shown.length ? <DesignGrid designs={shown} /> : (
          <EmptyState icon={FolderOpen} title={q ? 'No projects match' : folder ? 'This folder is empty' : 'No designs yet'} body={q ? 'Try part of the name.' : folder ? 'Use Move to folder on a design to add it here.' : 'Designs you create are listed here.'} action={!q && may && <Button variant="primary" onClick={() => useUi.getState().setCreateOpen(true)}>Create a design</Button>} />
        )}
      </div>
    </>
  )
}
