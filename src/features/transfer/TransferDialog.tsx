import { useWork } from '@/stores/work'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Modal, Segmented, Spinner } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { designPath } from '@/features/projects/actions'
import { studioOf } from '@/features/studios/studios'
import { useObjectUrl } from '@/hooks'
import { currentPage, useEditor } from '@/stores/editor'
import { blankPage } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { DesignMeta, ProjectKind } from '@/types'
import { errorMessage } from '@/utils'
import { sendTo, sendToNew, type Parcel } from './transfer'

const NEW: { kind: ProjectKind; categoryId: string; name: string }[] = [
  { kind: 'design', categoryId: 'presentation', name: 'Presentation' }, { kind: 'document', categoryId: 'writer', name: 'Document' }, { kind: 'animation', categoryId: 'animation', name: 'Animation' },
  { kind: 'video', categoryId: 'video-wide', name: 'Video' }, { kind: 'whiteboard', categoryId: 'whiteboard', name: 'Whiteboard' }, { kind: 'email', categoryId: 'email', name: 'Email' },
]

function Row({ d, onPick }: { d: DesignMeta; onPick: () => void }) {
  const url = useObjectUrl(d.thumbnail)
  return <li><button type="button" onClick={onPick} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-ground">
    <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full" />}</span>
    <span className="min-w-0"><span className="block truncate text-sm font-medium">{d.title}</span><span className="block text-xs text-soft">{studioOf(d).name}</span></span>
  </button></li>
}

export default function TransferDialog({ onClose }: { onClose: () => void }) {
  const { designId, title, width, height, kind } = useEditor.getState()
  const [picked] = useState(() => (useEditor.getState().selection ? editor().serializeActive() : []))
  const [scope, setScope] = useState<'selection' | 'page'>(picked.length ? 'selection' : 'page')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const go = useNavigate()
  const { designs } = useWork()
  const list = useMemo(() => designs.filter((d) => d.id !== designId && d.kind !== 'sheet' && !d.trashedAt && d.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40), [designs, q, designId])

  const send = async (run: (p: Parcel) => Promise<DesignMeta | undefined>) => {
    setBusy(true)
    try {
      editor().flush()
      const page = currentPage() ?? blankPage(), whole = scope === 'page' && kind !== 'whiteboard'
      const parcel: Parcel = { name: title, whole, width, height, page: scope === 'page' ? page : { ...blankPage(), objects: picked } }
      if (!parcel.page.objects.length && !whole) throw new Error('There is nothing here to send yet')
      const to = await run(parcel)
      if (!to) return
      toast(`Sent to "${to.title}"`, 'success', { label: 'Open', run: () => void go(designPath(to)) })
      onClose()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title="Send to another project" width={480} onClose={onClose}>
      {busy ? <div className="py-10"><Spinner label="Sending" /></div> : <>
        {picked.length > 0 && <div className="mb-5"><Segmented label="What to send" value={scope} onChange={setScope} options={[{ value: 'selection', label: 'Selected elements' }, { value: 'page', label: kind === 'whiteboard' ? 'Whole board' : 'Whole page' }]} /></div>}
        <h3 className="mb-2 text-[13px] font-medium">Start something new with it</h3>
        <div className="mb-6 flex flex-wrap gap-2">{NEW.map((n) => <button key={n.categoryId} type="button" onClick={() => void send((p) => sendToNew(n.kind, n.categoryId, p))} className="h-9 rounded-full border border-field px-3.5 text-[13px] hover:border-brand hover:bg-brand-tint">{n.name}</button>)}</div>
        <h3 className="mb-2 text-[13px] font-medium">Add it to a project</h3>
        <input className="field mb-2" aria-label="Search projects" placeholder="Search your projects" value={q} onChange={(e) => setQ(e.target.value)} />
        {list.length ? <ul className="thin-scroll -mx-2 max-h-72 overflow-y-auto">{list.map((d) => <Row key={d.id} d={d} onPick={() => void send(async (p) => { await sendTo(d, p); return d })} />)}</ul> : <p className="py-5 text-center text-[13px] text-soft">{q ? 'No projects match that search' : 'Your other projects are listed here.'}</p>}
        <p className="mt-3 text-xs text-soft">Elements stay editable in designs, animations and whiteboards. Documents, emails and videos get a picture.</p>
      </>}
    </Modal>
  )
}
