import { Globe, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Spinner, Toggle } from '@/components/ui'
import { editorOrNull } from '@/editor/canvas/EditorController'
import { REVIEW } from '@/features/email/reviewState'
import { Notice } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { useEditor } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { DesignMeta } from '@/types'
import { cx, errorMessage } from '@/utils'
import { openEnds, questionsIn } from './ask'
import { blockOf } from './links'
import { DEFAULTS, publish, stampNow, wishesOf, type PlayCard, type Wishes } from './online'
import { PageToggles, PublishWindow, There, Who, passwordReady, same, wishBody } from './pageParts'

const KEEP: [number, string][] = [[30, '30 days'], [90, '90 days'], [180, '180 days'], [365, 'A year'], [0, 'Until I delete them']]
const dayOf = (at: number) => { const x = new Date(at); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }

function Settings({ p, d, set }: { p: PlayCard | null; d: DesignMeta; set: (p: PlayCard) => void }) {
  const { pages, title, base } = useEditor(), had = p ? wishesOf(p) : DEFAULTS, [w, setW] = useState<Wishes>(had), [doing, setDoing] = useState(''), [bad, setBad] = useState(''), stop = useRef<AbortController | null>(null), stamp = useMemo(() => stampNow(), [p]) // eslint-disable-line react-hooks/exhaustive-deps
  const put = (x: Partial<Wishes>) => { setW((o) => ({ ...o, ...x })); setBad('') }, asks = questionsIn(pages).length, ends = pages.some((x) => x.objects.some((o) => blockOf(o)?.kind === 'finish')), open = openEnds(pages).length
  const state = useLibrary((s) => s.designs.find((x) => x.id === d.id)?.online?.review) ?? 'none'
  const changed = !p || p.stamp !== stamp, dirty = !same(w, had)
  useEffect(() => () => stop.current?.abort(), [])
  const ready = (): boolean => { if (passwordReady(p, w)) return true; setBad('Choose a password first.'); return false }
  const body = () => wishBody(w)
  const send = async () => {
    if (!ready()) return
    const c = new AbortController(); stop.current = c; setBad(''); setDoing('Preparing the pages')
    try {
      const r = await publish(d.id, body(), setDoing, c.signal)
      set(r.play); setW(wishesOf(r.play))
      if (r.missing.length) toast(`Published, but missing from your library: ${r.missing.join(', ')}`, 'error'); else toast(p?.live ? 'Your changes are on the page' : 'Your page is online', 'success')
    } catch (e) { if (!c.signal.aborted) setBad(errorMessage(e)) } finally { setDoing('') }
  }
  const save = async () => {
    if (!ready()) return
    setDoing('Saving')
    try { const r = (await api<{ play: PlayCard }>('PATCH', `/projects/${d.id}/play`, body())).play; set(r); setW(wishesOf(r)); toast('Saved', 'success') } catch (e) { setBad(errorMessage(e)) } finally { setDoing('') }
  }
  return (
    <>
      {p && <There p={p} d={d} title={title} ratio={`${base.width}/${base.height}`} set={set} />}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-soft"><span className={cx('rounded-full px-2.5 py-0.5 font-medium', REVIEW[state].tone)}>{REVIEW[state].name}</span><button type="button" className="rounded font-medium text-brand-deep hover:underline" onClick={() => useEditor.setState({ dialog: 'review' })}>{state === 'none' ? 'Ask someone to look first' : 'Open the review'}</button></p>
      <fieldset disabled={!!doing} className="space-y-6">
        <Who {...{ p, w, put }} />
        {asks > 0 && <section><h3 className="mb-2 font-medium">Answers</h3><div className="space-y-3">
          <Toggle label="Collect answers" hint="They arrive in Results. When this is off, people can still answer and see their score." checked={w.collect} onChange={(collect) => put({ collect })} />
          {w.collect && <>
            {!ends && <p role="status" className="flex gap-2 rounded-xl bg-warn-tint p-3 text-[13px] text-warn"><TriangleAlert size={15} className="mt-0.5 shrink-0" />Nobody can send their answers yet. Add Finish and result from the Interact panel, usually on the last page.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[13px]"><span className="mb-1 block font-medium">Delete answers after</span><select className="field h-9" value={w.keepDays} onChange={(e) => put({ keepDays: Number(e.target.value) })}>{KEEP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="text-[13px]"><span className="mb-1 block font-medium">Last day to answer</span><input type="date" className="field h-9" value={w.closesAt ? dayOf(w.closesAt) : ''} onChange={(e) => put({ closesAt: e.target.value ? new Date(`${e.target.value}T23:59:59`).getTime() : null })} /></label>
            </div>
            <label className="block text-[13px]"><span className="mb-1 block font-medium">What you use the answers for</span><textarea rows={2} maxLength={1000} className="field h-auto py-2" placeholder="For example: to plan the food for our open day" value={w.notice} onChange={(e) => put({ notice: e.target.value })} /><span className="mt-1 block text-xs text-soft">People read this before they send.</span></label>
            <Toggle label="Ask people to agree first" hint="Answers are only kept after they tick a box." checked={w.agree} onChange={(agree) => put({ agree })} />
          </>}
        </div></section>}
        <section><h3 className="mb-2 font-medium">Page</h3><div className="space-y-3">
          <PageToggles {...{ w, put }} />
        </div></section>
      </fieldset>
      {open > 0 && <p className="text-[13px] text-warn">{open === 1 ? 'One interaction is not finished and will do nothing.' : `${open} interactions are not finished and will do nothing.`} Preview shows you which page they are on.</p>}
      {bad && <Notice tone="error">{bad}</Notice>}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-card px-5 py-3">
        {doing ? <><span role="status" className="mr-auto flex items-center gap-2 text-[13px] text-soft"><Spinner />{doing}</span>{stop.current && <Button onClick={() => stop.current?.abort()}>Cancel</Button>}</> : p && <span className="mr-auto text-[13px] text-soft">{changed ? 'The project has changed since you published it.' : dirty ? 'Your settings are not saved yet.' : 'The page shows the latest version.'}</span>}
        {p && dirty && <Button variant={changed ? 'outline' : 'primary'} disabled={!!doing} onClick={() => void save()}>Save settings</Button>}
        {(!p || changed || !dirty) && <Button variant={!p || changed ? 'primary' : 'outline'} icon={Globe} disabled={!!doing} onClick={() => void send()}>{!p ? 'Publish' : changed ? 'Publish changes' : 'Publish again'}</Button>}
      </div>
    </>
  )
}

export default function PublishDialog({ designId, onClose }: { designId: string; onClose: () => void }) {
  return (
    <PublishWindow designId={designId} onClose={onClose} before={() => editorOrNull()?.flush()} title="Give your project a page of its own"
      hint="With an account you can publish it at its own address, choose who may open it, and collect answers." without="You can still download the project as a web page from Preview.">
      {(p, d, set) => <Settings p={p} d={d} set={set} />}
    </PublishWindow>
  )
}
