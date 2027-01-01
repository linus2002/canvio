import { ChevronDown, CircleAlert, CircleCheck, Copy, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '@/components/ui'
import { cancelUpload, cancelUploads, dismissUploads, isActive, keepBoth, retryUpload, useUploads, type UploadItem } from '@/stores/uploads'
import { cx, formatBytes } from '@/utils'

const STAGE = (p: number) => (p < 0.5 ? 'Checking' : p < 0.85 ? 'Preparing' : 'Saving')

function Row({ i }: { i: UploadItem }) {
  const active = isActive(i), bad = i.status === 'failed'
  return (
    <li className="flex items-start gap-3 px-4 py-2.5">
      {active ? <span className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-2 border-line border-t-brand" /> : bad ? <CircleAlert size={17} className="mt-0.5 shrink-0 text-danger" /> : i.status === 'cancelled' ? <X size={17} className="mt-0.5 shrink-0 text-soft" /> : i.status === 'duplicate' ? <Copy size={16} className="mt-0.5 shrink-0 text-brand" /> : <CircleCheck size={17} className="mt-0.5 shrink-0 text-brand" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px]" title={i.name}>{i.name}</span>
        <span className={cx('block text-xs', bad ? 'text-danger' : 'text-soft')}>{i.note ?? (i.status === 'waiting' ? `Waiting, ${formatBytes(i.size)}` : active ? `${STAGE(i.progress)}, ${formatBytes(i.size)}` : formatBytes(i.size))}</span>
        {i.status === 'working' && <span role="progressbar" aria-label={`Uploading ${i.name}`} aria-valuenow={Math.round(i.progress * 100)} className="mt-1.5 block h-1 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.max(4, i.progress * 100)}%` }} /></span>}
        {i.status === 'duplicate' && <button type="button" className="mt-0.5 rounded text-xs text-brand-deep underline" onClick={() => void keepBoth(i.id)}>Add a second copy</button>}
      </span>
      {active && <IconButton icon={X} size={15} tip="none" label={`Cancel ${i.name}`} className="-my-1 size-7" onClick={() => cancelUpload(i.id)} />}
      {(i.status === 'cancelled' || (bad && i.type)) && <IconButton icon={RotateCcw} size={15} tip="none" label={`Try ${i.name} again`} className="-my-1 size-7" onClick={() => void retryUpload(i.id)} />}
    </li>
  )
}

/** Progress of uploads, wherever they were started. It leaves by itself when everything went well. */
export function UploadTray() {
  const items = useUploads((s) => s.items)
  const [small, setSmall] = useState(false)
  const [ready, setReady] = useState(false)
  const working = items.filter(isActive).length, trouble = items.some((i) => i.status === 'failed' || i.status === 'duplicate')
  const any = items.length > 0
  useEffect(() => {
    if (!any) return setReady(false)
    // Small files are in before anyone could read a progress bar.
    const t = setTimeout(() => setReady(true), 450)
    return () => clearTimeout(t)
  }, [any])
  useEffect(() => {
    if (!any || working || trouble) return
    const t = setTimeout(dismissUploads, 3000)
    return () => clearTimeout(t)
  }, [any, working, trouble, items])
  useEffect(() => {
    if (!working) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [working])
  if (!any || (!ready && !trouble)) return null
  const done = items.length - working
  const title = working ? `Uploading ${done + 1} of ${items.length}` : `${items.filter((i) => i.status === 'done' || i.status === 'duplicate').length} of ${items.length} in your library`
  // An open window sits above everything else on the page, so the tray joins it.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  return createPortal(
    <section aria-label="Uploads" className="fixed bottom-4 right-4 z-[70] w-80 max-w-[calc(100vw-32px)] overflow-hidden rounded-xl border border-line bg-white text-ink shadow-pop max-md:bottom-20">
      <header className="flex items-center gap-1 border-b border-line py-1.5 pl-4 pr-1.5">
        <h2 role="status" className="flex-1 text-[13px] font-medium">{title}</h2>
        {working > 1 && <button type="button" className="rounded-md px-2 py-1 text-xs text-brand-deep hover:bg-ground" onClick={cancelUploads}>Cancel all</button>}
        <IconButton icon={ChevronDown} size={16} tip="none" label={small ? 'Show uploads' : 'Hide the list'} className={cx('size-8 transition-transform', small && 'rotate-180')} onClick={() => setSmall(!small)} />
        {!working && <IconButton icon={X} size={16} tip="none" label="Close uploads" className="size-8" onClick={dismissUploads} />}
      </header>
      {!small && <ul className="thin-scroll max-h-64 overflow-y-auto py-1">{items.map((i) => <Row key={i.id} i={i} />)}</ul>}
    </section>,
    host,
  )
}
