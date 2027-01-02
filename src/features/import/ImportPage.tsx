import { FileUp, FolderUp, Import } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button, Segmented } from '@/components/ui'
import { useTitle } from '@/hooks'
import { toast } from '@/stores/ui'
import { useRight } from '@/stores/work'
import { cx } from '@/utils'
import { ACCEPT } from './formats'
import { ItemCard } from './ItemCard'
import { Past } from './Past'
import { Supported } from './Supported'
import { MOST, addFiles, clearDone, droppedFiles, importAll, useImports } from './store'

const TABS = [{ value: 'files', label: 'Import' }, { value: 'history', label: 'History' }, { value: 'formats', label: 'Supported files' }] as const
type Tab = (typeof TABS)[number]['value']

export default function ImportPage() {
  useTitle('Import')
  const [params, setParams] = useSearchParams(), tab = TABS.find((t) => t.value === params.get('view'))?.value ?? 'files', items = useImports((s) => s.items), may = useRight('create')
  const files = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null), [over, setOver] = useState(false)
  const show = (v: Tab) => setParams(v === 'files' ? {} : { view: v }, { replace: true }), ready = items.filter((i) => i.state === 'ready').length, over_ = items.filter((i) => i.state === 'done' || i.state === 'refused').length
  const add = (list: { file: File; path?: string }[]) => {
    if (!list.length) return
    show('files')
    const left = addFiles(list)
    if (left) toast(`Only the first ${MOST} files were added. Import the other ${left} after these.`)
  }
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => { const l = [...(e.target.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath.split('/').slice(0, -1).join('/') || undefined })); e.target.value = ''; add(l) }

  return (
    <div
      onDragOver={(e) => { if (may && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { setOver(false); if (!may || !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); void droppedFiles(e.dataTransfer).then(add) }}
    >
      <header className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-deep"><Import size={21} /></span>
        <div><h1 className="text-xl font-semibold">Import</h1><p className="mt-0.5 text-[13px] text-soft">Bring in work from other programs and carry on with it here.</p></div>
      </header>
      <div className="mt-5 max-w-sm"><Segmented label="Part of the import page" value={tab} onChange={show} options={[...TABS]} /></div>

      <div className="mt-5">
        {tab === 'history' ? <Past onAgain={() => { show('files'); files.current?.click() }} /> : tab === 'formats' ? <Supported /> : <>
          {may ? <section aria-label="Choose files" className={cx('rounded-2xl border border-dashed p-5 transition-colors sm:p-6', over ? 'border-brand bg-brand-tint' : 'border-field')}>
            <h2 className="text-base font-semibold">{over ? 'Let go to add them' : 'Drop files or folders here'}</h2>
            <p className="mb-4 mt-1 text-[13px] text-soft">PowerPoint, Word, PDF, pictures, video, sound, fonts and more. You see what is in a file before anything is made of it.</p>
            <div className="flex flex-wrap gap-2"><Button variant="primary" icon={FileUp} onClick={() => files.current?.click()}>Choose files</Button><Button icon={FolderUp} onClick={() => folder.current?.click()}>Choose a folder</Button></div>
          </section> : <p className="rounded-xl bg-ground p-4 text-[13px] text-soft">Your role in this team does not allow adding files.</p>}
          {items.length > 0 && <section aria-label="Files to import" className="mt-6">
            <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-sm font-semibold" aria-live="polite">{items.length === 1 ? '1 file' : `${items.length} files`}</h2>
              {over_ > 0 && <Button size="sm" onClick={clearDone}>{items.some((i) => i.state === 'done') ? 'Clear finished' : 'Clear failed'}</Button>}
              {ready > 1 && <Button size="sm" variant="primary" onClick={importAll}>Import all {ready}</Button>}</div>
            <ul className="grid gap-3 xl:grid-cols-2">{items.map((i) => <ItemCard key={i.id} i={i} />)}</ul>
          </section>}
        </>}
      </div>
      <input ref={files} type="file" hidden multiple accept={ACCEPT} data-testid="import-files" onChange={picked} />
      <input ref={folder} type="file" hidden multiple {...{ webkitdirectory: '' }} data-testid="import-folder" onChange={picked} />
    </div>
  )
}
