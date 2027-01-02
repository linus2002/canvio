import { Captions, Globe, ListVideo } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Spinner, Toggle } from '@/components/ui'
import { ExportCancelled } from '@/editor/export/movie'
import { api } from '@/services/workspace/api'
import { DEFAULTS, wishesOf, type PlayCard, type Wishes } from '@/features/interactive/page'
import { PageToggles, PublishWindow, There, Who, passwordReady, same, wishBody } from '@/features/interactive/pageParts'
import { Notice } from '@/features/online/parts'
import { report } from '@/services/problems'
import { askConfirm, toast } from '@/stores/ui'
import type { DesignMeta } from '@/types'
import { errorMessage, formatTime } from '@/utils'
import { partsOf, publishVideo, rateFor, sizeOf, videoStamp, withoutWords, type VideoWishes } from './publishVideo'
import { getPlayer, saveVideoNow, useVideo } from './store'
import { cuesOf } from './subtitles'
import { duration } from './timeline'

const SIZES = [1080, 720, 480]

/** The picture people see before they press play. */
function Poster({ still, seconds, onStill }: { still: number; seconds: number; onStill: (t: number) => void }) {
  const { doc, width, height } = useVideo(), [url, setUrl] = useState(''), [bad, setBad] = useState(false)
  useEffect(() => {
    let live = true
    const wait = setTimeout(() => void import('./exportVideo').then(({ pictureAt }) => { const k = 480 / Math.max(width, height); return pictureAt(withoutWords(doc), width * k, height * k, still) }).then((c) => { if (live) { setUrl(c.toDataURL('image/jpeg', 0.8)); setBad(false) } }, () => live && setBad(true)), 250)
    return () => { live = false; clearTimeout(wait) }
  }, [doc, width, height, still])
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="grid h-[90px] w-40 shrink-0 place-items-center overflow-hidden rounded-lg bg-shade text-white">{url ? <img src={url} alt="The picture before the video plays" className="max-h-full max-w-full" /> : bad ? <span className="px-2 text-center text-xs">No picture here</span> : <Spinner />}</div>
      <label className="min-w-44 flex-1 text-[13px]"><span className="mb-1.5 flex justify-between"><span className="font-medium">Picture before it plays</span><span className="tabular-nums text-soft">{formatTime(still)}</span></span>
        <input type="range" className="w-full" min={0} max={Math.max(0.1, seconds - 0.05)} step={0.1} value={still} onChange={(e) => onStill(Number(e.target.value))} /></label>
    </div>
  )
}

