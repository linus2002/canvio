import { report } from '@/services/problems'
import { Captions, CircleAlert, Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Button, Modal, Segmented } from '@/components/ui'
import { ExportCancelled, type Quality } from '@/editor/export/movie'
import { KeepToggle, keepExport } from '@/features/assets/keep'
import { Credits } from '@/features/discover/Credits'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { downloadBlob, errorMessage, formatBytes, formatTime, safeFileName } from '@/utils'
import type { Format } from './render'
import { isSound } from './soundOnly'
import { getPlayer, useVideo } from './store'
import { cuesOf, subtitleTracks, writeSubtitles, type SubtitleFormat } from './subtitles'
import { duration } from './timeline'

interface Job { title: string; fraction: number; label: string; stop: AbortController }
/** One export runs at a time. It lives here rather than in the window, so editing can go on meanwhile. */
export const useExport = create<{ job: Job | null; error: string | null }>(() => ({ job: null, error: null }))

interface Settings { format: Format; size: number; fps: number; quality: Quality; keep: boolean }

async function start(s: Settings): Promise<void> {
  if (useExport.getState().job) return
  const { doc, width, height, title, id } = useVideo.getState()
  const stop = new AbortController(), k = s.size / Math.min(width, height)
  const show = (fraction: number, label: string) => { if (useExport.getState().job?.stop === stop) useExport.setState({ job: { title, fraction, label, stop } }) }
  useExport.setState({ job: { title, fraction: 0, label: 'Preparing', stop }, error: null })
  void patchDesign(id, { exportSettings: { ...useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings, ...s } })
  try {
    const { exportVideo } = await import('./exportVideo')
    const blob = await exportVideo({ doc, width: width * k, height: height * k, fps: s.fps, format: s.format, quality: s.quality, signal: stop.signal, onProgress: show })
    downloadBlob(blob, `${safeFileName(title)}.${s.format}`)
    if (s.keep) await keepExport(blob, `${safeFileName(title)}.${s.format}`, id)
    void logActivity({ id, title }, 'Downloaded')
    toast(`${title} downloaded, ${formatBytes(blob.size)}`, 'success')
    useExport.setState({ job: null })
  } catch (e) {
    const error = e instanceof ExportCancelled ? null : errorMessage(e)
    if (error) report('export', e)
    useExport.setState({ job: null, error })
    toast(error ?? 'Export cancelled', error ? 'error' : 'info')
  }
}
export const cancelExport = (): void => useExport.getState().job?.stop.abort()

const Bar = ({ f }: { f: number }) => <div role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f * 100)} className="h-2 overflow-hidden rounded-full bg-line"><div className="brand-gradient h-full" style={{ width: `${f * 100}%` }} /></div>

/** Shows a running export in the top bar. */
export function ExportChip({ onOpen }: { onOpen: () => void }) {
  const job = useExport((s) => s.job)
  return job && <button type="button" onClick={onOpen} aria-label={`Exporting, ${Math.round(job.fraction * 100)}%`} className="flex h-9 items-center gap-2 rounded-lg bg-brand-tint px-3 text-[13px] text-brand-deep"><span className="max-sm:hidden">Exporting</span><span className="tabular-nums">{Math.round(job.fraction * 100)}%</span></button>
}

