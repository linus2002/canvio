import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton, Modal, Spinner } from '@/components/ui'
import { useAct, useOnline } from '@/features/online/parts'
import { Label } from '@/features/social/parts'
import { api } from '@/services/workspace/api'
import { toast } from '@/stores/ui'
import { Picture, many } from './parts'
import type { Collection, Found } from './types'

const dayText = (at: number | null) => { if (!at) return ''; const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const dayFrom = (v: string, end = false) => (v ? new Date(`${v}T${end ? '23:59:59' : '00:00:00'}`).getTime() : null)

/** Puts one resource in lists of one's own. Everybody can see such a list. */
export function AddToCollection({ item, onClose }: { item: string; onClose: () => void }) {
  const { data, reload } = useOnline<{ items: Collection[] }>('/market/me/collections'), [busy, act] = useAct(), [title, setTitle] = useState('')
  const put = (c: Collection, on: boolean) => act(async () => { await api('PATCH', `/market/collections/${c.id}`, { items: on ? [...c.items.map((i) => i.id), item] : c.items.map((i) => i.id).filter((x) => x !== item) }); reload() })
  return (
    <Modal title="Add to a collection" width={420} onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      {!data ? <Spinner /> : <>
        {data.items.length > 0 && <ul className="mb-4 space-y-1">{data.items.map((c) => { const on = c.items.some((i) => i.id === item); return <li key={c.id}><label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] hover:bg-ground"><input type="checkbox" className="accent-brand" checked={on} disabled={busy} onChange={() => void put(c, !on)} /><span className="min-w-0 flex-1 truncate">{c.title}</span><span className="text-xs text-soft">{many(c.total, 'resource')}</span></label></li> })}</ul>}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api('POST', '/market/collections', { title, items: [item] }); setTitle(''); reload() }, 'Collection created') }}><div className="flex-1"><Label text="New collection" hint="Everybody can see it on your creator page"><input className="field" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></Label></div><Button type="submit" className="mb-5" disabled={busy || title.trim().length < 2}>Create</Button></form>
      </>}
    </Modal>
  )
}

/** Name, words, order and, for lists of the marketplace itself, the time it is shown. */
export function CollectionForm({ start, kinds, onClose, onSaved }: { start?: Collection; kinds?: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ title: start?.title ?? '', about: start?.about ?? '', kind: start?.kind ?? (kinds ? 'editor' : 'creator'), from: dayText(start?.startsAt ?? null), to: dayText(start?.endsAt ?? null), live: start?.live ?? true }), [items, setItems] = useState(start?.items ?? []), [busy, act] = useAct()
  const [q, setQ] = useState(''), found = useOnline<Found>(q.trim() ? `/market/search?q=${encodeURIComponent(q.trim())}` : null).data
  const move = (k: number, by: number) => setItems((l) => { const n = [...l], [x] = n.splice(k, 1); n.splice(k + by, 0, x); return n })
  const save = () => act(async () => { const body = { title: f.title, about: f.about, items: items.map((i) => i.id), live: f.live, ...(f.kind === 'season' ? { startsAt: dayFrom(f.from), endsAt: dayFrom(f.to, true) } : {}) }; await (start ? api('PATCH', `/market/collections/${start.id}`, body) : api('POST', '/market/collections', { ...body, kind: f.kind })); toast('Collection saved', 'success'); onSaved() })
  return (
    <Modal title={start ? 'Edit collection' : 'New collection'} width={560} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || f.title.trim().length < 2} onClick={() => void save()}>Save</Button></>}>
      <div className="space-y-4">
        <Label text="Name"><input className="field" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Label>
        <Label text="Description"><textarea className="field min-h-16" maxLength={500} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Label>
        {kinds && !start && <Label text="Where it is shown"><select className="field" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Collection['kind'] })}><option value="editor">Under "Collections by our editors"</option><option value="season">Under "In season", between two dates</option></select></Label>}
        {f.kind === 'season' && <div className="grid grid-cols-2 gap-3"><Label text="First day"><input type="date" className="field" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Label><Label text="Last day"><input type="date" className="field" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label></div>}
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={f.live} onChange={(e) => setF({ ...f, live: e.target.checked })} />Show it to everybody</label>
        <div><p className="mb-1.5 text-[13px] font-medium">Resources</p>
          {items.length > 0 && <ul className="mb-2 divide-y divide-line rounded-lg border border-line">{items.map((i, k) => <li key={i.id} className="flex items-center gap-2 px-2 py-1.5 text-[13px]"><span className="size-9 shrink-0 overflow-hidden rounded bg-ground"><Picture pic={i.pic} name="" fill /></span><span className="min-w-0 flex-1 truncate">{i.name}</span><IconButton icon={ArrowUp} label={`Move ${i.name} up`} disabled={!k} onClick={() => move(k, -1)} /><IconButton icon={ArrowDown} label={`Move ${i.name} down`} disabled={k === items.length - 1} onClick={() => move(k, 1)} /><IconButton icon={X} label={`Remove ${i.name}`} onClick={() => setItems(items.filter((x) => x.id !== i.id))} /></li>)}</ul>}
          <input className="field" type="search" aria-label="Find resources to add" placeholder="Find resources to add" value={q} onChange={(e) => setQ(e.target.value)} />
          {found && <ul className="thin-scroll mt-1 max-h-44 overflow-y-auto">{found.items.filter((i) => !items.some((x) => x.id === i.id)).slice(0, 12).map((i) => <li key={i.id}><button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-ground" onClick={() => setItems([...items, i])}><span className="size-8 shrink-0 overflow-hidden rounded bg-ground"><Picture pic={i.pic} name="" fill /></span><span className="truncate">{i.name}</span><span className="ml-auto shrink-0 text-xs text-soft">Add</span></button></li>)}{!found.items.length && <li className="px-2 py-1.5 text-[13px] text-soft">Nothing found</li>}</ul>}
        </div>
      </div>
    </Modal>
  )
}
