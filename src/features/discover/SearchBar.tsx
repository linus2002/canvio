import { CornerDownLeft, History, Lightbulb, Search, Shapes, Tag, TrendingUp, X } from 'lucide-react'
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import type { IconType } from '@/components/ui'
import { cx } from '@/utils'
import { shownNames } from './feed'
import { forgetSearch, forgetSearches, useMemory } from './memory'
import { localItems } from './providers/local'
import { lucideNames } from './providers/lucide'
import { popularWords, serverWords } from './providers/server'
import { clearSearch, runSearch, useDiscover } from './state'
import { ideas, intent, suggest, type Suggestion } from './suggest'

const ICONS: Record<Suggestion['kind'], IconType> = { history: History, word: Search, related: Tag, category: Shapes, correction: CornerDownLeft }
interface Row { text: string; icon: IconType; run: () => void; past?: string; note?: string }

/** The part that was typed is lighter, so the eye goes to what a suggestion adds. */
function Marked({ text, typed }: { text: string; typed: string }) {
  const t = typed.trim().toLowerCase()
  return text.toLowerCase().startsWith(t) && t ? <><span className="text-soft">{text.slice(0, t.length)}</span><span className="font-medium">{text.slice(t.length)}</span></> : <>{text}</>
}

export function SearchBar({ filter, placeholder = 'Search elements' }: { filter?: ReactNode; placeholder?: string }) {
  const q = useDiscover((s) => s.q), history = useMemory((s) => s.searches)
  const [text, setText] = useState(q), [open, setOpen] = useState(false), [at, setAt] = useState(-1), [served, setServed] = useState<string[]>([]), [popular, setPopular] = useState<string[]>([])
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), id = useId()
  useEffect(() => setText(q), [q])
  const typed = useDeferredValue(text.trim())

  useEffect(() => { if (open) void popularWords().then(setPopular) }, [open])
  useEffect(() => {
    if (!open || typed.length < 2) return setServed([])
    const stop = new AbortController(), t = setTimeout(() => void serverWords(typed.split(' ').at(-1)!, stop.signal).then((w) => { if (!stop.signal.aborted) setServed(w) }), 180)
    return () => { clearTimeout(t); stop.abort() }
  }, [typed, open])
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [open])

  const go = (words: string, type?: Suggestion['type']) => { setOpen(false); setAt(-1); setText(words); runSearch(words, type) }
  const groups = useMemo((): { title: string; clear?: boolean; rows: Row[] }[] => {
    const row = (t: string, icon: IconType, extra: Partial<Row> = {}): Row => ({ text: t, icon, run: () => go(t), ...extra })
    if (typed) {
      const names = [...shownNames(), ...localItems().map((f) => f.name), ...lucideNames()]
      return [{ title: 'Suggestions', rows: suggest(typed, { history, names, served }).map((s): Row => { const i = intent(s); return { text: s.text, icon: ICONS[s.kind], run: () => go(i.q, i.type), note: s.kind === 'correction' ? 'Did you mean this?' : undefined } }) }]
    }
    const recent = history.slice(0, 8), used = new Set(recent.map((h) => h.q.toLowerCase())), some = popular.filter((w) => !used.has(w)).slice(0, 6)
    return [
      { title: 'Recent searches', clear: true, rows: recent.map((h) => row(h.q, History, { past: h.q })) },
      // "Popular" is only said of words that people here really searched for.
      some.length ? { title: 'Popular searches', rows: some.map((w) => row(w, TrendingUp)) } : { title: 'Ideas', rows: ideas().filter((w) => !used.has(w)).map((w) => row(w, Lightbulb)) },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, history, served, popular])
  // Words that arrive late must not move the list under a choice made with the arrow keys.
  const [held, setHeld] = useState<typeof groups | null>(null)
  const shown = at >= 0 && held ? held : groups.filter((g) => g.rows.length), rows = shown.flatMap((g) => g.rows)
  const list = open && rows.length > 0, active = list && at >= 0 && at < rows.length ? at : -1
  useEffect(() => { if (active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' }) }, [active, id])

  const key = (e: React.KeyboardEvent) => {
    // Nothing typed here may reach the shortcuts of the editor.
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!list) return setOpen(true); const n = rows.length; setHeld(shown); setAt(e.key === 'ArrowDown' ? (active + 2) % (n + 1) - 1 : (active + n + 1) % (n + 1) - 1) }
    else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) rows[active].run(); else if (text.trim()) go(text); else { clearSearch(); setOpen(false) } }
    else if (e.key === 'Escape') { e.preventDefault(); if (list) { setOpen(false); setAt(-1) } else if (text) { setText(''); clearSearch() } else input.current?.blur() }
    else if (e.key === 'Tab') setOpen(false)
  }

  let n = -1
  return (
    <div ref={box} className="relative" onKeyUp={(e) => e.stopPropagation()}>
      <div role="search" className="flex h-9 items-center rounded-lg border border-field bg-white pl-1 pr-1 focus-within:border-brand focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-brand">
        <button type="button" aria-label="Search" className="grid size-7 shrink-0 place-items-center rounded-lg text-soft hover:bg-ground hover:text-ink" onClick={() => (text.trim() ? go(text) : input.current?.focus())}><Search size={15} /></button>
        <input
          ref={input} type="text" role="combobox" aria-label={placeholder} aria-expanded={list} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined} autoComplete="off" spellCheck={false} maxLength={80}
          placeholder={placeholder} value={active >= 0 ? rows[active].text : text} className="h-full min-w-0 flex-1 bg-transparent px-1 text-[13px] outline-none focus-visible:outline-none placeholder:text-soft/80"
          onChange={(e) => { setText(e.target.value); setAt(-1); setOpen(true) }} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={key}
        />
        {text && <button type="button" aria-label="Clear search" className="grid size-7 shrink-0 place-items-center rounded-lg text-soft hover:bg-ground hover:text-ink" onClick={() => { setText(''); setAt(-1); clearSearch(); input.current?.focus() }}><X size={16} /></button>}
        {filter}
      </div>
      {list && (
        <div id={`${id}-list`} role="listbox" aria-label="Search suggestions" className="thin-scroll absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(420px,60dvh)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-1.5 shadow-pop">
          {shown.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <div className="flex items-center justify-between px-2 pb-0.5 pt-1.5 text-xs text-soft"><span>{g.title}</span>{g.clear && <button type="button" className="rounded px-1 text-brand-deep hover:underline" onClick={() => { setAt(-1); forgetSearches() }}>Clear all</button>}</div>
              {g.rows.map((r) => {
                const i = ++n, Icon = r.icon
                return (
                  <div key={`${g.title}${r.text}`} className={cx('group flex items-center rounded-lg', i === active ? 'bg-brand-tint' : 'hover:bg-ground')}>
                    <div id={`${id}-${i}`} role="option" aria-selected={i === active} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2 py-2 text-[13px]" onPointerMove={() => i !== active && at !== -1 && setAt(-1)} onClick={r.run}>
                      <Icon size={15} className="shrink-0 text-soft" /><span className="truncate"><Marked text={r.text} typed={typed} /></span>{r.note && <span className="ml-auto shrink-0 text-xs text-soft">{r.note}</span>}
                    </div>
                    {r.past && <button type="button" aria-label={`Remove ${r.past} from recent searches`} className="mr-1 grid size-7 shrink-0 place-items-center rounded-md text-soft hover:bg-white hover:text-ink" onClick={() => { setAt(-1); forgetSearch(r.past!) }}><X size={13} /></button>}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
