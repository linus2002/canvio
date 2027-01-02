import { ArrowLeft, Link2, PencilLine, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { copyText, useAct, useOnline } from '@/features/online/parts'
import { useTitle } from '@/hooks'
import { api } from '@/services/workspace/api'
import { askConfirm } from '@/stores/ui'
import { CollectionForm } from './collections'
import { ItemGrid, MakerName, many } from './parts'
import type { Collection } from './types'

export default function CollectionPage() {
  const { id = '' } = useParams(), go = useNavigate(), { data: c, error, reload } = useOnline<Collection>(`/market/collections/${id}`), [edit, setEdit] = useState(false), [, act] = useAct()
  useTitle(c?.title ?? 'Collection')
  if (!c) return error ? <EmptyState title="This collection cannot be opened" body={error.status === 404 ? 'It was deleted, or it is not shown at the moment.' : error.message} action={<Link to="/market" className="font-medium text-brand-deep hover:underline">Back to the marketplace</Link>} /> : <Spinner />
  const remove = async () => { if (await askConfirm({ title: `Delete "${c.title}"?`, body: 'The resources in it stay where they are.', confirmLabel: 'Delete', danger: true })) void act(async () => { await api('DELETE', `/market/collections/${c.id}`); void go('/market') }, 'Collection deleted') }
  return (
    <>
      <Link to="/market" className="mb-4 inline-flex items-center gap-1.5 rounded text-[13px] text-soft hover:text-ink"><ArrowLeft size={14} />Marketplace</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h1 className="break-words text-xl font-semibold">{c.title}</h1>{c.about && <p className="mt-1 max-w-2xl whitespace-pre-wrap break-words text-sm text-soft">{c.about}</p>}<p className="mt-2 flex items-center gap-2 text-[13px] text-soft">{c.kind === 'creator' ? <MakerName maker={c.by} /> : 'By the editors of the marketplace'}<span>{many(c.total, 'resource')}</span>{!c.live && <span className="rounded-full bg-warn-tint px-2 py-0.5 text-xs text-warn">Only you can see it</span>}</p></div>
        <div className="flex gap-2"><Button size="sm" icon={Link2} onClick={() => void copyText(location.href, 'Link copied')}>Copy link</Button>{c.own && <><Button size="sm" icon={PencilLine} onClick={() => setEdit(true)}>Edit</Button><Button size="sm" icon={Trash2} onClick={() => void remove()}>Delete</Button></>}</div></div>
      {c.items.length ? <ItemGrid items={c.items} /> : <EmptyState title="Nothing in it yet" body="Open a resource and choose Collect to add it." />}
      {edit && <CollectionForm start={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload() }} />}
    </>
  )
}
