import { ClipboardCopy, Code2, Download, FileSpreadsheet, FileText, Image as ImageIcon, Printer, Table } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Modal, Segmented, Toggle } from '@/components/ui'
import { KeepToggle, keepExport } from '@/features/assets/keep'
import { report } from '@/services/problems'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { canvasToBlob, cx, downloadBlob, errorMessage, formatBytes, safeFileName } from '@/utils'
import { saveNow } from './book'
import { asHtml } from './clipboard'
import { boxName } from './engine/parse'
import { PAPERS, type Layout } from './files/pdf'
import { usedBox } from './paint'
import { pictureOf, pictureSize } from './picture'
import { useSession, useSheet } from './session'

type Format = 'xlsx' | 'csv' | 'pdf' | 'png' | 'html'
const FORMATS = [
  { id: 'xlsx' as const, name: 'Excel workbook', icon: FileSpreadsheet, line: 'All sheets with formulas, formats, rules and charts. Also opens in Google Sheets and LibreOffice.' },
  { id: 'csv' as const, name: 'CSV table', icon: Table, line: 'The values of one sheet as plain text, for other programs.' },
  { id: 'pdf' as const, name: 'PDF', icon: FileText, line: 'Pages for printing and sending. The text can be searched.' },
  { id: 'png' as const, name: 'Picture', icon: ImageIcon, line: 'The cells and charts as one PNG picture.' },
  { id: 'html' as const, name: 'Web table', icon: Code2, line: 'HTML code to paste into a website. It has no scripts in it.' },
]
const TYPES: Record<Format, string> = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv;charset=utf-8', pdf: 'application/pdf', png: 'image/png', html: 'text/html;charset=utf-8' }
const pick = <T extends string>(v: unknown, list: readonly T[], other: T): T => (list.includes(v as T) ? (v as T) : other)

