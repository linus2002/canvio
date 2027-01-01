import { ArrowRight, FileDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button, Modal, Segmented, Slider, Toggle } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { formatPages, parsePages } from '@/editor/export/pageRange'
import { report as problem } from '@/services/problems'
import { useEditor } from '@/stores/editor'
import { logActivity } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { PrintSpec } from '@/types/print'
import { cx, downloadBlob, errorMessage, formatBytes } from '@/utils'
import { profileName } from './color'
import { Check, Verdict, useReport } from './Check'
import type { FilesDone, Kind } from './files'
import { Preview } from './Preview'
import { paperOf } from './products'
import { sizeText } from './units'

const Row = ({ name, children }: { name: string; children: React.ReactNode }) => <div className="flex justify-between gap-4"><dt className="shrink-0 text-soft">{name}</dt><dd className="text-right">{children}</dd></div>

type Step = 'check' | 'preview' | 'download'
const KINDS: { value: Kind; label: string; about: string }[] = [
  { value: 'pdf', label: 'PDF', about: 'What most print shops ask for. Letters and shapes stay sharp at any size.' },
  { value: 'png', label: 'PNG', about: 'Pictures of the pages at their real size, without loss. In screen colours.' },
  { value: 'jpg', label: 'JPG', about: 'Smaller pictures at their real size. In screen colours.' },
  { value: 'svg', label: 'SVG', about: 'Shapes and letters that can be changed in a drawing program, at their real size. In screen colours.' },
  { value: 'zip', label: 'Package', about: 'The PDF, a picture of every page, the pictures you used, your print settings and the print check, in one ZIP file. Fonts are named but not copied, because most may not be passed on.' },
]

export default function PrintDialog({ onClose }: { onClose: () => void }) {
  const { pages, base, title, designId } = useEditor(useShallow((s) => ({ pages: s.pages, base: s.base, title: s.title, designId: s.designId })))
  if (!base.print) return null
  return <Steps {...{ pages, base, title, designId, print: base.print, onClose }} />
}

