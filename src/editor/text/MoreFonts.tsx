import { useDeferredValue, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useNear } from '@/hooks'
import { fontInfo } from '@/services/fonts'
import { findFonts, sampleFont, sampleName, takeFont, type OpenFont } from '@/features/discover/fonts'
import { toast } from '@/stores/ui'
import { cx, errorMessage } from '@/utils'

function Row({ f, onUse }: { f: OpenFont; onUse: (family: string) => void }) {
  const [ref, near] = useNear<HTMLLIElement>('0px'), [ready, setReady] = useState(false), [busy, setBusy] = useState(false)
  // Fonts are only fetched for the names that are looked at.
  useEffect(() => { if (!near) return; let live = true; const t = setTimeout(() => void sampleFont(f).then(() => live && setReady(true), () => undefined), 250); return () => { live = false; clearTimeout(t) } }, [near, f])
  const use = async () => { setBusy(true); try { onUse(await takeFont(f)) } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) } }
  return <li ref={ref}><button type="button" aria-label={`Add ${f.family}`} disabled={busy} onClick={() => void use()} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-ground"><span className="truncate text-base" style={ready ? { fontFamily: `"${sampleName(f)}"` } : undefined}>{f.family}</span>{busy ? <Loader2 size={14} className="shrink-0 animate-spin text-brand" /> : <span className="shrink-0 text-[11px] text-soft">{f.variable ? `${f.weights.length} weights` : 'Regular'}</span>}</button></li>
}

/** The open collection, below the fonts that are already here. */
export function MoreFonts({ q, onUse }: { q: string; onUse: (family: string) => void }) {
  const term = useDeferredValue(q.trim()), [list, setList] = useState<OpenFont[]>([]), [total, setTotal] = useState(0), [state, setState] = useState<'busy' | 'ok' | 'off'>('busy'), [turn, setTurn] = useState(0)
  useEffect(() => {
    const stop = new AbortController(); setState('busy')
    const t = setTimeout(() => void findFonts(term, 0, stop.signal).then((r) => { setList(r.items); setTotal(r.total); setState('ok') }, () => { if (!stop.signal.aborted) setState('off') }), term ? 250 : 0)
    return () => { clearTimeout(t); stop.abort() }
  }, [term, turn])
  const more = () => { setState('busy'); void findFonts(term, list.length).then((r) => { setList((l) => [...l, ...r.items.filter((f) => !l.some((x) => x.id === f.id))]); setState('ok') }, () => setState('off')) }
  const shown = list.filter((f) => !fontInfo(f.family))
  return (
    <section aria-label="More fonts" className="border-t border-line p-1.5">
      <h3 className="px-3 pb-1 pt-2 text-xs text-soft">More fonts, from Google Fonts{state === 'ok' && total > 0 && ` (${total})`}</h3>
      <ul className={cx(state === 'busy' && 'opacity-60')}>{shown.map((f) => <Row key={f.id} f={f} onUse={onUse} />)}</ul>
      {state === 'off' && <p role="status" className="px-3 py-2 text-[13px] text-soft">More fonts cannot be reached right now. <button type="button" className="text-brand-deep hover:underline" onClick={() => setTurn((n) => n + 1)}>Try again</button></p>}
      {state === 'ok' && !shown.length && <p className="px-3 py-2 text-[13px] text-soft">Nothing else has that name</p>}
      {state === 'ok' && list.length < total && <button type="button" className="mx-3 my-1 rounded text-[13px] text-brand-deep hover:underline" onClick={more}>Show more fonts</button>}
    </section>
  )
}
