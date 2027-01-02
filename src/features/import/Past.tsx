import { History, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState, IconButton, Segmented } from '@/components/ui'
import { showDetails } from '@/features/assets/opened'
import { designPath } from '@/features/projects/actions'
import { useLibrary } from '@/stores/library'
import { askConfirm } from '@/stores/ui'
import { loadUploadHistory, removeHistory, useUploads } from '@/stores/uploads'
import { cx, formatBytes, timeAgo } from '@/utils'
import { format } from './formats'
import { choiceName } from './store'

const PAGE = 25
const RESULT = { done: 'Done', duplicate: 'Done', failed: 'Not imported', cancelled: 'Stopped' } as const

/** Every import so far, and what became of it. */
export function Past({ onAgain }: { onAgain: () => void }) {
  const all = useUploads((s) => s.history), designs = useLibrary((s) => s.designs), assets = useLibrary((s) => s.assets), go = useNavigate()
  const [show, setShow] = useState<'all' | 'failed'>('all'), [q, setQ] = useState(''), [n, setN] = useState(PAGE)
  useEffect(() => { void loadUploadHistory() }, [])
  const mine = useMemo(() => all?.filter((r) => r.import) ?? [], [all]), list = mine.filter((r) => (show === 'all' || r.status === 'failed') && r.name.toLowerCase().includes(q.trim().toLowerCase()))
  if (!all) return null
  if (!mine.length) return <EmptyState icon={History} title="No imports yet" body="Each file you import or convert is listed here, with what became of it." />
  const clear = async () => { if (await askConfirm({ title: 'Clear the import history?', body: 'Only the list is cleared. Your projects and files stay.', confirmLabel: 'Clear history' })) await removeHistory(mine.map((r) => r.id)) }
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="Which imports" value={show} onChange={(v) => { setShow(v); setN(PAGE) }} options={[{ value: 'all', label: 'All' }, { value: 'failed', label: 'Not imported' }]} />
        <label className="relative w-full sm:w-56"><span className="sr-only">Search the history</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search the history" value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE) }} /></label>
        <Button size="sm" className="ml-auto" onClick={() => void clear()}>Clear history</Button>
      </div>
      {!list.length && <p className="py-10 text-center text-[13px] text-soft">Nothing here. Try another word, or All.</p>}
      <ul className="divide-y divide-line rounded-xl border border-line bg-card empty:hidden">{list.slice(0, n).map((r) => {
        const d = designs.find((x) => x.id === r.import!.designId && !x.trashedAt), a = assets.find((x) => x.id === r.assetId && !x.trashedAt), bad = r.status === 'failed'
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[13px]">
            <div className="min-w-0 flex-1 basis-56"><p className="truncate font-medium">{r.name}</p>
              <p className="truncate text-xs text-soft">{[format(r.import!.format)?.name, formatBytes(r.size), timeAgo(r.at)].filter(Boolean).join(' \u00b7 ')}</p>
              {bad && <p className="mt-0.5 text-xs text-danger">{r.note}</p>}</div>
            <p className={cx('w-44 truncate text-xs', bad ? 'text-danger' : 'text-soft')}>{r.status === 'done' || r.status === 'duplicate' ? (r.import!.converted ? `Turned into ${r.import!.as}` : d?.title ?? choiceName(r.import!.as)) : RESULT[r.status]}</p>
            <div className="flex items-center gap-1">
              {d ? <Button size="sm" onClick={() => void go(designPath(d))}>Open</Button> : a ? <Button size="sm" onClick={() => showDetails(a.id)}>Show the file</Button> : bad || r.status === 'cancelled' ? <Button size="sm" onClick={onAgain}>Choose it again</Button> : <span className="px-2 text-xs text-soft">Deleted since</span>}
              <IconButton icon={Trash2} size={14} label={`Take ${r.name} out of the history`} className="size-8" onClick={() => void removeHistory([r.id])} />
            </div>
          </li>
        )
      })}</ul>
      {list.length > n && <div className="mt-4 text-center"><Button size="sm" onClick={() => setN(n + PAGE)}>Show {Math.min(PAGE, list.length - n)} more</Button></div>}
    </>
  )
}
