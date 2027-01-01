import { useWork } from '@/stores/work'
import { ChevronRight, Ellipsis, Folder, FolderInput, FolderPlus, House, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { IconButton, Menu, MenuItem, Modal } from '@/components/ui'
import { createAssetFolder, folderTree, moveAssetFolder, moveAssets, renameAssetFolder, trashAssetFolder } from '@/stores/assets'
import { useLibrary } from '@/stores/library'
import { askText } from '@/stores/ui'
import type { AssetFolder } from '@/types'
import { cx } from '@/utils'
import { droppedAssets, hasAssets } from './workspace'

export async function newFolder(parentId: string | null): Promise<AssetFolder | undefined> {
  const name = await askText({ title: parentId ? 'New folder inside this one' : 'New folder', label: 'Folder name', value: '', confirmLabel: 'Create' })
  return name ? createAssetFolder(name, parentId) : undefined
}

/** Folders, indented by level. `without` leaves out a folder and what is below it. */
function rows(all: AssetFolder[], without?: string): { f: AssetFolder; depth: number }[] {
  const skip = new Set(without ? folderTree(without, all) : []), out: { f: AssetFolder; depth: number }[] = []
  const walk = (parent: string | null, depth: number) => { for (const f of all) if (f.parentId === parent && !f.trashedAt && !skip.has(f.id)) { out.push({ f, depth }); walk(f.id, depth + 1) } }
  walk(null, 0)
  return out
}

export function FolderSelect({ value, onPick, without }: { value?: string | null; onPick: (id: string | null) => void; without?: string }) {
  const folders = useWork().assetFolders
  const item = (id: string | null, name: string, depth: number, Icon: typeof Folder) => <li key={id}><button type="button" aria-current={value === id} onClick={() => onPick(id)} style={{ paddingLeft: 10 + depth * 16 }} className={cx('flex w-full items-center gap-2 rounded-lg py-2 pr-2 text-left text-[13px] hover:bg-ground', value === id && 'bg-brand-tint text-brand-deep')}><Icon size={15} className="shrink-0" /><span className="truncate">{name}</span></button></li>
  return (
    <ul aria-label="Folders">
      {item(null, 'Top level', 0, House)}
      {rows(folders, without).map(({ f, depth }) => item(f.id, f.name, depth + 1, Folder))}
      <li className="mt-1 border-t border-line pt-1"><button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-brand-deep hover:bg-ground" onClick={() => void newFolder(null).then((f) => f && onPick(f.id))}><FolderPlus size={15} />New folder</button></li>
    </ul>
  )
}

/** Drop files on it to move them. */
export function useFolderDrop(id: string | null) {
  const [over, setOver] = useState(false)
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => { if (hasAssets(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true) } },
      onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
      onDrop: (e: React.DragEvent) => { setOver(false); const list = droppedAssets(e, useLibrary.getState().assets); if (list.length) { e.preventDefault(); e.stopPropagation(); void moveAssets(list.map((a) => a.id), id) } },
    },
  }
}

export function FolderCard({ folder: f, count, onOpen }: { folder: AssetFolder; count: number; onOpen: () => void }) {
  const { over, props } = useFolderDrop(f.id), [moving, setMoving] = useState(false)
  const rename = async () => { const name = await askText({ title: 'Rename folder', label: 'Folder name', value: f.name, confirmLabel: 'Rename' }); if (name) await renameAssetFolder(f.id, name) }
  return (
    <div {...props} className={cx('flex items-center rounded-xl border bg-white', over ? 'border-brand bg-brand-tint' : 'border-line hover:border-field')}>
      <button type="button" onClick={onOpen} aria-label={`Open folder ${f.name}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-3 pl-3.5 text-left"><Folder size={20} className="shrink-0 fill-brand-tint text-brand" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{f.name}</span><span className="block text-xs text-soft">{count} {count === 1 ? 'file' : 'files'}</span></span></button>
      <Menu align="end" width={184} trigger={({ open, toggle }) => <IconButton icon={Ellipsis} size={16} tip="none" label={`More for folder ${f.name}`} aria-expanded={open} className="mr-1.5 size-8" onClick={toggle} />}>
        <MenuItem icon={Pencil} onSelect={() => void rename()}>Rename</MenuItem>
        <MenuItem icon={FolderInput} onSelect={() => setMoving(true)}>Move to</MenuItem>
        <MenuItem icon={FolderPlus} onSelect={() => void newFolder(f.id)}>New folder inside</MenuItem>
        <MenuItem icon={Trash2} danger onSelect={() => void trashAssetFolder(f.id)}>Move to trash</MenuItem>
      </Menu>
      {moving && <Modal title={`Move "${f.name}"`} width={360} onClose={() => setMoving(false)}><FolderSelect value={f.parentId} without={f.id} onPick={(id) => { setMoving(false); void moveAssetFolder(f.id, id) }} /></Modal>}
    </div>
  )
}

export function Crumbs({ path, onOpen }: { path: AssetFolder[]; onOpen: (id: string | null) => void }) {
  const top = useFolderDrop(null)
  return (
    <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center text-sm">
      <button type="button" {...top.props} onClick={() => onOpen(null)} className={cx('rounded-md px-1.5 py-1 hover:bg-ground', top.over && 'bg-brand-tint')}>All files</button>
      {path.map((f, i) => <span key={f.id} className="flex min-w-0 items-center"><ChevronRight size={14} className="shrink-0 text-soft" /><button type="button" aria-current={i === path.length - 1 ? 'page' : undefined} onClick={() => onOpen(f.id)} className={cx('truncate rounded-md px-1.5 py-1 hover:bg-ground', i === path.length - 1 && 'font-medium')}>{f.name}</button></span>)}
    </nav>
  )
}