export default function DownloadDialog({ id, picture, onClose }: { id: string; /** Opened for a picture of the selected cells. */ picture: boolean; onClose: () => void }) {
  const s = useSession(), title = useSheet((x) => x.title), v = s.view, sel = s.range, many = sel.r1 !== sel.r2 || sel.c1 !== sel.c2, was = useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings
  const [format, setFormat] = useState<Format>(picture ? 'png' : pick(was?.format, ['xlsx', 'csv', 'pdf', 'png', 'html'] as const, 'xlsx'))
  const [what, setWhat] = useState<'all' | 'sheet' | 'cells'>(picture ? 'cells' : 'sheet')
  const [page, setPage] = useState<Layout>({ paper: pick(was?.paper, ['a4', 'letter', 'a3', 'legal'] as const, 'a4'), wide: (usedBox(v)?.c2 ?? 0) > 6, fit: pick(was?.fit, ['width', 'page', 'none'] as const, 'width'), grid: was?.grid === true, repeat: was?.repeat !== false, footer: was?.footer !== false })
  const [sep, setSep] = useState<',' | ';' | '\t'>(pick(was?.sep, [',', ';', '\t'] as const, ',')), [size, setSize] = useState<'1' | '2' | '3'>('2'), [keep, setKeep] = useState(was?.keep === true)
  const [progress, setProgress] = useState<{ f: number; label: string } | null>(null), abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const scope = what === 'cells' && !many ? 'sheet' : what === 'all' && format !== 'pdf' ? 'sheet' : what, box = scope === 'cells' ? s.model.views.get(v.id)!.whole(sel) : usedBox(v)
  const px = useMemo(() => (box ? pictureSize(v, box, Number(size)) : null), [v, box, size])
  const set = (p: Partial<Layout>) => setPage({ ...page, ...p })

  const make = async (signal: AbortSignal): Promise<{ blob: Blob; notes: string[] }> => {
    await s.model.settled()
    if (format === 'xlsx') { const { bytes, notes } = (await import('./files/writeXlsx')).writeXlsx(s.model, title); return { blob: new Blob([bytes as BlobPart], { type: TYPES.xlsx }), notes } }
    if (format !== 'pdf' && !box) throw new Error('This sheet is empty.')
    if (format === 'csv') { const { text, guarded } = (await import('./files/csv')).writeCsv(v, { box: scope === 'cells' ? box! : undefined, sep }); return { blob: new Blob([text], { type: TYPES.csv }), notes: guarded ? [`${guarded === 1 ? 'One text looks' : `${guarded} texts look`} like a formula and got a ' in front, so other programs do not run ${guarded === 1 ? 'it' : 'them'}.`] : [] } }
    if (format === 'png') return { blob: await canvasToBlob(await pictureOf(v, box!, Number(size), !v.noGrid && page.grid), 'image/png'), notes: [] }
    if (format === 'html') return { blob: new Blob([asHtml(v, box!, { pretty: true })], { type: TYPES.html }), notes: [] }
    const parts = scope === 'all' ? s.model.shown.flatMap((x) => { const b = usedBox(x); return b ? [{ v: x, box: b }] : [] }) : box ? [{ v, box }] : []
    return { blob: (await (await import('./files/pdf')).sheetPdf(parts, title, page, { signal, onProgress: (f, label) => setProgress({ f, label }) })).blob, notes: [] }
  }
  const run = async (how: 'download' | 'print' | 'copy') => {
    const ctrl = (abort.current = new AbortController())
    // Opened right away, because browsers block windows that come later.
    const tab = how === 'print' ? window.open('', '_blank') : null
    setProgress({ f: 0, label: 'Preparing' })
    try {
      await saveNow()
      const { blob, notes } = await make(ctrl.signal), name = `${safeFileName(title)}${format === 'xlsx' || format === 'pdf' ? '' : ` - ${safeFileName(v.name)}`}.${format}`
      ctrl.signal.throwIfAborted()
      if (how === 'copy') { await navigator.clipboard.writeText(await blob.text()); toast('The code is copied. Paste it into your website.', 'success') }
      else if (how === 'print' && tab) { const url = URL.createObjectURL(blob); tab.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000) }
      else { downloadBlob(blob, name); toast(`${FORMATS.find((f) => f.id === format)!.name} downloaded, ${formatBytes(blob.size)}`, 'success') }
      for (const n of notes) toast(n)
      if (how === 'download' && keep && format !== 'html' && format !== 'csv') await keepExport(blob, name, id)
      await patchDesign(id, { exportSettings: { format, keep, sep, paper: page.paper, fit: page.fit, grid: page.grid, repeat: page.repeat, footer: page.footer } })
      if (how === 'download') void logActivity({ id, title }, 'Downloaded')
      onClose()
    } catch (e) {
      tab?.close(); report('export', e)
      if (!ctrl.signal.aborted) toast(`The file could not be made: ${errorMessage(e)}`, 'error')
      setProgress(null)
    }
  }
  const choices = [...(format === 'pdf' && s.model.shown.length > 1 ? [{ value: 'all' as const, label: 'All sheets' }] : []), { value: 'sheet' as const, label: 'This sheet' }, ...(many ? [{ value: 'cells' as const, label: boxName(sel) }] : [])]
  return (
    <Modal title="Download spreadsheet" width={500} onClose={onClose} footer={progress
      ? <div className="flex w-full items-center gap-4"><div className="flex-1"><div role="progressbar" aria-label="Progress" aria-valuenow={Math.round(progress.f * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand transition-[width]" style={{ width: `${progress.f * 100}%` }} /></div><p className="mt-1 text-xs text-soft">{progress.label}</p></div><Button onClick={onClose}>Cancel</Button></div>
      : <>{format === 'pdf' && <Button icon={Printer} onClick={() => void run('print')}>Open to print</Button>}{format === 'html' && <Button icon={ClipboardCopy} onClick={() => void run('copy')}>Copy code</Button>}<Button variant="primary" icon={Download} onClick={() => void run('download')}>Download {format === 'html' ? 'HTML' : format.toUpperCase()}</Button></>}>
      <fieldset disabled={!!progress} className="min-w-0 space-y-4">
        <div role="radiogroup" aria-label="File type" className="space-y-1.5">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={cx('flex w-full gap-3 rounded-xl border px-3 py-2.5 text-left', format === f.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}>
              <f.icon size={18} className="mt-0.5 shrink-0 text-brand" /><span><span className="block text-[13px] font-medium">{f.name}</span><span className="mt-0.5 block text-xs text-soft">{f.line}</span></span>
            </button>
          ))}
        </div>
        {format !== 'xlsx' && choices.length > 1 && <div><p className="mb-1.5 text-[13px] font-medium">What to include</p><Segmented label="What to include" value={scope} onChange={(x) => setWhat(x)} options={choices} /></div>}
        {format === 'csv' && <label className="block text-[13px] font-medium">Between the values<select className="field mt-1.5" value={sep} onChange={(e) => setSep(e.target.value as ',')}><option value=",">Comma</option><option value=";">Semicolon</option><option value={'\t'}>Tab</option></select></label>}
        {format === 'png' && <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="mb-1.5 text-[13px] font-medium">Size</p><Segmented label="Size" value={size} onChange={setSize} options={[{ value: '1', label: 'Normal' }, { value: '2', label: 'Sharp' }, { value: '3', label: 'Largest' }]} /></div><p className="pb-1.5 text-xs text-soft" data-testid="picture-size">{px ? `${px.w} × ${px.h} px` : 'This sheet is empty'}</p></div>}
        {format === 'pdf' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[13px] font-medium">Paper<select className="field mt-1.5" value={page.paper} onChange={(e) => set({ paper: e.target.value as 'a4' })}>{Object.entries(PAPERS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</select></label>
              <label className="text-[13px] font-medium">Size<select className="field mt-1.5" value={page.fit} onChange={(e) => set({ fit: e.target.value as 'width' })}><option value="width">All columns on one page</option><option value="page">Everything on one page</option><option value="none">Real size</option></select></label>
            </div>
            <Segmented label="Direction" value={page.wide ? 'wide' : 'tall'} onChange={(x) => set({ wide: x === 'wide' })} options={[{ value: 'tall', label: 'Upright' }, { value: 'wide', label: 'Sideways' }]} />
            <Toggle label="Lines between cells" checked={page.grid} onChange={(grid) => set({ grid })} />
            <Toggle label="Repeat frozen rows on every page" checked={page.repeat} onChange={(repeat) => set({ repeat })} />
            <Toggle label="Sheet name and page numbers" checked={page.footer} onChange={(footer) => set({ footer })} />
          </div>
        )}
        {format === 'png' && !v.noGrid && <Toggle label="Lines between cells" checked={page.grid} onChange={(grid) => set({ grid })} />}
        {format !== 'html' && format !== 'csv' && <KeepToggle on={keep} onChange={setKeep} />}
      </fieldset>
    </Modal>
  )
}
