import { report } from '@/services/problems'
import { Download, FileCode2, FileText, FileType2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { KeepToggle, keepExport } from '@/features/assets/keep'
import { Credits } from '@/features/discover/Credits'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { cx, downloadBlob, errorMessage, formatBytes, safeFileName } from '@/utils'
import { currentDocument, saveNow, useDoc } from './store'

type Format = 'pdf' | 'docx' | 'html'
const FORMATS = [
  { id: 'pdf' as const, name: 'PDF', icon: FileText, line: 'For sending and printing. The pages look exactly like they do here, and the text can be selected and searched.' },
  { id: 'docx' as const, name: 'Word document', icon: FileType2, line: 'Keep editing in Word, Google Docs or LibreOffice. Pages can end in slightly other places there, and other fonts show up when these are not installed.' },
  { id: 'html' as const, name: 'Web page', icon: FileCode2, line: 'One file with the pictures and fonts inside. Opens in any browser.' },
]

export function DownloadDialog({ onClose }: { onClose: () => void }) {
  const { id, title, pages } = useDoc()
  const last = useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings?.format
  const [format, setFormat] = useState<Format>(FORMATS.some((f) => f.id === last) ? (last as Format) : 'pdf')
  const [keep, setKeep] = useState(useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings?.keep === true)
  const [progress, setProgress] = useState<{ f: number; label: string } | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const run = async () => {
    const ctrl = (abort.current = new AbortController())
    setProgress({ f: 0, label: 'Preparing' })
    try {
      await saveNow()
      const options = { signal: ctrl.signal, onProgress: (f: number, label: string) => setProgress({ f, label }) }
      const doc = currentDocument()
      const blob = format === 'pdf' ? await (await import('./exportPdf')).documentPdf(doc, title, options)
        : format === 'docx' ? await (await import('./exportDocx')).documentDocx(doc, title, options)
          : await (await import('./exportHtml')).documentHtml(doc, title, options)
      ctrl.signal.throwIfAborted()
      downloadBlob(blob, `${safeFileName(title)}.${format}`)
      if (keep) await keepExport(blob, `${safeFileName(title)}.${format}`, id)
      await patchDesign(id, { exportSettings: { format, keep } })
      void logActivity({ id, title }, 'Downloaded')
      toast(`${FORMATS.find((f) => f.id === format)!.name} downloaded, ${formatBytes(blob.size)}`, 'success')
      onClose()
    } catch (e) {
      report('export', e)
      if (!ctrl.signal.aborted) toast(`The file could not be made: ${errorMessage(e)}`, 'error')
      setProgress(null)
    }
  }
  return (
    <Modal title="Download document" width={460} onClose={onClose} footer={progress
      ? <div className="flex w-full items-center gap-4"><div className="flex-1"><div role="progressbar" aria-valuenow={Math.round(progress.f * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand transition-[width]" style={{ width: `${progress.f * 100}%` }} /></div><p className="mt-1 text-xs text-soft">{progress.label}</p></div><Button onClick={() => abort.current?.abort()}>Cancel</Button></div>
      : <Button variant="primary" icon={Download} onClick={() => void run()}>Download {format.toUpperCase()}</Button>}>
      <fieldset disabled={!!progress} role="radiogroup" aria-label="File type" className="min-w-0 space-y-2">
        {FORMATS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={cx('flex w-full gap-3 rounded-xl border p-3.5 text-left', format === f.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}>
            <f.icon size={20} className="mt-0.5 shrink-0 text-brand" /><span><span className="block text-sm font-medium">{f.name}</span><span className="mt-0.5 block text-[13px] text-soft">{f.line}</span></span>
          </button>
        ))}
        {format !== 'html' && <div className="pt-2"><KeepToggle on={keep} onChange={setKeep} /></div>}
        <Credits work={currentDocument()} />
        <p className="pt-1 text-[13px] text-soft">{pages} {pages === 1 ? 'page' : 'pages'}</p>
      </fieldset>
    </Modal>
  )
}
