import { Presentation, Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState, Modal } from '@/components/ui'
import { Thumbnail } from '@/features/projects/DesignCard'
import { useWork } from '@/stores/work'
import type { LayoutId } from './layouts'

/** Which presentation to record. Presentations come first, other designs with pages after them. */
export function PickDeck({ layout, onClose }: { layout: LayoutId; onClose: () => void }) {
  const go = useNavigate(), [q, setQ] = useState(''), { designs } = useWork()
  const all = designs.filter((d) => d.kind === 'design' && !d.trashedAt && d.categoryId !== 'interactive').sort((a, b) => Number(b.categoryId === 'presentation') - Number(a.categoryId === 'presentation') || b.updatedAt - a.updatedAt)
  const shown = all.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60)
  return (
    <Modal title="Which presentation?" width={680} onClose={onClose}>
      {all.length > 6 && <label className="relative mb-4 block"><span className="sr-only">Search presentations</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      {shown.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{shown.map((d) => <li key={d.id}><button type="button" onClick={() => void go(`/record?design=${d.id}&layout=${layout}`)} className="w-full rounded-lg text-left"><Thumbnail design={d} className="h-24 p-2 ring-brand hover:ring-2" /><span className="mt-1.5 block truncate text-xs font-medium">{d.title}</span><span className="block text-xs text-soft">{d.pageCount} {d.pageCount === 1 ? 'page' : 'pages'}</span></button></li>)}</ul>
        : <EmptyState icon={Presentation} title={all.length ? 'Nothing with that name' : 'No presentations yet'} body={all.length ? 'Try another word.' : 'Make a presentation first, then come back to record it.'} />}
      <p className="mt-5 text-xs text-soft">To record an interactive project with its buttons working, open its preview in another tab, and choose that tab under New recording.</p>
    </Modal>
  )
}