function Settings({ p, d, set, busy }: { p: PlayCard | null; d: DesignMeta; set: (p: PlayCard) => void; busy: React.RefObject<boolean> }) {
  const { doc, title, width, height } = useVideo(), film = p?.film, seconds = duration(doc), edge = Math.min(width, height)
  const sizes = useMemo(() => { const all = SIZES.filter((x) => x <= Math.max(edge, 480)); return all.length ? all : [480] }, [edge])
  const had = p ? wishesOf(p) : { ...DEFAULTS, collect: false }, [w, setW] = useState<Wishes>(had), [bad, setBad] = useState(''), [doing, setDoing] = useState<{ text: string; share?: number } | null>(null), stop = useRef<AbortController | null>(null)
  const first = useMemo<VideoWishes>(() => ({
    about: film?.about ?? '', download: film?.download ?? false, still: Math.min(film?.still ?? Math.min(1, seconds / 2), Math.max(0, seconds - 0.05)),
    size: (film && sizes.find((x) => x === Math.min(film.w, film.h))) ?? sizes.find((x) => rateFor(...sizeOf({ width, height }, x), seconds)) ?? sizes.at(-1)!,
  }), [film]) // eslint-disable-line react-hooks/exhaustive-deps
  const [x, setX] = useState(first), more = (v: Partial<VideoWishes>) => { setX((o) => ({ ...o, ...v })); setBad('') }, put = (v: Partial<Wishes>) => { setW((o) => ({ ...o, ...v })); setBad('') }
  const words = useMemo(() => cuesOf(doc).length, [doc]), parts = useMemo(() => partsOf(doc).length, [doc]), stamp = useMemo(() => videoStamp({ id: d.id, title, doc, width, height }, x.size), [d.id, title, doc, width, height, x.size])
  const again = !film?.hash || p?.stamp?.slice(0, 8) !== stamp.slice(0, 8), other = p?.stamp?.slice(8) !== stamp.slice(8), page = !!film && (film.about !== x.about.trim() || film.download !== x.download || Math.abs(film.still - x.still) > 0.01), dirty = !same(w, had)
  const long = !rateFor(...sizeOf({ width, height }, x.size), seconds)
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => { getPlayer()?.pause() }, [])
  const ready = () => { if (passwordReady(p, w)) return true; setBad('Choose a password first.'); return false }
  const run = async (work: (signal: AbortSignal) => Promise<PlayCard>, done: string) => {
    if (!ready()) return
    const c = new AbortController(); stop.current = c; busy.current = true; setBad(''); setDoing({ text: 'Preparing' })
    try { const r = await work(c.signal); set(r); setW(wishesOf(r)); if (r.film) setX((o) => ({ ...o, about: r.film!.about, still: r.film!.still })); toast(done, 'success') } catch (e) {
      if (!c.signal.aborted && !(e instanceof ExportCancelled)) { report('export', e); setBad(errorMessage(e)) }
    } finally { busy.current = false; setDoing(null) }
  }
  const send = (keep: boolean) => run(async (signal) => {
    await saveVideoNow()
    const v = useVideo.getState()
    return publishVideo({ id: d.id, title: v.title, doc: v.doc, width: v.width, height: v.height }, { ...x, about: x.about.trim() }, p, wishBody(w), keep, (text, share) => setDoing({ text, share }), signal)
  }, keep ? 'Saved' : p?.live ? 'Your changes are on the page' : 'Your page is online')
  const save = () => (page ? send(true) : run(async () => (await api<{ play: PlayCard }>('PATCH', `/projects/${d.id}/play`, wishBody(w))).play, 'Saved'))
  const changed = again || other
  return (
    <>
      {p && <There p={p} d={d} title={title} ratio={`${film?.w ?? width}/${film?.h ?? height}`} set={set} />}
      <fieldset disabled={!!doing} className="min-w-0 space-y-6">
        <section className="space-y-4">
          <Poster still={x.still} seconds={seconds} onStill={(still) => more({ still })} />
          <label className="block text-[13px]"><span className="mb-1 block font-medium">Description</span><textarea rows={3} maxLength={5000} className="field h-auto py-2" placeholder="What people will see or learn" value={x.about} onChange={(e) => more({ about: e.target.value })} /></label>
          <label className="flex flex-wrap items-center justify-between gap-3 text-[13px]"><span><span className="block font-medium">Size</span><span className="text-soft">{formatTime(seconds)} long</span></span><select className="field w-auto" value={x.size} onChange={(e) => more({ size: Number(e.target.value) })}>{sizes.map((s) => <option key={s} value={s}>{s}p, {sizeOf({ width, height }, s).join(' × ')}</option>)}</select></label>
          {(words > 0 || parts > 0) && <ul className="space-y-1.5 rounded-xl bg-ground p-3 text-[13px] text-soft">
            {words > 0 && <li className="flex gap-2"><Captions size={15} className="mt-0.5 shrink-0" />{words} {words === 1 ? 'subtitle' : 'subtitles'}, which viewers can switch on and off. They show in the player's own style.</li>}
            {parts > 0 && <li className="flex gap-2"><ListVideo size={15} className="mt-0.5 shrink-0" />{parts} parts that viewers can jump to, one for each slide.</li>}</ul>}
        </section>
        <Who {...{ p, w, put }} />
        <section><h3 className="mb-2 font-medium">Page</h3><div className="space-y-3">
          <Toggle label="Let people download the video" hint="Without this there is no download button, but anyone who can watch a video can also record it." checked={x.download} onChange={(download) => more({ download })} />
          <PageToggles {...{ w, put }} />
        </div></section>
      </fieldset>
      {!seconds ? <Notice>Add a clip, text or audio before you publish.</Notice> : long && again && <Notice>This video is too long for a page at this size. {x.size > sizes.at(-1)! ? 'Choose a smaller size, or cut it into parts.' : 'Cut it into parts, or download it instead.'}</Notice>}
      {bad && <Notice tone="error">{bad}</Notice>}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-card px-5 py-3">
        {doing ? <><div className="min-w-0 flex-1"><p role="status" className="flex items-center gap-2 text-[13px] text-soft"><Spinner /><span className="truncate">{doing.text}</span></p>{doing.share !== undefined && <div role="progressbar" aria-label="Making the video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(doing.share * 100)} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="brand-gradient h-full" style={{ width: `${doing.share * 100}%` }} /></div>}</div><Button onClick={() => stop.current?.abort()}>Cancel</Button></>
          : <>{p ? <span className="mr-auto text-[13px] text-soft">{changed ? 'The video has changed since you published it.' : page || dirty ? 'Your settings are not saved yet.' : p.live ? 'The page shows the latest version.' : 'Nobody can open the page now.'}</span> : <span className="mr-auto text-[13px] text-soft">The video is made on this computer first. Keep this window open.</span>}
            {p && (page || dirty) && (p.live || !page) && <Button variant={changed ? 'outline' : 'primary'} onClick={() => void save()}>Save settings</Button>}
            {(!p || changed || (page && !p.live)) && <Button variant="primary" icon={Globe} disabled={!seconds || (long && again)} onClick={() => void send(false)}>{!p ? 'Publish' : 'Publish changes'}</Button>}</>}
      </div>
    </>
  )
}

export default function VideoPublish({ id, onClose }: { id: string; onClose: () => void }) {
  const busy = useRef(false)
  const close = () => { if (!busy.current) return onClose(); void askConfirm({ title: 'Stop publishing?', body: 'The video is not on its page yet.', confirmLabel: 'Stop', danger: true }).then((yes) => { if (yes) onClose() }) }
  return (
    <PublishWindow designId={id} onClose={close} before={saveVideoNow} title="Give your video a page of its own" hint="With an account you can publish it at its own address, choose who may watch it, and see how far people get." without="You can still download the video.">
      {(p, d, set) => <Settings p={p} d={d} set={set} busy={busy} />}
    </PublishWindow>
  )
}
