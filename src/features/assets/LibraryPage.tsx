import { Strip } from '@/components/Strip'
import { useTeam, useWorkspace } from '@/stores/workspace'
import { History } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { useTitle } from '@/hooks'
import { useLibrary } from '@/stores/library'
import { clearUploadHistory, loadUploadHistory, useUploads } from '@/stores/uploads'
import { cx, formatBytes, timeAgo } from '@/utils'
import { Browser } from './Browser'
import { Cloud } from './Cloud'
import { Storage } from './Storage'
import { showDetails } from './opened'

const RESULT = { done: 'Added', duplicate: 'Already in your library', failed: 'Not added', cancelled: 'Cancelled' } as const

function Past() {
  const all = useUploads((s) => s.history), history = useMemo(() => all?.filter((r) => !r.import), [all]), assets = useLibrary((s) => s.assets)
  useEffect(() => { void loadUploadHistory() }, [])
  if (!history) return null
  if (!history.length) return <EmptyState icon={History} title="No uploads yet" body="Each file you upload is listed here with what happened to it." />
  return (
    <>
      <div className="mb-3 flex items-center justify-between"><p className="text-[13px] text-soft">The last {history.length === 1 ? 'upload' : `${history.length} uploads`} in this browser</p><Button size="sm" onClick={() => void clearUploadHistory()}>Clear history</Button></div>
      <Strip className="flex"><table className="w-full min-w-[520px] text-left text-[13px]">
        <thead><tr className="border-b border-line text-xs text-soft"><th className="py-2 font-medium">File</th><th className="font-medium">Size</th><th className="font-medium">Result</th><th className="font-medium">When</th></tr></thead>
        <tbody>{history.map((h) => <tr key={h.id} className="border-b border-line"><td className="max-w-80 truncate py-2.5 pr-4 font-medium">{assets.some((a) => a.id === h.assetId) ? <button type="button" className="max-w-full truncate rounded text-brand-deep underline-offset-2 hover:underline" onClick={() => showDetails(h.assetId!)}>{h.name}</button> : h.name}</td><td className="pr-4 tabular-nums">{formatBytes(h.size)}</td><td className={cx('pr-4', h.status === 'failed' && 'text-danger')}>{RESULT[h.status]}{h.note && h.status === 'failed' ? `. ${h.note}` : ''}</td><td className="whitespace-nowrap">{timeAgo(h.at)}</td></tr>)}</tbody>
      </table></Strip>
    </>
  )
}

const Discover = lazy(() => import('@/features/discover/Discover'))
const ItemForm = lazy(() => import('@/features/library-admin/ItemForm').then((m) => ({ default: m.ItemForm })))
/** The same library as in the editors, with room to look around. What somebody picks here is kept in their files. */
function Explore() {
  const me = useWorkspace((s) => s.me), [form, setForm] = useState(false)
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><p className="text-[13px] text-soft">Pick a piece to keep it in your files.</p>{me && (me.admin ? <Link to="/library/manage" className="rounded text-[13px] text-brand-deep hover:underline">Manage the shared collection</Link> : <Button size="sm" onClick={() => setForm(true)}>Suggest an element</Button>)}</div>
      <Suspense fallback={<Spinner />}><Discover />{form && <ItemForm admin={false} onClose={() => setForm(false)} onSave={() => undefined} />}</Suspense>
    </>
  )
}

const TABS = [['files', 'Files'], ['explore', 'Explore'], ['storage', 'Storage'], ['cloud', 'Cloud'], ['history', 'Upload history']] as const
export default function LibraryPage() {
  const team = useTeam()
  useTitle(team ? 'Team files' : 'Media library')
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t[0] === params.get('view'))?.[0] ?? 'files'
  return (
    <>
      <h1 className="text-xl font-semibold">{team ? 'Team files' : 'Media library'}</h1>
      <p className="mt-1 text-soft">{team ? `Shared with everyone in ${team.name}. Your personal files stay private.` : 'One place for your files, ready in every studio.'}</p>
      <Strip role="tablist" aria-label="Media library" className="mb-6 mt-5 flex gap-1 border-b border-line">{TABS.map(([id, name]) => <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setParams(id === 'files' ? {} : { view: id }, { replace: true })} className={cx('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm', tab === id ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}>{name}</button>)}</Strip>
      {tab === 'files' ? <Browser /> : tab === 'explore' ? <Explore /> : tab === 'storage' ? <Storage /> : tab === 'cloud' ? <Cloud /> : <Past />}
    </>
  )
}