const FORMATS: { value: Format; label: string; note: string }[] = [
  { value: 'mp4', label: 'MP4', note: 'Plays almost everywhere, with sound.' },
  { value: 'webm', label: 'WebM', note: 'Made for web pages, with sound.' },
  { value: 'gif', label: 'GIF', note: 'Loops by itself and has no sound. Best for short clips.' },
]
const SOUNDS: { value: Format; label: string; note: string }[] = [
  { value: 'm4a', label: 'M4A', note: 'A small file for podcasts, phones and messages.' },
  { value: 'wav', label: 'WAV', note: 'Nothing is lost, for editing in another program. About 11 MB a minute.' },
]
const ALL = [...FORMATS, ...SOUNDS]
type Kind = 'video' | 'sound' | 'subtitles'
const RATES: Record<Format, number[]> = { mp4: [24, 30, 60], webm: [24, 30, 60], gif: [10, 15, 25], m4a: [30], wav: [30] }
const EDGES: Record<Format, number[]> = { mp4: [480, 720, 1080, 1440, 2160], webm: [480, 720, 1080, 1440, 2160], gif: [240, 360, 480, 720], m4a: [720], wav: [720] }
const nearest = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex items-center justify-between gap-4 text-[13px] max-sm:flex-col max-sm:items-stretch max-sm:gap-1.5">{label}{children}</div>

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { doc, width, height, id } = useVideo()
  const { job, error } = useExport()
  const edge = Math.min(width, height), long = duration(doc)
  const saved = useLibrary((s) => s.designs.find((d) => d.id === id)?.exportSettings)
  const [s, set] = useState<Settings>(() => {
    const format = ALL.some((f) => f.value === saved?.format) ? (saved!.format as Format) : 'mp4'
    return { format, size: nearest(EDGES[format], Number(saved?.size) || (format === 'gif' ? 360 : edge)), fps: nearest(RATES[format], Number(saved?.fps) || (format === 'gif' ? 15 : 30)), quality: ['small', 'good', 'best'].includes(String(saved?.quality)) ? (saved!.quality as Quality) : 'good', keep: saved?.keep === true }
  })
  useEffect(() => { getPlayer()?.pause(); useExport.setState({ error: null }) }, [])
  // The window closes by itself once the file is ready.
  const [began, setBegan] = useState(!!job)
  useEffect(() => { if (job) setBegan(true); else if (began) { setBegan(false); if (!useExport.getState().error) onClose() } }, [job, began, onClose])
  const pick = (format: Format) => set({ ...s, format, size: format === 'gif' ? 360 : nearest(EDGES[format], Math.max(s.size, edge)), fps: format === 'gif' ? 15 : s.format === 'gif' ? 30 : s.fps })
  const [words, setWords] = useState(false), kind: Kind = words ? 'subtitles' : isSound(s.format) ? 'sound' : 'video', sets = subtitleTracks(doc), [which, setWhich] = useState(''), chosen = sets.find((t) => t.id === which), cues = cuesOf(doc, chosen?.id), note = ALL.find((f) => f.value === s.format)!
  const toKind = (k: Kind) => { setWords(k === 'subtitles'); if (k === 'video' && isSound(s.format)) set({ ...s, format: 'mp4', size: nearest(EDGES.mp4, edge), fps: 30 }); if (k === 'sound' && !isSound(s.format)) set({ ...s, format: 'm4a' }) }
  const save = (f: SubtitleFormat) => { const { title } = useVideo.getState(); downloadBlob(new Blob([writeSubtitles(cues, f)], { type: f === 'vtt' ? 'text/vtt' : 'application/x-subrip' }), `${safeFileName(chosen ? `${title} ${chosen.name}` : title)}.${f}`); void logActivity({ id, title }, 'Downloaded') }
  const sizes = EDGES[s.format].filter((x) => x <= Math.max(edge, 1080))
  return (
    <Modal title="Download video" width={460} onClose={onClose} footer={job
      ? <div className="flex w-full items-center gap-3"><div className="min-w-0 flex-1"><Bar f={job.fraction} /><p className="mt-1 truncate text-xs text-soft">{job.label}</p></div><Button onClick={cancelExport}>Cancel</Button><Button variant="soft" onClick={onClose}>Keep editing</Button></div>
      : kind === 'subtitles' ? <><Button icon={Download} disabled={!cues.length} onClick={() => save('vtt')}>Download VTT</Button><Button variant="primary" icon={Download} disabled={!cues.length} onClick={() => save('srt')}>Download SRT</Button></>
      : <Button variant="primary" icon={Download} disabled={!long} onClick={() => void start(s)}>Download {note.label}</Button>}>
      <fieldset disabled={!!job} className="min-w-0 space-y-4 disabled:opacity-60">
        <Segmented label="What to download" value={kind} onChange={toKind} options={[{ value: 'video', label: 'Video' }, { value: 'sound', label: 'Sound only' }, { value: 'subtitles', label: 'Subtitles' }]} />
        {kind === 'subtitles' && sets.length > 1 && <Row label="Which ones"><select aria-label="Which subtitles" className="field sm:w-52" value={chosen?.id ?? ''} onChange={(e) => setWhich(e.target.value)}><option value="">All that are shown</option>{sets.map((t) => <option key={t.id} value={t.id}>{t.name}{t.hidden ? ' (hidden)' : ''}</option>)}</select></Row>}
        {kind === 'subtitles' ? <p className="flex gap-2 text-[13px] text-soft"><Captions size={16} className="mt-0.5 shrink-0" />{cues.length ? `${cues.length} ${cues.length === 1 ? 'subtitle' : 'subtitles'}. SRT works almost everywhere, VTT is made for web pages. In the video itself they are part of the picture.` : 'There are no subtitles yet. Add them under Text, or import a file there.'}</p> : <>
        <div><Segmented label="Format" value={s.format} onChange={pick} options={kind === 'sound' ? SOUNDS : FORMATS} /><p className="mt-1.5 text-xs text-soft">{note.note}</p></div>
        {kind === 'video' && <><Row label="Resolution"><select aria-label="Resolution" className="field sm:w-52" value={s.size} onChange={(e) => set({ ...s, size: Number(e.target.value) })}>{sizes.map((x) => <option key={x} value={x}>{x}p, {Math.round((width * x) / edge)} × {Math.round((height * x) / edge)}</option>)}</select></Row>
        <Row label="Frames per second"><Segmented label="Frames per second" value={String(s.fps)} onChange={(v) => set({ ...s, fps: Number(v) })} options={RATES[s.format].map((r) => ({ value: String(r), label: String(r) }))} /></Row></>}
        {s.format !== 'wav' && <Row label="Quality"><Segmented label="Quality" value={s.quality} onChange={(quality) => set({ ...s, quality })} options={[{ value: 'small', label: 'Small file' }, { value: 'good', label: 'Good' }, { value: 'best', label: 'Best' }]} /></Row>}
        <KeepToggle on={s.keep} onChange={(keep) => set({ ...s, keep })} />
        <Credits work={useVideo.getState().doc} />
        {error && <p role="alert" className="flex gap-2 rounded-lg bg-danger/10 p-3 text-[13px] text-danger"><CircleAlert size={16} className="mt-0.5 shrink-0" />{error}</p>}
        <p className="text-[13px] text-soft">{long ? `${formatTime(long)} long. ` : 'Add a clip, text or audio first. '}The {kind === 'sound' ? 'file' : 'video'} is made on this computer, so keep this tab open until it finishes. You can go on editing.{s.format === 'gif' && long > 15 ? ' A GIF this long will be a large file.' : ''}</p></>}
      </fieldset>
    </Modal>
  )
}
