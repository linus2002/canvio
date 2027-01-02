import { AudioLines, Captions, Download, Eye, EyeOff, FileText, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, IconButton, Menu, MenuItem, NumberField, Spinner } from '@/components/ui'
import { useAiProvider } from '@/features/ai/provider'
import { askText, toast } from '@/stores/ui'
import type { VideoOverlay, VideoTrack } from '@/types'
import { cx, downloadBlob, errorMessage, safeFileName } from '@/utils'
import { usePlayback } from './player'
import { addHeard, addSubtitle, change, deleteRow, getPlayer, importSubtitles, moveSubtitles, newSubtitles, patchOverlay, setRow, useVideo } from './store'
import { cuesOf, subtitleTracks, writeSubtitles, type SubtitleFormat } from './subtitles'
import { MIN_LENGTH } from './timeline'

/** Only offered when a speech service is connected to the server. */
function FromSpeech({ into }: { into?: string }) {
  const ai = useAiProvider(), [busy, setBusy] = useState<{ share: number; stop: AbortController } | null>(null), id = useVideo((s) => s.id)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])
  if (!ai) return <p className="text-xs text-soft">Subtitles from speech need a speech service, which is not connected to this server. You can type them or import a file.</p>
  const run = async () => {
    const c = (stop.current = new AbortController())
    setBusy({ share: 0, stop: c })
    try {
      const { hear } = await import('./speech'), cues = await hear(useVideo.getState().doc, ai, c.signal, (share) => setBusy({ share, stop: c }))
      if (c.signal.aborted || useVideo.getState().id !== id) return
      const n = addHeard(cues, into)
      toast(n ? `${n} ${n === 1 ? 'subtitle' : 'subtitles'} added. Read them through, a service can mishear.` : 'The service heard no speech', n ? 'success' : 'info')
    } catch (e) { if (!c.signal.aborted) toast(errorMessage(e), 'error') } finally { setBusy(null) }
  }
  return busy ? <div className="flex items-center gap-2"><Spinner label={`Listening, ${Math.round(busy.share * 100)}%`} /><Button size="sm" onClick={() => busy.stop.abort()}>Cancel</Button></div>
    : <><Button icon={AudioLines} onClick={() => void run()}>Make from speech</Button><p className="text-xs text-soft">Sends the sound of this video to the speech service of this server.</p></>
}

const now = () => usePlayback.getState().time
function Line({ o, on }: { o: VideoOverlay; on: boolean }) {
  const show = () => { useVideo.setState({ selected: { type: 'overlay', id: o.id } }); const t = now(); if (t < o.start || t >= o.end) getPlayer()?.seek(o.start + 0.01) }
  return (
    <li className={cx('space-y-1.5 rounded-lg border p-2 [content-visibility:auto] [contain-intrinsic-size:auto_104px]', on ? 'border-brand bg-brand-tint' : 'border-line')}>
      <textarea aria-label={`Subtitle at ${o.start.toFixed(1)} s`} rows={2} className="field min-h-0 resize-y text-[13px]" value={o.text} onFocus={show} onChange={(e) => patchOverlay(o.id, { text: e.target.value })} />
      <div className="flex items-center gap-1.5">
        <NumberField hideLabel label="From" suffix="s" className="min-w-0 flex-1" value={o.start} min={0} max={o.end - MIN_LENGTH} onCommit={(start) => patchOverlay(o.id, { start })} />
        <NumberField hideLabel label="Until" suffix="s" className="min-w-0 flex-1" value={o.end} min={o.start + MIN_LENGTH} onCommit={(end) => patchOverlay(o.id, { end })} />
        <IconButton icon={Trash2} size={14} label="Delete this subtitle" onClick={() => { const { doc } = useVideo.getState(); change({ ...doc, overlays: doc.overlays.filter((x) => x.id !== o.id) }, null) }} />
      </div>
    </li>
  )
}

