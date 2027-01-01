import { useWork } from '@/stores/work'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useNavigate } from 'react-router'
import { Button, Modal, Spinner } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { fitPages, onOneSize } from '@/features/templates/fit'
import { designPath } from '@/features/projects/actions'
import { Thumbnail } from '@/features/projects/DesignCard'
import { sizeOf } from '@/editor/pages/layout'
import { usePageThumb } from '@/hooks'
import { useEditor } from '@/stores/editor'
import { readProject } from '@/stores/library'
import type { DesignMeta, PageDoc } from '@/types'
import { uid } from '@/utils'
import { PanelSearch } from './parts'

const PageChoice = ({ page, d, onPick }: { page: PageDoc; d: DesignMeta; onPick: () => void }) => {
  const s = sizeOf(page, d), url = usePageThumb(page, s.width, s.height, 0)
  return <button type="button" onClick={onPick} className="overflow-hidden rounded-lg bg-ground p-2 hover:bg-stage"><span className="grid h-28 place-items-center">{url && <img src={url} alt="" className="max-h-28 max-w-full shadow-sm" />}</span><span className="mt-1.5 block truncate text-xs">{page.name}</span></button>
}

export default function ProjectsPanel() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ design: DesignMeta; pages: PageDoc[] | null } | null>(null)
  const go = useNavigate()
  const { designId, width, height } = useEditor(useShallow((s) => ({ designId: s.designId, width: s.base.width, height: s.base.height })))
  const list = useWork().designs.filter((d) => !d.trashedAt && (d.kind === 'design' || d.kind === 'animation' || d.kind === 'whiteboard') && d.id !== designId && d.title.toLowerCase().includes(q.toLowerCase()))
  const show = (design: DesignMeta) => { setOpen({ design, pages: null }); void readProject(design.id).then((c) => setOpen({ design, pages: c?.pages ?? [] })) }
  const add = async (pages: PageDoc[]) => {
    const d = open!.design
    const fitted = await fitPages(await onOneSize(pages, d), d, { width, height })
    editor().addPages(fitted.map((p) => ({ ...p, id: uid() })))
    setOpen(null)
  }
  return (
    <>
      <PanelSearch value={q} onChange={setQ} placeholder="Search your designs" />
      <div className="grid grid-cols-2 gap-3">{list.map((d) => <button key={d.id} type="button" onClick={() => show(d)} className="min-w-0 rounded-lg text-left"><Thumbnail design={d} className="h-28 p-2 hover:bg-stage" /><span className="mt-1 block truncate text-xs font-medium">{d.title}</span></button>)}</div>
      {!list.length && <p className="py-8 text-center text-[13px] text-soft">{q ? 'No designs match' : 'Your other designs appear here, so you can reuse their pages.'}</p>}
      {open && (
        <Modal title={open.design.title} width={620} onClose={() => setOpen(null)} footer={<><Button onClick={() => { editor().flush(); void go(designPath(open.design)) }}>Open this design</Button><Button variant="primary" disabled={!open.pages?.length} onClick={() => void add(open.pages!)}>Add all pages</Button></>}>
          <p className="mb-3 text-sm text-soft">Pick a page to add it after the current one.</p>
          {open.pages ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{open.pages.map((p) => <PageChoice key={p.id} page={p} d={open.design} onPick={() => void add([p])} />)}</div> : <Spinner />}
        </Modal>
      )}
    </>
  )
}
