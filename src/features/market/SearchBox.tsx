import { Clock, Search, TrendingUp, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { withSearch } from '@/features/discover/memory'
import type { PastSearch } from '@/features/discover/saved'
import { Avatar } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { cx } from '@/utils'
import { Picture } from './parts'
import type { Hints } from './types'

/** What somebody searched for stays in this browser. */
export const useSearches = create<{ list: PastSearch[] }>()(persist(() => ({ list: [] as PastSearch[] }), { name: 'canvio-market', version: 1 }))
export const noteSearch = (q: string): void => { useSearches.setState((s) => ({ list: withSearch(s.list, q) })) }

type Row = { key: string; group: string; label: string; icon: React.ReactNode; run: () => void; forget?: () => void }
export function SearchBox({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const id = useId(), go = useNavigate(), past = useSearches((s) => s.list), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState(value), [open, setOpen] = useState(false), [at, setAt] = useState(-1), [hints, setHints] = useState<{ q: string; d: Hints }>()
  useEffect(() => setQ(value), [value])
  const word = q.trim()
  useEffect(() => {
    if (!open) return
    const stop = new AbortController(), t = setTimeout(() => void api<Hints>('GET', `/market/suggest?q=${encodeURIComponent(word)}`, undefined, { signal: stop.signal }).then((d) => setHints({ q: word, d }), () => undefined), word ? 150 : 0)
    return () => { clearTimeout(t); stop.abort() }
  }, [word, open])
  useEffect(() => { const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }; addEventListener('pointerdown', away); return () => removeEventListener('pointerdown', away) }, [])
  const search = (s: string) => { const clean = s.trim(); setOpen(false); setAt(-1); setQ(clean); if (clean) noteSearch(clean); onSearch(clean) }
  const rows = useMemo((): Row[] => {
    const d = hints?.d, out: Row[] = []
    const find = (label: string, group: string, icon: React.ReactNode, forget?: () => void) => out.push({ key: `${group}-${label}`, group, label, icon, run: () => search(label), forget })
    for (const s of past.filter((p) => !word || p.q.toLowerCase().startsWith(word.toLowerCase())).slice(0, word ? 2 : 6)) find(s.q, 'Recent searches', <Clock size={14} />, () => useSearches.setState((x) => ({ list: x.list.filter((y) => y.q !== s.q) })))
    if (!d) return out
    for (const w of d.words) if (!out.some((r) => r.label === w)) find(w, word ? 'Suggestions' : 'Popular searches', word ? <Search size={14} /> : <TrendingUp size={14} />)
    for (const c of d.categories) out.push({ key: c.id, group: 'Categories', label: c.name, icon: <Search size={14} />, run: () => { setOpen(false); void go(`/market?category=${c.id}`) } })
    for (const c of d.creators) out.push({ key: c.id, group: 'Creators', label: c.name, icon: <Avatar person={c} size={18} />, run: () => { setOpen(false); void go(`/market/creator/${c.username}`) } })
    for (const i of d.items) out.push({ key: i.id, group: 'Resources', label: i.name, icon: <span className="size-7 overflow-hidden rounded bg-ground"><Picture pic={i.pic} name="" fill /></span>, run: () => { setOpen(false); void go(`/market/item/${i.id}`) } })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hints, past, word])
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (rows.length) setAt((n) => (e.key === 'ArrowDown' ? (n + 1) % rows.length : n <= 0 ? rows.length - 1 : n - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && rows[at]) rows[at].run(); else search(q) } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); setAt(-1) }
  }
  return (
    <div ref={box} className="relative w-full max-w-xl" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <button type="button" aria-label="Search" onClick={() => search(q)} className="absolute left-1 top-1 grid size-8 place-items-center rounded-lg text-soft hover:text-ink"><Search size={15} /></button>
      <input ref={input} role="combobox" aria-label="Search the marketplace" aria-expanded={open && rows.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && rows[at] ? `${id}-${at}` : undefined} autoComplete="off" maxLength={80}
        placeholder="Search templates, graphics, photos and creators" className="field h-10 !pl-9 !pr-9" value={q} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(-1) }} onKeyDown={keys} />
      {q && <button type="button" aria-label="Clear the search" onClick={() => { setQ(''); if (value) onSearch(''); input.current?.focus() }} className="absolute right-1 top-1 grid size-8 place-items-center rounded-lg text-soft hover:text-ink"><X size={15} /></button>}
      {open && rows.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 rounded-xl border border-line bg-raise p-1.5 shadow-pop">
          <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" className="thin-scroll max-h-[min(420px,60dvh)] overflow-y-auto">{rows.map((r, n) => (
            <li key={r.key} role="presentation">{rows[n - 1]?.group !== r.group && <p className="px-2.5 pb-1 pt-2 text-xs text-soft">{r.group}</p>}
              <div className={cx('flex items-center rounded-lg', n === at ? 'bg-brand-tint' : 'hover:bg-ground')}>
                <button id={`${id}-${n}`} type="button" role="option" aria-selected={n === at} tabIndex={-1} onClick={r.run} className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px]"><span aria-hidden className="grid size-5 shrink-0 place-items-center text-soft">{r.icon}</span><span className="truncate">{r.label}</span></button>
                {r.forget && <button type="button" aria-label={`Forget ${r.label}`} onClick={r.forget} className="mr-1 grid size-7 place-items-center rounded-full text-soft hover:bg-card hover:text-ink"><X size={13} /></button>}
              </div></li>))}</ul>
          {!word && past.length > 0 && <button type="button" onClick={() => useSearches.setState({ list: [] })} className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-soft hover:bg-ground hover:text-ink">Clear recent searches</button>}
        </div>
      )}
    </div>
  )
}