const PAGE = 60
function Lines({ t }: { t: VideoTrack }) {
  const { doc, selected } = useVideo(), [more, setMore] = useState(PAGE), list = doc.overlays.filter((o) => o.track === t.id && o.role === 'subtitle').sort((a, b) => a.start - b.start)
  const save = (f: SubtitleFormat) => downloadBlob(new Blob([writeSubtitles(cuesOf(doc, t.id), f)], { type: f === 'vtt' ? 'text/vtt' : 'application/x-subrip' }), `${safeFileName(`${useVideo.getState().title} ${t.name}`)}.${f}`)
  const shift = async () => {
    const v = await askText({ title: 'Move all subtitles', label: 'Seconds later. Use a minus to move them earlier.', value: '0.5', confirmLabel: 'Move' }), by = parseFloat((v ?? '').replace(',', '.'))
    if (v !== null && Number.isFinite(by) && by) moveSubtitles(t.id, by)
  }
  return (
    <>
      <div className="flex items-center gap-1 text-[13px]">
        <span className="flex-1 text-soft">{list.length} {list.length === 1 ? 'subtitle' : 'subtitles'}</span>
        <IconButton icon={t.hidden ? EyeOff : Eye} size={15} label={t.hidden ? `Show ${t.name}` : `Hide ${t.name}`} onClick={() => setRow(t.id, { hidden: !t.hidden })} />
        <Menu width={200} trigger={({ open, toggle }) => <Button size="sm" variant="ghost" aria-expanded={open} onClick={toggle}>More</Button>}>
          <MenuItem onSelect={() => void askText({ title: 'Rename these subtitles', label: 'Name', value: t.name, confirmLabel: 'Rename' }).then((name) => { if (name) setRow(t.id, { name }) })}>Rename</MenuItem>
          <MenuItem disabled={!list.length || t.locked} onSelect={() => void shift()}>Move all in time</MenuItem>
          <MenuItem icon={Download} disabled={!list.length} onSelect={() => save('srt')}>Download SRT</MenuItem>
          <MenuItem icon={Download} disabled={!list.length} onSelect={() => save('vtt')}>Download VTT</MenuItem>
          <MenuItem icon={Trash2} danger disabled={t.locked} onSelect={() => deleteRow(t.id)}>Delete these subtitles</MenuItem>
        </Menu>
      </div>
      {t.hidden && <p className="text-xs text-soft">Hidden ones are not in the video. You can still download them as a file.</p>}
      <fieldset disabled={t.locked} className="min-w-0 space-y-2 disabled:opacity-60">
        <Button icon={Captions} className="w-full" onClick={() => addSubtitle(t.id)}>Add subtitle</Button>
        {list.length > 0 && <ol aria-label={t.name} className="space-y-2">{list.slice(0, more).map((o) => <Line key={o.id} o={o} on={selected?.id === o.id} />)}</ol>}
        {list.length > more && <Button className="w-full" onClick={() => setMore(more + PAGE)}>Show {Math.min(PAGE, list.length - more)} more</Button>}
      </fieldset>
    </>
  )
}

/** Every set of subtitles has a row of its own, so one video can hold several languages. */
export function Subtitles() {
  const { doc } = useVideo(), file = useRef<HTMLInputElement>(null), [chosen, setChosen] = useState<string | null>(null)
  const sets = subtitleTracks(doc), t = sets.find((x) => x.id === chosen) ?? sets[0]
  const create = async () => { const name = await askText({ title: 'New subtitles', label: 'Name, for example a language', value: '', confirmLabel: 'Create' }); if (name) setChosen(newSubtitles(name)) }
  return (
    <section className="space-y-2">
      {t ? <>
        <div className="flex gap-2"><select aria-label="Subtitles to edit" className="field min-w-0 flex-1" value={t.id} onChange={(e) => setChosen(e.target.value)}>{sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><IconButton icon={Plus} label="New subtitles in another language" onClick={() => void create()} /></div>
        <Lines key={t.id} t={t} />
      </> : <Button icon={Captions} className="w-full" onClick={() => addSubtitle()}>Add subtitle</Button>}
      <div className="grid gap-2"><Button icon={FileText} onClick={() => file.current?.click()}>Import .srt or .vtt</Button><FromSpeech /></div>
      <input ref={file} type="file" hidden accept=".srt,.vtt" data-testid="subtitle-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importSubtitles(f).then((id) => { if (id) setChosen(id) }) }} />
    </section>
  )
}
