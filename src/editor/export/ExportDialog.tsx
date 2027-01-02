import { report } from '@/services/problems'
import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Strip } from '@/components/Strip'
import { Button, Modal, NumberField, Segmented, Slider, Toggle } from '@/components/ui'
import { KeepToggle, keepExport } from '@/features/assets/keep'
import { Credits } from '@/features/discover/Credits'
import { usePageThumb } from '@/hooks'
import { useEditor } from '@/stores/editor'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { PageDoc } from '@/types'
import { cx, downloadBlob, errorMessage, formatBytes } from '@/utils'
import { exportDesign, maxScale, type ExportFormat } from './exporters'
import { ExportCancelled } from './movie'
import { pageLabel, pageName, sizeOf } from '@/editor/pages/layout'
import { formatPages, parsePages } from './pageRange'

const FORMATS: { id: ExportFormat; name: string; note: string }[] = [
  { id: 'png', name: 'PNG', note: 'Sharp images, clear backgrounds' }, { id: 'jpg', name: 'JPG', note: 'Small files for photos and posts' }, { id: 'webp', name: 'WebP', note: 'Smallest pictures for websites' }, { id: 'pdf', name: 'PDF', note: 'Printing and documents' }, { id: 'svg', name: 'SVG', note: 'Scales to any size' },
  { id: 'pptx', name: 'PPTX', note: 'PowerPoint, with editable elements' }, { id: 'gif', name: 'GIF', note: 'Short looping animation' }, { id: 'mp4', name: 'MP4', note: 'Video with transitions' }, { id: 'webm', name: 'WebM', note: 'Video for web pages' },
]

