import { LibraryBig, Plus } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { Button, Modal, Spinner } from '@/components/ui'
import { UploadTray } from '@/features/uploads/UploadTray'
import { markUsed } from '@/stores/library'
import type { Asset } from '@/types'
import { useDetails } from './opened'
import { closeLibrary, openLibrary, useWorkspace } from './workspace'

const Browser = lazy(() => import('./Browser').then((m) => ({ default: m.Browser })))
const Details = lazy(() => import('./Details'))

/** The library in a window, over whatever is open. It offers only what that place can take. */
function LibraryWindow() {
  const { workspace, pick } = useWorkspace()
  const [list, setList] = useState<Asset[]>([])
  const accepts = pick ? pick.accepts : workspace?.accepts
  const use = (l: Asset[]) => {
    if (!l.length) return
    closeLibrary()
    markUsed(l.map((a) => a.id))
    if (pick) pick.onPick(l)
    else void workspace?.insert(l)
  }
  const label = pick ? 'Use' : workspace?.label ?? 'Add'
  return (
    <Modal bare width={1080} title={pick?.title ?? 'Media library'} onClose={closeLibrary} footer={<>
      <span className="mr-auto self-center text-[13px] text-soft">{list.length ? `${list.length} selected` : pick && pick.multiple === false ? 'Pick one file' : 'Pick files, then add them together'}</span>
      <Button onClick={closeLibrary}>Cancel</Button>
      <Button variant="primary" icon={Plus} disabled={!list.length} onClick={() => use(list)}>{label}</Button>
    </>}>
      <div className="h-[70dvh]"><Suspense fallback={<div className="p-6"><Spinner /></div>}><Browser picking accepts={accepts} multiple={pick?.multiple ?? true} onPicked={setList} onDone={use} /></Suspense></div>
    </Modal>
  )
}

/** Mounted once at the root, so the library, a file's details and upload progress work on every screen. */
export function LibraryHost() {
  const open = useWorkspace((s) => s.open), id = useDetails((s) => s.id)
  return <>{open && <LibraryWindow />}{id && <Suspense><Details /></Suspense>}<UploadTray /></>
}

export const LibraryButton = ({ className }: { className?: string }) => <Button icon={LibraryBig} className={className} onClick={openLibrary}>Open media library</Button>
