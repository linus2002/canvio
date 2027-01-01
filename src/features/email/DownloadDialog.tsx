import { Copy, Download, FileCode2, Images, MailOpen, Package, Send, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Modal, type IconType } from '@/components/ui'
import { Credits } from '@/features/discover/Credits'
import { report } from '@/services/problems'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { cx, downloadBlob, errorMessage, formatBytes, safeFileName } from '@/utils'
import type { Issue } from './checks'
import { MOST_FILES, forEveryone, htmlFile, htmlSource, packageZip, pictureBase, picturesZip, testMessage, type Job, type Tags, type Where } from './export'
import { SERVICES, samplePerson, type Service } from './merge'
import { readPeople } from './people'
import { saveNow, setDoc, useMail } from './store'

type Format = 'zip' | 'html' | 'copy' | 'images' | 'eml' | 'people'
const FORMATS: { id: Format; name: string; icon: IconType; line: string }[] = [
  { id: 'zip', name: 'Complete package (ZIP)', icon: Package, line: 'The HTML, its pictures, a plain text version and notes. Most sending services can import it.' },
  { id: 'html', name: 'HTML file', icon: FileCode2, line: 'Only the page.' },
  { id: 'copy', name: 'Copy the HTML', icon: Copy, line: 'To paste in the code editor of your sending service.' },
  { id: 'images', name: 'Pictures only', icon: Images, line: 'Made the right size for email, to put on your website.' },
  { id: 'eml', name: 'Test message (.eml)', icon: MailOpen, line: 'Opens in Outlook, Apple Mail or Thunderbird with sample values filled in. Nothing is sent.' },
  { id: 'people', name: 'One email per person (ZIP)', icon: Users, line: 'A finished HTML file for everyone in the linked spreadsheet.' },
]

export function DownloadDialog({ issues, onClose, onSend }: { issues: Issue[]; onClose: () => void; onSend: () => void }) {
  const { id, title, doc } = useMail(), last = useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings?.format
  const [format, setFormat] = useState<Format>(FORMATS.some((f) => f.id === last && (f.id !== 'people' || doc.people)) ? (last as Format) : 'zip'), [tags, setTags] = useState<Tags>('written'), [where, setWhere] = useState<Where>(doc.pictures ? 'web' : 'folder')
  const [progress, setProgress] = useState<{ f: number; label: string } | null>(null), abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const errors = issues.filter((i) => i.level === 'error').length, code = format === 'zip' || format === 'html' || format === 'copy', places = format !== 'eml' && format !== 'images'
  const needs = where === 'web' && places && !pictureBase(doc.pictures)
  const run = async () => {
    const stop = (abort.current = new AbortController())
    setProgress({ f: 0, label: 'Preparing' })
    try {
      await saveNow()
      const j: Job = { doc: useMail.getState().doc, title, tags, where, signal: stop.signal, onProgress: (f, label) => setProgress({ f, label }) }
      if (format === 'copy') { await navigator.clipboard.writeText(await htmlSource(j)); toast(where === 'folder' ? 'HTML copied. It looks for its pictures in a folder named images.' : 'HTML copied', 'success') } else {
        let blob: Blob, name = safeFileName(title)
        if (format === 'people') {
          const list = await readPeople(j.doc)
          if (!list?.people.length) throw new Error('The linked spreadsheet has no people in it')
          blob = await forEveryone(j, list.people); name += ' per person'
          if (list.people.length > MOST_FILES) toast(`Made files for the first ${MOST_FILES} of ${list.people.length} people`)
        } else blob = format === 'zip' ? await packageZip(j) : format === 'html' ? await htmlFile(j) : format === 'images' ? await picturesZip(j) : await testMessage(j, samplePerson(j.doc))
        stop.signal.throwIfAborted()
        downloadBlob(blob, `${name}${format === 'images' ? ' pictures' : ''}.${format === 'html' ? 'html' : format === 'eml' ? 'eml' : 'zip'}`)
        toast(`Downloaded, ${formatBytes(blob.size)}`, 'success')
      }
      await patchDesign(id, { exportSettings: { format } })
      void logActivity({ id, title }, 'Downloaded')
      onClose()
    } catch (e) {
      if (!stop.signal.aborted) { report('export', e); toast(`The file could not be made: ${errorMessage(e)}`, 'error') }
      setProgress(null)
    }
  }
  return (
    <Modal title="Download email" width={520} onClose={onClose} footer={progress
      ? <div className="flex w-full items-center gap-4"><div className="flex-1"><div role="progressbar" aria-label={progress.label} aria-valuenow={Math.round(progress.f * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand transition-[width]" style={{ width: `${progress.f * 100}%` }} /></div><p className="mt-1 text-xs text-soft">{progress.label}</p></div><Button onClick={() => { abort.current?.abort(); setProgress(null) }}>Cancel</Button></div>
      : <><Button icon={Send} onClick={onSend}>Send to a service</Button><Button variant="primary" icon={format === 'copy' ? Copy : Download} disabled={needs} onClick={() => void run()}>{format === 'copy' ? 'Copy HTML' : 'Download'}</Button></>}>
      <fieldset disabled={!!progress} className="min-w-0 space-y-4">
        <div role="radiogroup" aria-label="What to download" className="space-y-1.5">{FORMATS.filter((f) => f.id !== 'people' || doc.people).map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={cx('flex w-full gap-3 rounded-xl border px-3 py-2.5 text-left', format === f.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}>
            <f.icon size={18} className="mt-0.5 shrink-0 text-brand" /><span><span className="block text-[13px] font-medium">{f.name}</span><span className="block text-xs text-soft">{f.line}</span></span>
          </button>))}</div>
        {code && <label className="block text-[13px]"><span className="mb-1 block text-soft">Write the fields for</span><select className="field" value={tags} onChange={(e) => setTags(e.target.value as Tags)}><option value="written">Any service, as {'{{first_name}}'}</option>{(Object.keys(SERVICES) as Service[]).map((s) => <option key={s} value={s}>{SERVICES[s].name}</option>)}</select>{tags !== 'written' && <span className="mt-1 block text-xs text-soft">{SERVICES[tags].note}</span>}</label>}
        {places && <label className="block text-[13px]"><span className="mb-1 block text-soft">Pictures</span><select className="field" value={where} onChange={(e) => setWhere(e.target.value as Where)}><option value="folder">In a folder next to the HTML</option>{format !== 'people' && <option value="inside">Inside the HTML (to look at, Gmail does not show them)</option>}<option value="web">On the web, at an address I give</option></select></label>}
        {places && where === 'web' && <label className="block text-[13px]"><span className="mb-1 block text-soft">Address of the folder with the pictures</span><input className="field" placeholder="https://www.yourwebsite.com/mail" value={doc.pictures ?? ''} maxLength={500} onChange={(e) => setDoc({ pictures: e.target.value || undefined }, 'pictures')} /><span className="mt-1 block text-xs text-soft">Download "Pictures only" and put those files there. {doc.pictures && needs && 'This is not a web address yet.'}</span></label>}
        {errors > 0 && format !== 'images' && <p className="rounded-lg bg-danger/10 px-3 py-2 text-[13px] text-danger">{errors} {errors === 1 ? 'thing needs' : 'things need'} fixing first. <button type="button" className="font-medium underline" onClick={() => { useMail.setState({ panel: 'check' }); onClose() }}>Show what</button></p>}
        <Credits work={doc} />
      </fieldset>
    </Modal>
  )
}