function Steps({ pages, base, title, designId, print, onClose }: Pick<ReturnType<typeof useEditor.getState>, 'pages' | 'base' | 'title' | 'designId'> & { print: PrintSpec; onClose: () => void }) {
  const [step, setStep] = useState<Step>('check'), [kind, setKind] = useState<Kind>('pdf'), [bleed, setBleed] = useState(true), check = useReport(pages, base)
  const every = formatPages(pages.flatMap((p, i) => (p.hidden ? [] : [i]))), [own, setRange] = useState<{ text: string; of: string } | null>(null), range = own?.of === every ? own.text : every
  const [marks, setMarks] = useState(true), [layout, setLayout] = useState<'pages' | 'sheets'>('pages'), [quality, setQuality] = useState(92)
  const [progress, setProgress] = useState<{ part: number; label: string } | null>(null), [done, setDone] = useState<FilesDone | null>(null), abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => { setDone(null) }, [pages, base, kind, bleed])
  const chosen = parsePages(range, pages.length), unit = print.unit === 'px' ? 'mm' : print.unit, { w, h } = paperOf(base, print), m = print.marks, some = marks && (m.crop || m.registration || m.bars || m.info)
  const pdf = kind === 'pdf' || kind === 'zip'
  const mark = (k: keyof PrintSpec['marks'], on: boolean) => { setDone(null); editor().setPrint({ ...print, marks: { ...m, [k]: on } }) }
  const run = async () => {
    if (!chosen?.length) return
    const ctrl = (abort.current = new AbortController())
    setDone(null); setProgress({ part: 0, label: 'Preparing' })
    try {
      const { makeFiles } = await import('./files')
      const out = await makeFiles(kind, { title, pages: chosen.map((i) => pages[i]), numbers: chosen, base, print, marks: some, layout, quality, bleed: bleed && print.bleed > 0, signal: ctrl.signal, onProgress: (part, label) => setProgress({ part, label }) }, async () => check.report?.problems ?? (await (await import('./inspect')).inspect(pages, base, ctrl.signal)).problems)
      if (ctrl.signal.aborted) return
      downloadBlob(out.blob, out.name)
      if (designId) void logActivity({ id: designId, title }, 'Downloaded')
      setDone(out)
    } catch (e) { if (!ctrl.signal.aborted) { problem('export', e); toast(errorMessage(e), 'error') } } finally { setProgress(null) }
  }
  return (
    <Modal title="Print" width={760} onClose={onClose} footer={progress
      ? <div className="flex w-full items-center gap-4"><div className="flex-1"><div role="progressbar" aria-label="Making the file" aria-valuenow={Math.round(progress.part * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${progress.part * 100}%` }} /></div><p className="mt-1 text-xs text-soft">{progress.label}</p></div><Button onClick={() => abort.current?.abort()}>Cancel</Button></div>
      : step === 'download' ? <Button variant="primary" icon={FileDown} disabled={!chosen?.length} onClick={() => void run()}>{kind === 'zip' ? 'Download package' : `Download ${kind.toUpperCase()}`}</Button>
        : <Button variant="primary" icon={ArrowRight} onClick={() => setStep(step === 'check' ? 'preview' : 'download')}>{step === 'check' ? 'Preview' : 'Download'}</Button>}>
      <Segmented label="Step" value={step} onChange={(v) => { if (!progress) setStep(v) }} options={[{ value: 'check', label: 'Check' }, { value: 'preview', label: 'Preview' }, { value: 'download', label: 'Download' }]} />
      <div className="mt-5">
      {step === 'check' && <Check state={check} pages={pages} onShow={onClose} />}
      {step === 'preview' && <Preview pages={pages} base={base} print={print} />}
      {step === 'download' &&
      <fieldset disabled={!!progress} className="min-w-0 space-y-5">
        <Verdict report={check.report} busy={check.busy} />
        <div><Segmented label="Kind of file" value={kind} onChange={setKind} options={KINDS} /><p className="mt-2 text-xs text-soft">{KINDS.find((x) => x.value === kind)!.about}</p></div>
        <dl className="space-y-1.5 rounded-xl bg-ground p-4 text-[13px]">
          <Row name="Finished size">{sizeText(w, h, unit)}</Row>
          <Row name="With bleed">{print.bleed ? sizeText(w + print.bleed * 2, h + print.bleed * 2, unit) : 'No bleed'}</Row>
          <Row name="Colours">{kind !== 'pdf' && kind !== 'zip' ? 'RGB, for screens' : print.color.mode === 'cmyk' ? `CMYK, ${profileName(print.color)}` : 'RGB, not turned into inks'}</Row>
          <Row name="Photos">Up to {print.dpi} dpi</Row>
        </dl>
        {pages.length > 1 && <label className="flex items-center justify-between gap-4 text-sm"><span>Pages<span className="block text-xs text-soft">Such as 1-3, 5</span></span><input aria-label="Pages to print" aria-invalid={!chosen?.length} className={cx('field w-36', !chosen?.length && 'border-danger')} value={range} onChange={(e) => { setRange({ text: e.target.value, of: every }); setDone(null) }} /></label>}
        {pdf && print.look === 'booklet' && pages.length > 2 && <div><p className="mb-1.5 text-sm">Page order</p><Segmented label="Page order" value={layout} onChange={(v) => { setLayout(v); setDone(null) }} options={[{ value: 'pages', label: 'Single pages' }, { value: 'sheets', label: 'Sheets to fold' }]} /><p className="mt-1.5 text-xs text-soft">{layout === 'pages' ? 'Print shops usually want single pages and arrange them themselves.' : 'Two pages side by side, in the order for folding and stapling. Print on both sides and turn on the short edge.'}</p></div>}
        {pdf ? <div className="space-y-3">
          <Toggle label="Printer's marks" hint="Outside the page, so they are cut off" checked={marks} onChange={(v) => { setMarks(v); setDone(null) }} />
          {marks && <div className="space-y-3 border-l-2 border-line pl-4"><Toggle label="Crop marks" checked={m.crop} onChange={(v) => mark('crop', v)} /><Toggle label="Registration marks" checked={m.registration} onChange={(v) => mark('registration', v)} /><Toggle label="Colour bars" checked={m.bars} onChange={(v) => mark('bars', v)} /><Toggle label="Name, page and date" checked={m.info} onChange={(v) => mark('info', v)} /></div>}
        </div> : print.bleed > 0 && <Toggle label="Include the bleed" hint="Turn it off for the finished size" checked={bleed} onChange={setBleed} />}
        {(pdf || kind === 'jpg') && <Slider label="Photo quality" min={70} max={100} step={1} value={quality} format={(v) => `${v}%`} onChange={(v) => { setQuality(v); setDone(null) }} />}
        {done && <div role="status" className="rounded-xl bg-good-tint p-4 text-[13px]"><p className="font-medium text-good">{done.name} downloaded, {formatBytes(done.blob.size)}</p>
          {done.dpi !== undefined && done.dpi < print.dpi - 1 && <p className="mt-1">Made at {Math.round(done.dpi)} dpi, because a picture of this size cannot be larger.</p>}
          {!done.pdf && done.files > 1 && <p className="mt-1">{done.files} files in a ZIP.</p>}
          {done.pdf && <><dl className="mt-2 space-y-1"><Row name="Pages">{done.pdf.pages}, cut to {sizeText(done.pdf.trim[0], done.pdf.trim[1], unit)}</Row><Row name="Fonts in the file">{done.pdf.fonts.length ? done.pdf.fonts.map((f) => f.replace(/^[A-Z]{6}\+/, '')).join(', ') : 'None'}</Row>{done.pdf.spots.length > 0 && <Row name="Spot inks">{done.pdf.spots.join(', ')}</Row>}</dl>
          {done.pdf.pictures.length > 0 && <details className="mt-2"><summary className="rounded">{done.pdf.pictures.length} {done.pdf.pictures.length === 1 ? 'element was' : 'elements were'} added as a picture</summary><ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{done.pdf.pictures.slice(0, 30).map((x, i) => <li key={i}>Page {x.page}, {x.name}: {x.why}</li>)}</ul></details>}</>}</div>}
        {pdf && <p className="text-xs text-soft">The file has its cut and bleed sizes written in it{print.color.mode === 'cmyk' ? ', and the colour profile' : ''}. It is not certified as PDF/X, because that takes a checking tool CANVIO does not have. If your printer needs PDF/X, ask them to check or convert it.</p>}
      </fieldset>}
      </div>
    </Modal>
  )
}
