import { useWork } from '@/stores/work'
import { useWorkspace } from '@/stores/workspace'
import { FileUp, Star, Trash2, Users } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { openSharedFile } from '@/features/projects/actions'
import { DesignGrid } from '@/features/projects/DesignCard'
import { useTitle } from '@/hooks'
import { destroyDesign } from '@/stores/library'
import { askConfirm } from '@/stores/ui'
import type { DesignMeta } from '@/types'

const VIEWS = {
  starred: { title: 'Starred', sub: 'Designs you marked with a star.', icon: Star, empty: ['Nothing starred yet', 'Select the star on a design to keep it close.'], pick: (d: DesignMeta) => !d.trashedAt && d.starred },
  shared: { title: 'Shared with you', sub: 'Projects people shared with you, and designs they sent as .canvio files.', icon: Users, empty: ['Nothing shared with you yet', 'Projects that people share with your account show up here. You can also open a .canvio file someone sent you.'], pick: (d: DesignMeta) => !d.trashedAt && d.origin === 'shared' },
  deleted: { title: 'Recently deleted', sub: 'Designs stay here until you delete them for good.', icon: Trash2, empty: ['Nothing deleted', 'Designs you delete wait here in case you change your mind.'], pick: (d: DesignMeta) => !!d.trashedAt },
}

export default function Collections({ view }: { view: keyof typeof VIEWS }) {
  const v = VIEWS[view]
  const go = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const designs = useWork().designs.filter(v.pick), signed = useWorkspace((s) => !!s.me)
  useTitle(v.title)
  const empty = async () => {
    if (await askConfirm({ title: `Delete ${designs.length} ${designs.length === 1 ? 'design' : 'designs'} forever?`, body: `They are removed from this browser${signed ? ', and online projects for everyone who uses them' : ''}. This cannot be undone.`, confirmLabel: 'Delete forever', danger: true })) for (const d of designs) await destroyDesign(d.id)
  }
  const open = <Button variant="primary" icon={FileUp} onClick={() => file.current?.click()}>Open .canvio file</Button>
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">{v.title}</h1><p className="mt-1 text-[13px] text-soft">{v.sub}</p></div>
        {view === 'deleted' && designs.length > 0 && <Button onClick={() => void empty()}>Delete all forever</Button>}
        {view === 'shared' && designs.length > 0 && open}
      </div>
      <input ref={file} type="file" accept=".canvio" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void openSharedFile(go, f); e.target.value = '' }} />
      {designs.length ? <DesignGrid designs={designs} /> : <EmptyState icon={v.icon} title={v.empty[0]} body={v.empty[1]} action={view === 'shared' && open} />}
    </>
  )
}
