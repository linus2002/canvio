import { Check, FolderHeart, FolderPlus, MoreHorizontal, Pencil, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState, IconButton, Menu, MenuItem } from '@/components/ui'
import { useLibrary } from '@/stores/library'
import { askConfirm, askText, toast } from '@/stores/ui'
import { CATEGORIES } from './categories'
import { addToList, deleteList, makeList, moveToList, removeFromList, renameList, useMemory } from './memory'
import { uploadItems } from './providers/uploads'
import { rank } from './rank'
import { Items } from './Results'
import { MOST, type SavedList } from './saved'
import type { Found } from './types'

/* What somebody kept for themselves: favourites, lists with a name, and their own uploads. */

type Info = (f: Found) => void

export async function newList(): Promise<string | null> {
  const name = await askText({ title: 'New list', label: 'Name', value: '', confirmLabel: 'Create' })
  if (!name?.trim()) return null
  const id = makeList(name)
  if (!id) toast(`You can have at most ${MOST.lists} lists`, 'error')
  return id
}
/** Puts a piece into a list, or takes it out. */
export function ListMenu({ f }: { f: Found }) {
  const lists = useMemory((s) => s.lists), inside = lists.filter((l) => l.items.some((x) => x.id === f.id))
  return (
    <Menu width={240} trigger={({ open, toggle }) => <Button size="sm" icon={FolderPlus} aria-expanded={open} onClick={toggle}>{inside.length ? `In ${inside.length === 1 ? inside[0].name.slice(0, 24) : `${inside.length} lists`}` : 'Add to a list'}</Button>}>
      {lists.map((l) => { const on = inside.includes(l); return <MenuItem key={l.id} icon={on ? Check : FolderHeart} hint={on ? 'Remove' : String(l.items.length)} onSelect={() => { if (on) removeFromList(l.id, f.id); else { addToList(l.id, f); toast(`Added to ${l.name}`, 'success') } }}>{l.name}</MenuItem> })}
      {inside.length === 1 && lists.filter((l) => l !== inside[0]).slice(0, 8).map((l) => <MenuItem key={`m${l.id}`} icon={FolderHeart} onSelect={() => { moveToList(inside[0].id, l.id, f); toast(`Moved to ${l.name}`, 'success') }}>{`Move to ${l.name}`}</MenuItem>)}
      <MenuItem icon={FolderPlus} onSelect={() => void newList().then((id) => { if (id) addToList(id, f) })}>New list</MenuItem>
    </Menu>
  )
}

/** Things of one kind go together, since a photo and a sound cannot share a row. */
export const Mixed = ({ items, onInfo }: { items: Found[]; onInfo: Info }) => <div className="space-y-2">{CATEGORIES.filter((c) => items.some((f) => f.type === c.type)).map((c) => <Items key={c.type} items={items.filter((f) => f.type === c.type)} type={c.type} onInfo={onInfo} />)}</div>

export function Shelf({ title, items, onInfo, few = 12, extra, empty }: { title: string; items: Found[]; onInfo: Info; few?: number; extra?: React.ReactNode; empty?: string }) {
  const [all, setAll] = useState(false)
  if (!items.length && !empty) return null
  return (
    <section aria-label={title} className="border-t border-line py-3 first:border-t-0 first:pt-0">
      <div className="mb-1.5 flex min-h-8 items-center justify-between gap-2"><h3 className="min-w-0 truncate text-[13px] font-medium">{title}{items.length > 0 && <span className="ml-1.5 text-xs font-normal text-soft">{items.length}</span>}</h3><div className="flex shrink-0 items-center gap-1">{items.length > few && <button type="button" className="rounded px-1 text-xs text-brand-deep hover:underline" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show all'}</button>}{extra}</div></div>
      {items.length ? <Mixed items={all ? items : items.slice(0, few)} onInfo={onInfo} /> : <p className="text-[13px] text-soft">{empty}</p>}
    </section>
  )
}
const More = ({ l }: { l: SavedList }) => (
  <Menu align="end" width={180} trigger={({ open, toggle }) => <IconButton icon={MoreHorizontal} label={`Options for ${l.name}`} aria-expanded={open} onClick={toggle} />}>
    <MenuItem icon={Pencil} onSelect={() => void askText({ title: 'Rename list', label: 'Name', value: l.name, confirmLabel: 'Rename' }).then((n) => { if (n?.trim()) renameList(l.id, n) })}>Rename</MenuItem>
    <MenuItem icon={Trash2} danger onSelect={() => void (l.items.length ? askConfirm({ title: `Delete ${l.name}?`, body: 'The list goes away. Designs that use its pieces stay as they are.', confirmLabel: 'Delete list', danger: true }) : Promise.resolve(true)).then((yes) => { if (yes) deleteList(l.id) })}>Delete</MenuItem>
  </Menu>
)

export function Saved({ onInfo }: { onInfo: Info }) {
  const { favourites, lists } = useMemory(), assets = useLibrary((s) => s.assets), [q, setQ] = useState(''), go = useNavigate()
  const mine = useMemo(() => uploadItems(assets).sort((a, b) => (b.added ?? 0) - (a.added ?? 0)), [assets])
  const only = (l: Found[]) => (q.trim() ? rank(q, l).items : l), any = favourites.length + lists.length + mine.length > 0
  const parts = [only(favourites), ...lists.map((l) => only(l.items)), only(mine)], none = !!q.trim() && !parts.some((p) => p.length)
  return (
    <div>
      <div className="mb-3 flex gap-2">
        {any && <label className="relative min-w-0 flex-1"><span className="sr-only">Search what you saved</span><Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-soft" /><input className="field !pl-8" placeholder="Search what you saved" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></label>}
        <Button icon={FolderPlus} onClick={() => void newList()}>New list</Button>
      </div>
      {!any && <EmptyState icon={FolderHeart} title="Nothing saved yet" body="Open the details of any piece to add it to your favourites or to a list. It is then here in every project." />}
      {none && <p className="py-6 text-center text-[13px] text-soft">Nothing you saved matches "{q.trim()}".</p>}
      <Shelf title="Favourites" items={parts[0]} onInfo={onInfo} />
      {lists.map((l, i) => (!q.trim() || parts[i + 1].length > 0) && <Shelf key={l.id} title={l.name} items={parts[i + 1]} onInfo={onInfo} few={8} empty="This list is empty." extra={<More l={l} />} />)}
      <Shelf title="Your uploads" items={parts.at(-1)!} onInfo={onInfo} extra={<button type="button" className="rounded px-1 text-xs text-brand-deep hover:underline" onClick={() => void go('/library')}>Media library</button>} />
    </div>
  )
}
