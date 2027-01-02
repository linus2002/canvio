import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Modal, Spinner } from '@/components/ui'
import { designPath } from '@/features/projects/actions'
import { studioOf } from '@/features/studios/studios'
import { useObjectUrl } from '@/hooks'
import { atLeast } from '@/services/workspace/api'
import { useWork } from '@/stores/work'
import { toast } from '@/stores/ui'
import type { DesignMeta } from '@/types'
import { errorMessage } from '@/utils'
import { PLACES, sendSheet, type Goods, type Place } from './send'
import { useSession } from './session'

function Row({ d, onPick }: { d: DesignMeta; onPick: () => void }) {
  const url = useObjectUrl(d.thumbnail)
  return <li><button type="button" onClick={onPick} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-ground">
    <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full" />}</span>
    <span className="min-w-0"><span className="block truncate text-sm font-medium">{d.title}</span><span className="block text-xs text-soft">{studioOf(d).name}</span></span>
  </button></li>
}

/** Puts a chart or a block of cells in another project. */
export default function SendDialog({ id, goods, before, onClose }: { id: string; goods: Goods; before: () => Promise<void>; onClose: () => void }) {
  const s = useSession(), go = useNavigate(), { designs } = useWork(), [q, setQ] = useState(''), [busy, setBusy] = useState(false), chart = 'chart' in goods
  const list = useMemo(() => designs.filter((d) => d.id !== id && d.kind !== 'sheet' && !d.trashedAt && (!d.online || atLeast(d.online.level, 'edit')) && d.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40), [designs, q, id])
  const send = async (to: DesignMeta | Place) => {
    setBusy(true)
    try { await before(); const d = await sendSheet(s, id, goods, to); toast(`Sent to "${d.title}"`, 'success', { label: 'Open', run: () => void go(designPath(d)) }); onClose() } catch (e) { toast(errorMessage(e), 'error'); setBusy(false) }
  }
  return (
    <Modal title={chart ? 'Use this chart in a project' : 'Use these cells in a project'} width={480} onClose={onClose}>
      {busy ? <div className="py-10"><Spinner label="Sending" /></div> : <>
        <h3 className="mb-2 text-[13px] font-medium">Start something new with it</h3>
        <div className="mb-6 flex flex-wrap gap-2">{PLACES.map((p) => <button key={p.categoryId} type="button" onClick={() => void send(p)} className="h-9 rounded-full border border-field px-3.5 text-[13px] hover:border-brand hover:bg-brand-tint">{p.name}</button>)}</div>
        <h3 className="mb-2 text-[13px] font-medium">Add it to a project</h3>
        <input className="field mb-2" aria-label="Search projects" placeholder="Search your projects" value={q} onChange={(e) => setQ(e.target.value)} />
        {list.length ? <ul className="thin-scroll -mx-2 max-h-72 overflow-y-auto">{list.map((d) => <Row key={d.id} d={d} onPick={() => void send(d)} />)}</ul> : <p className="py-5 text-center text-[13px] text-soft">{q ? 'No projects match that search' : 'You have no other projects yet'}</p>}
        <p className="mt-3 text-xs text-soft">{chart ? 'The chart follows this spreadsheet: it shows the latest numbers whenever the project is opened. Videos get a picture of it.' : 'Documents get a table you can edit. Other projects get a picture. Neither changes when the cells do; send a chart for that.'}</p>
      </>}
    </Modal>
  )
}
