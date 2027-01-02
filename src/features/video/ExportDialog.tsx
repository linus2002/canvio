import { report } from '@/services/problems'
import { Captions, CircleAlert, Download } from 'lucide-react'
import type { AudioCodec, VideoCodec } from 'mediabunny'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Button, IconButton, Modal, Segmented } from '@/components/ui'
import { CODEC_NAMES, autoRate, even, isCodec, isSoundCodec, sizeFor, type Picked } from '@/editor/export/fileOptions'
import { ExportCancelled, type Quality } from '@/editor/export/movie'
import { KeepToggle, keepExport } from '@/features/assets/keep'
import { getAsset } from '@/services/assets'
import { room } from '@/services/storage'
import type { ExportRecord } from '@/types'
import { Credits } from '@/features/discover/Credits'
import { logActivity, patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { downloadBlob, errorMessage, formatBytes, formatTime, safeFileName, timeAgo, uid } from '@/utils'
import { able } from './able'
import { Section } from './fields'
import { placesIn } from './places'
import type { Format } from './render'
import { isSound } from './soundOnly'
import { getPlayer, useVideo } from './store'
import { cuesOf, subtitleTracks, writeSubtitles, type SubtitleFormat } from './subtitles'
import { duration } from './timeline'
import { beginExport, cutOff, type Asked } from './unfinished'

interface Job { title: string; fraction: number; label: string; stop: AbortController }
/** One export runs at a time. It lives here rather than in the window, so editing can go on meanwhile. */
export const useExport = create<{ job: Job | null; error: string | null }>(() => ({ job: null, error: null }))

interface Settings { format: Format; size: number; fps: number; quality: Quality; keep: boolean; codec: Picked<VideoCodec>; sound: Picked<AudioCodec>; /** Megabits per second, or 0 to leave it to the quality. */ rate: number }
/** Earlier downloads that are remembered with a project. */
const KEPT = 10

async function start(s: Settings): Promise<void> {
  if (useExport.getState().job) return
  const { doc, width, height, title, id } = useVideo.getState()
  const stop = new AbortController(), k = s.size / Math.min(width, height)
  const show = (fraction: number, label: string) => { if (useExport.getState().job?.stop === stop) useExport.setState({ job: { title, fraction, label, stop } }) }
  useExport.setState({ job: { title, fraction: 0, label: 'Preparing', stop }, error: null })
  const end = beginExport(id, { ...s }), plain = s.format === 'mp4' || s.format === 'webm'
  void patchDesign(id, { exportSettings: { ...useLibrary.getState().designs.find((d) => d.id === id)?.exportSettings, ...s } })
  try {
    const { exportVideo } = await import('./exportVideo')
    const blob = await exportVideo({ doc, width: width * k, height: height * k, fps: s.fps, format: s.format, quality: s.quality, ...(plain ? { bitrate: s.rate ? s.rate * 1e6 : undefined, codec: s.codec === 'auto' ? undefined : s.codec, soundCodec: s.sound === 'auto' ? undefined : s.sound } : {}), signal: stop.signal, onProgress: show })
    const name = `${safeFileName(title)}.${s.format}`
    downloadBlob(blob, name)
    const kept = s.keep ? await keepExport(blob, name, id) : undefined, seen = isSound(s.format) ? {} : { width: even(width * k), height: even(height * k), fps: s.fps }
    const done: ExportRecord = { id: uid(), at: Date.now(), name, format: s.format, bytes: blob.size, ...seen, ...(kept ? { assetId: kept.id } : {}) }
    void patchDesign(id, { exports: [done, ...(useLibrary.getState().designs.find((d) => d.id === id)?.exports ?? [])].slice(0, KEPT) })
    void logActivity({ id, title }, 'Downloaded')
    toast(`${title} downloaded, ${formatBytes(blob.size)}`, 'success')
    useExport.setState({ job: null })
  } catch (e) {
    const error = e instanceof ExportCancelled ? null : errorMessage(e)
    if (error) report('export', e)
    useExport.setState({ job: null, error })
    toast(error ?? 'Export cancelled', error ? 'error' : 'info')
  } finally { end() }
}
/** Offers a download again that ended because the page was closed. */
export async function offerAgain(id: string): Promise<void> {
  const s = await cutOff(id)
  if (!s || useVideo.getState().id !== id) return
  toast('The last download stopped when this page was closed', 'info', { label: 'Start again', run: () => void start(settings(s)) }, true)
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

/** Settings from an earlier time, with something sensible wherever they no longer fit. */
function settings(saved: Asked | undefined, edge = Math.min(useVideo.getState().width, useVideo.getState().height)): Settings {
  const format = ALL.some((f) => f.value === saved?.format) ? (saved!.format as Format) : 'mp4', rate = Number(saved?.rate)
  return {
    format, size: nearest(EDGES[format], Number(saved?.size) || (format === 'gif' ? 360 : edge)), fps: nearest(RATES[format], Number(saved?.fps) || (format === 'gif' ? 15 : 30)), quality: ['small', 'good', 'best'].includes(String(saved?.quality)) ? (saved!.quality as Quality) : 'good', keep: saved?.keep === true,
    codec: isCodec(saved?.codec) ? saved.codec : 'auto', sound: isSoundCodec(saved?.sound) ? saved.sound : 'auto', rate: BITS.includes(rate) ? rate : 0,
  }
}
/** Megabits per second people can choose from. */
const BITS = [1, 2, 4, 6, 8, 12, 16, 24, 35, 50, 80]

function Earlier({ list }: { list: ExportRecord[] }) {
  const assets = useLibrary((s) => s.assets), held = (r: ExportRecord) => !!r.assetId && assets.some((a) => a.id === r.assetId && !a.trashedAt)
  const again = async (r: ExportRecord) => { const a = await getAsset(r.assetId!); if (a) downloadBlob(a.blob, r.name); else toast('That copy is not on this computer any more', 'error') }
  return (
    <Section title="Earlier downloads">
      <ul className="space-y-1" aria-label="Earlier downloads">{list.map((r) => <li key={r.id} className="flex items-center gap-3 text-[13px]">
        <span className="min-w-0 flex-1"><span className="block truncate">{r.name}</span><span className="block text-xs text-soft">{[r.width && `${r.width} × ${r.height}`, formatBytes(r.bytes), timeAgo(r.at)].filter(Boolean).join(', ')}</span></span>
        {held(r) ? <IconButton icon={Download} label={`Download ${r.name} again`} onClick={() => void again(r)} /> : <span className="text-xs text-soft">No copy kept</span>}
      </li>)}</ul>
    </Section>
  )
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { doc, width, height, id } = useVideo()
  const { job, error } = useExport()
  const edge = Math.min(width, height), long = duration(doc)
  const saved = useLibrary((s) => s.designs.find((d) => d.id === id)?.exportSettings)
  const earlier = useLibrary((x) => x.designs.find((d) => d.id === id)?.exports)
  const [s, set] = useState<Settings>(() => settings(saved, edge))
  useEffect(() => { getPlayer()?.pause(); useExport.setState({ error: null }) }, [])
  // The window closes by itself once the file is ready.
  const [began, setBegan] = useState(!!job)
  useEffect(() => { if (job) setBegan(true); else if (began) { setBegan(false); if (!useExport.getState().error) onClose() } }, [job, began, onClose])
  const pick = (format: Format) => set({ ...s, format, size: format === 'gif' ? 360 : nearest(EDGES[format], Math.max(s.size, edge)), fps: format === 'gif' ? 15 : s.format === 'gif' ? 30 : s.fps })
  const [words, setWords] = useState(false), kind: Kind = words ? 'subtitles' : isSound(s.format) ? 'sound' : 'video', sets = subtitleTracks(doc), [which, setWhich] = useState(''), chosen = sets.find((t) => t.id === which), cues = cuesOf(doc, chosen?.id), note = ALL.find((f) => f.value === s.format)!
  const toKind = (k: Kind) => { setWords(k === 'subtitles'); if (k === 'video' && isSound(s.format)) set({ ...s, format: 'mp4', size: nearest(EDGES.mp4, edge), fps: 30 }); if (k === 'sound' && !isSound(s.format)) set({ ...s, format: 'm4a' }) }
  const save = (f: SubtitleFormat) => { const { title } = useVideo.getState(); downloadBlob(new Blob([writeSubtitles(cues, f)], { type: f === 'vtt' ? 'text/vtt' : 'application/x-subrip' }), `${safeFileName(chosen ? `${title} ${chosen.name}` : title)}.${f}`); void logActivity({ id, title }, 'Downloaded') }
  // Only what this computer can really make is offered. Until that is known, the sizes it almost certainly can.
  const box = s.format === 'mp4' || s.format === 'webm' ? s.format : null, [fit, setFit] = useState<Record<string, number[]>>({}), [kinds, setKinds] = useState<VideoCodec[] | null>(null), [heard, setHeard] = useState<AudioCodec[]>([])
  useEffect(() => {
    if (!box) return
    let on = true
    void able(box, EDGES[box].map((x) => [(width * x) / edge, (height * x) / edge, 30])).then((a) => { if (on) { setFit((f) => ({ ...f, [box]: EDGES[box].filter((_, i) => a.video[i].length) })); setHeard(a.sound) } })
    return () => { on = false }
  }, [box, width, height, edge])
  useEffect(() => {
    if (!box) return
    let on = true
    setKinds(null)
    void able(box, [[(width * s.size) / edge, (height * s.size) / edge, s.fps, s.rate ? s.rate * 1e6 : undefined]]).then((a) => on && setKinds(a.video[0]))
    return () => { on = false }
  }, [box, width, height, edge, s.size, s.fps, s.rate])
  const sizes = (box && fit[box]) || EDGES[s.format].filter((x) => x <= Math.max(edge, 1080))
  const codec = s.codec !== 'auto' && kinds && !kinds.includes(s.codec) ? 'auto' : s.codec, sound = s.sound !== 'auto' && !heard.includes(s.sound) ? 'auto' : s.sound
  const made = codec === 'auto' ? kinds?.[0] : codec, w = even((width * s.size) / edge), h = even((height * s.size) / edge)
  const bits = s.rate ? s.rate * 1e6 : made && autoRate(made, w, h, s.quality), bytes = box && bits ? sizeFor(bits, 160_000, long) : 0
  const [free, setFree] = useState<number>(), waiting = placesIn(useVideo((x) => x.doc)).length
  useEffect(() => { void room().then((r) => setFree(r?.free)) }, [])
  return (
    <Modal title="Download video" width={460} onClose={onClose} footer={job
      ? <div className="flex w-full items-center gap-3"><div className="min-w-0 flex-1"><Bar f={job.fraction} /><p className="mt-1 truncate text-xs text-soft">{job.label}</p></div><Button onClick={cancelExport}>Cancel</Button><Button variant="soft" onClick={onClose}>Keep editing</Button></div>
      : kind === 'subtitles' ? <><Button icon={Download} disabled={!cues.length} onClick={() => save('vtt')}>Download VTT</Button><Button variant="primary" icon={Download} disabled={!cues.length} onClick={() => save('srt')}>Download SRT</Button></>
      : <Button variant="primary" icon={Download} disabled={!long || (!!box && kinds?.length === 0)} onClick={() => void start({ ...s, codec, sound })}>Download {note.label}</Button>}>
      <fieldset disabled={!!job} className="min-w-0 space-y-4 disabled:opacity-60">
        <Segmented label="What to download" value={kind} onChange={toKind} options={[{ value: 'video', label: 'Video' }, { value: 'sound', label: 'Sound only' }, { value: 'subtitles', label: 'Subtitles' }]} />
        {kind === 'subtitles' && sets.length > 1 && <Row label="Which ones"><select aria-label="Which subtitles" className="field sm:w-52" value={chosen?.id ?? ''} onChange={(e) => setWhich(e.target.value)}><option value="">All that are shown</option>{sets.map((t) => <option key={t.id} value={t.id}>{t.name}{t.hidden ? ' (hidden)' : ''}</option>)}</select></Row>}
        {kind === 'subtitles' ? <p className="flex gap-2 text-[13px] text-soft"><Captions size={16} className="mt-0.5 shrink-0" />{cues.length ? `${cues.length} ${cues.length === 1 ? 'subtitle' : 'subtitles'}. SRT works almost everywhere, VTT is made for web pages. In the video itself they are part of the picture.` : 'There are no subtitles yet. Add them under Text, or import a file there.'}</p> : <>
        <div><Segmented label="Format" value={s.format} onChange={pick} options={kind === 'sound' ? SOUNDS : FORMATS} /><p className="mt-1.5 text-xs text-soft">{note.note}</p></div>
        {kind === 'video' && <><Row label="Resolution"><select aria-label="Resolution" className="field sm:w-52" value={s.size} onChange={(e) => set({ ...s, size: Number(e.target.value) })}>{sizes.map((x) => <option key={x} value={x}>{x}p, {even((width * x) / edge)} × {even((height * x) / edge)}</option>)}</select></Row>
        {s.size > edge && <p className="text-xs text-soft">Larger than the video itself, which is {edge}p. Text and shapes get sharper, footage does not.</p>}
        <Row label="Frames per second"><Segmented label="Frames per second" value={String(s.fps)} onChange={(v) => set({ ...s, fps: Number(v) })} options={RATES[s.format].map((r) => ({ value: String(r), label: String(r) }))} /></Row></>}
        {s.format !== 'wav' && <Row label="Quality"><Segmented label="Quality" value={s.quality} onChange={(quality) => set({ ...s, quality })} options={[{ value: 'small', label: 'Small file' }, { value: 'good', label: 'Good' }, { value: 'best', label: 'Best' }]} /></Row>}
        {box && kind === 'video' && <Section title="More settings" mark={codec !== 'auto' || sound !== 'auto' || !!s.rate}>
          <div><Row label="Video codec"><select aria-label="Video codec" className="field sm:w-52" value={codec} disabled={!kinds} onChange={(e) => set({ ...s, codec: e.target.value as Settings['codec'] })}><option value="auto">Automatic{made && codec === 'auto' ? `, ${CODEC_NAMES[made].name}` : ''}</option>{kinds?.map((c) => <option key={c} value={c}>{CODEC_NAMES[c].name}</option>)}</select></Row>{made && <p className="mt-1.5 text-xs text-soft">{CODEC_NAMES[made].note}</p>}</div>
          <div><Row label="Bitrate"><select aria-label="Bitrate" className="field sm:w-52" value={s.rate} onChange={(e) => set({ ...s, rate: Number(e.target.value) })}><option value={0}>Automatic{!s.rate && bits ? `, ${(bits / 1e6).toFixed(1)} Mbps` : ''}</option>{BITS.map((b) => <option key={b} value={b}>{b} Mbps</option>)}</select></Row>{!!s.rate && <p className="mt-1.5 text-xs text-soft">The quality above now only counts for the sound.</p>}</div>
          {heard.length > 1 && <Row label="Sound codec"><select aria-label="Sound codec" className="field sm:w-52" value={sound} onChange={(e) => set({ ...s, sound: e.target.value as Settings['sound'] })}><option value="auto">Automatic, {CODEC_NAMES[heard[0]].name}</option>{heard.map((c) => <option key={c} value={c}>{CODEC_NAMES[c].name}</option>)}</select></Row>}
        </Section>}
        {!!earlier?.length && <Earlier list={earlier} />}
        {box && kinds?.length === 0 && <p role="alert" className="flex gap-2 rounded-lg bg-warn-tint p-3 text-[13px] text-warn"><CircleAlert size={16} className="mt-0.5 shrink-0" />This browser cannot make a {note.label} file of this size. Choose a smaller resolution or another format.</p>}
        {kind === 'video' && waiting > 0 && <p role="status" className="flex gap-2 rounded-lg bg-warn-tint p-3 text-[13px] text-warn"><CircleAlert size={16} className="mt-0.5 shrink-0" />{waiting === 1 ? '1 place still waits for your video or picture. It will be' : `${waiting} places still wait for your video or picture. They will be`} a plain colour.</p>}
        {free !== undefined && bytes > free && <p role="alert" className="flex gap-2 rounded-lg bg-warn-tint p-3 text-[13px] text-warn"><CircleAlert size={16} className="mt-0.5 shrink-0" />This may need up to {formatBytes(bytes)}, and your browser says about {formatBytes(free)} is free.</p>}
        <KeepToggle on={s.keep} onChange={(keep) => set({ ...s, keep })} />
        <Credits work={useVideo.getState().doc} />
        {error && <p role="alert" className="flex gap-2 rounded-lg bg-danger/10 p-3 text-[13px] text-danger"><CircleAlert size={16} className="mt-0.5 shrink-0" />{error}</p>}
        <p className="text-[13px] text-soft">{long ? `${formatTime(long)} long${kind === 'video' && bytes ? `, up to about ${formatBytes(bytes)}` : ''}. ` : 'Add a clip, text or audio first. '}The {kind === 'sound' ? 'file' : 'video'} is made on this computer, so keep this tab open until it finishes. You can go on editing.{s.format === 'gif' && long > 15 ? ' A GIF this long will be a large file.' : ''}</p></>}
      </fieldset>
    </Modal>
  )
}