const Pick = ({ page, i, on, toggle, w, h }: { page: PageDoc; i: number; on: boolean; toggle: () => void; w: number; h: number }) => {
  const url = usePageThumb(page, w, h, 0)
  return <button type="button" aria-pressed={on} aria-label={pageLabel(page, i)} onClick={toggle} className={cx('shrink-0 rounded-md p-1 text-[11px]', on ? 'outline-2 outline-brand' : 'opacity-50')}><span className="grid h-14 place-items-center">{url && <img src={url} alt="" className="max-h-14 max-w-24 ring-1 ring-ink/10" />}</span>{i + 1}</button>
}

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const { pages, pageId, width, height, title, designId, kind, print, plays } = useEditor(useShallow((s) => ({ pages: s.pages, pageId: s.pageId, width: s.base.width, height: s.base.height, title: s.title, designId: s.designId, kind: s.kind, print: s.base.print, plays: !!s.base.play })))
  const design = useLibrary((s) => s.designs.find((d) => d.id === designId))
  const last = design?.exportSettings, board = kind === 'whiteboard'
  const formats = FORMATS.filter((f) => !board || !['pptx', 'gif', 'mp4', 'webm'].includes(f.id))
  const [format, setFormat] = useState<ExportFormat>(formats.find((f) => f.id === last?.format)?.id ?? (kind === 'animation' ? 'mp4' : design?.categoryId === 'presentation' || pages.length > 1 ? 'pdf' : 'png'))
  const [scale, setScale] = useState(Number(last?.scale) || 1)
  const [quality, setQuality] = useState(Number(last?.quality) || 0.92)
  const [transparent, setTransparent] = useState(last?.transparent === true)
  const [dpi, setDpi] = useState(Number(last?.dpi) || 96), [author, setAuthor] = useState(String(last?.author ?? '')), [copyright, setCopyright] = useState(String(last?.copyright ?? '')), [named, setNamed] = useState(last?.named !== false)
  const [keep, setKeep] = useState(last?.keep === true)
  const [fps, setFps] = useState(Number(last?.fps) || 30)
  const [chosen, setChosen] = useState(() => { const shown = pages.filter((p) => !p.hidden); return new Set((shown.length ? shown : pages).map((p) => p.id)) })
  const [range, setRange] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ f: number; label: string } | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const still = format === 'png' || format === 'jpg' || format === 'webp'
  const raster = still || format === 'pdf' || format === 'mp4' || format === 'webm' || format === 'gif'
  const video = format === 'mp4' || format === 'webm'
  const cap = video ? 3840 / Math.max(width, height) : format === 'gif' ? 1000 / Math.max(width, height) : maxScale(width, height)
  const real = Math.min(scale, cap)
  const out = [Math.round(width * real), Math.round(height * real)]
  const mixed = pages.some((p) => p.size && chosen.has(p.id))
  const badRange = range !== null && !!range.trim() && !parsePages(range, pages.length)
  const seconds = pages.filter((p) => chosen.has(p.id)).reduce((a, p) => a + p.duration, 0)

  const run = async () => {
    const ctrl = (abort.current = new AbortController())
    setProgress({ f: 0, label: 'Preparing' })
    try {
      // A page nobody has named goes by its place in the design, also in file names.
      const list = pages.map((p, i) => ({ ...p, name: pageName(p, i) })).filter((p) => chosen.has(p.id))
      const shown = board ? await (await import('@/editor/canvas/render')).boardPage(list[0]) : null
      const { blob, fileName } = await exportDesign({ title, categoryId: design?.categoryId ?? 'custom', width: shown?.width ?? width, height: shown?.height ?? height, pages: shown ? [shown.page] : list, format, scale: shown ? Math.min(scale * 2, 4) : scale, quality, transparent, print, fps, details: still ? { dpi, title: named ? title : '', author: author.trim(), copyright: copyright.trim() } : undefined, signal: ctrl.signal, onProgress: (f, label) => setProgress({ f, label }) })
      downloadBlob(blob, fileName)
      if (keep && designId) await keepExport(blob, fileName, designId)
      if (designId) { void logActivity({ id: designId, title }, 'Downloaded'); void patchDesign(designId, { exportSettings: { format, scale, quality, transparent, fps, keep, dpi, author, copyright, named } }) }
      toast(`${fileName} downloaded, ${formatBytes(blob.size)}`, 'success')
      onClose()
    } catch (e) {
      if (!(e instanceof ExportCancelled)) { report('export', e); toast(errorMessage(e), 'error') }
    } finally { setProgress(null) }
  }

  return (
    <Modal title="Download" width={560} onClose={onClose} footer={progress
      ? <div className="flex w-full items-center gap-4"><div className="flex-1"><div role="progressbar" aria-valuenow={Math.round(progress.f * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${progress.f * 100}%` }} /></div><p className="mt-1 text-xs text-soft">{progress.label}</p></div><Button onClick={() => abort.current?.abort()}>Cancel</Button></div>
      : <Button variant="primary" icon={Download} disabled={!chosen.size} onClick={() => void run()}>Download {FORMATS.find((f) => f.id === format)!.name}</Button>}>
      <fieldset disabled={!!progress} className="min-w-0 space-y-6">
        <div role="radiogroup" aria-label="File type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {formats.map((f) => <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={cx('rounded-xl border p-3 text-left', format === f.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="block text-sm font-semibold">{f.name}</span><span className="mt-0.5 block text-xs leading-snug text-soft">{f.note}</span></button>)}
        </div>
        {board && <p className="rounded-lg bg-ground p-3 text-[13px] text-soft">Everything on the board is included, cropped to what is in use.</p>}
        {raster && !board && <div><Slider label="Size" min={0.5} max={4} step={0.25} value={scale} format={(v) => `${Math.round(v * 100) / 100}x`} onChange={setScale} />
          <div className="my-2 grid grid-cols-2 gap-3"><NumberField label="Width" suffix="px" value={out[0]} min={16} max={Math.floor(width * cap)} onCommit={(v) => setScale(v / width)} /><NumberField label="Height" suffix="px" value={out[1]} min={16} max={Math.floor(height * cap)} onCommit={(v) => setScale(v / height)} /></div>{real < scale && <p className="text-[13px] text-soft">This is the largest {format.toUpperCase()} size available.</p>}</div>}
        {(format === 'jpg' || format === 'webp' || format === 'pdf') && <Slider label="Quality" min={0.4} max={1} step={0.02} value={quality} format={(v) => `${Math.round(v * 100)}%`} onChange={setQuality} />}
        {(format === 'png' || format === 'webp' || format === 'svg') && !board && <Toggle label="Transparent background" hint="Leaves out the page background" checked={transparent} onChange={setTransparent} />}
        {still && <details className="rounded-lg border border-line px-3 text-[13px]"><summary className="cursor-pointer py-2.5 font-medium">Print size and details in the file</summary>
          <div className="space-y-3 pb-3">
            <div className="grid grid-cols-2 items-end gap-3"><NumberField label="Resolution" suffix="dpi" digits={0} min={36} max={1200} value={dpi} onCommit={setDpi} /><p className="pb-2 text-xs text-soft">Prints at {((out[0] / dpi) * 2.54).toFixed(1)} × {((out[1] / dpi) * 2.54).toFixed(1)} cm{dpi < 200 ? '. Sharp prints need 200 to 300.' : ''}</p></div>
            <div className="grid grid-cols-2 gap-3"><label className="block space-y-1"><span>Author</span><input className="field h-9 w-full" maxLength={120} value={author} onChange={(e) => setAuthor(e.target.value)} /></label><label className="block space-y-1"><span>Copyright</span><input className="field h-9 w-full" maxLength={200} value={copyright} onChange={(e) => setCopyright(e.target.value)} /></label></div>
            <Toggle label="Name of the design as the title" checked={named} onChange={setNamed} />
            <p className="text-xs text-soft">Anyone with the file can read these. The camera, date and place of your photos are never included.</p>
          </div>
        </details>}
        {plays && <div className="rounded-lg bg-brand-tint p-3 text-[13px]"><p>This file shows how the pages look. Buttons, popups, sounds and videos only work on a web page.</p><Button size="sm" className="mt-2" onClick={() => useEditor.setState({ dialog: 'play' })}>Preview and download the web page</Button></div>}
        {print && format === 'pdf' && <div className="rounded-lg bg-brand-tint p-3 text-[13px]"><p>This PDF is for looking at and sharing. For a print shop, use the print-ready PDF with bleed and {print.color.mode === 'cmyk' ? 'CMYK colours' : 'sharp text'}.</p><Button size="sm" className="mt-2" onClick={() => useEditor.setState({ dialog: 'print' })}>Print-ready PDF</Button></div>}
        {format === 'pptx' && <p className="rounded-lg bg-ground p-3 text-[13px] text-soft">Text, shapes, lines and charts stay editable in PowerPoint. Photos, gradients and text with effects become separate pictures. PowerPoint needs the same fonts installed.</p>}
        {video && <div className="flex items-center justify-between gap-4 text-[13px]"><span>Frames a second</span><div className="w-48"><Segmented label="Frames a second" value={String(fps)} onChange={(v) => setFps(Number(v))} options={[{ value: '24', label: '24' }, { value: '30', label: '30' }, { value: '60', label: '60' }]} /></div></div>}
        {(video || format === 'gif') && <p className="rounded-lg bg-ground p-3 text-[13px] text-soft">{seconds.toFixed(1)} seconds in total, with your animations and transitions. Change page times in Animate.</p>}
        <KeepToggle on={keep} onChange={setKeep} />
        <Credits work={pages.filter((p) => chosen.has(p.id))} />
        {pages.length > 1 && (
          <div>
            <div className="mb-2 flex items-center gap-3 text-[13px]"><span className="mr-auto font-medium">{chosen.size} of {pages.length} pages</span><button type="button" className="rounded text-brand-deep hover:underline" onClick={() => { setRange(null); setChosen(new Set(pages.map((p) => p.id))) }}>All</button><button type="button" className="rounded text-brand-deep hover:underline" onClick={() => { setRange(null); setChosen(new Set([pageId])) }}>Current</button>
              <label className="flex items-center gap-2"><span>Pages</span><input aria-label="Pages to download" aria-invalid={badRange} className={cx('field h-8 w-28 py-1 text-[13px]', badRange && 'border-danger')} placeholder="1-3, 5" value={range ?? formatPages(pages.flatMap((p, i) => (chosen.has(p.id) ? [i] : [])))} onChange={(e) => { setRange(e.target.value); const hit = parsePages(e.target.value, pages.length); if (hit) setChosen(new Set(hit.map((i) => pages[i].id))) }} onBlur={() => setRange(null)} /></label></div>
            {badRange && <p role="alert" className="mb-2 text-[13px] text-danger">Write pages like 1-3, 5, up to {pages.length}.</p>}
            <Strip className="flex gap-2 p-0.5">{pages.map((p, i) => <Pick key={p.id} page={p} i={i} w={sizeOf(p, { width, height }).width} h={sizeOf(p, { width, height }).height} on={chosen.has(p.id)} toggle={() => { setRange(null); setChosen((s) => { const n = new Set(s); if (!n.delete(p.id)) n.add(p.id); return n }) }} />)}</Strip>
            {mixed && <p className="mt-2 text-[13px] text-soft">{['png', 'jpg', 'webp', 'svg', 'pdf'].includes(format) ? 'Pages with a size of their own keep it. The size above is for the others.' : 'Pages with a size of their own are fitted to the size of the design.'}</p>}
            {(still || format === 'svg') && chosen.size > 1 && <p className="mt-2 text-[13px] text-soft">Several pages download as one zip file.</p>}
          </div>
        )}
      </fieldset>
    </Modal>
  )
}
