import { Check, SquareFunction, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { IconButton } from '@/components/ui'
import { cx } from '@/utils'
import { boxName, readBox, unquoteName } from './engine/parse'
import { editKey } from './keys'
import { useSession, useSheet, type Session } from './session'
import { cancelEdit, changeText, commit, helpFor, shownRefs, startEdit, takeFunction } from './typing'

/** Goes to a place such as B12, A1:C5 or Budget!B2. */
export function goTo(s: Session, text: string): boolean {
  const cut = text.lastIndexOf('!'), sheet = cut < 0 ? s.get().sheet : s.model.book.sheetId(unquoteName(text.slice(0, cut).trim())), b = readBox(text.slice(cut + 1).trim())
  if (!sheet || !b) return false
  s.open(sheet)
  const v = s.view, box = { r1: b.r1 ?? 0, c1: b.c1 ?? 0, r2: b.r2 ?? v.rowCount - 1, c2: b.c2 ?? v.colCount - 1 }
  if (box.r1 >= v.rowCount || box.c1 >= v.colCount) return false
  s.select(box); s.reveal(box.r1, box.c1)
  return true
}

function NameBox() {
  const s = useSession(), ranges = useSheet((x) => x.ranges), [text, setText] = useState<string | null>(null), b = ranges.at(-1)!, v = s.view
  useSheet((x) => x.tick)
  const m = v.mergeAt(b.r1, b.c1), one = m && m.r2 === b.r2 && m.c2 === b.c2, name = boxName(one ? { ...b, r2: b.r1, c2: b.c1 } : b)
  return (
    <input aria-label="Cell address" className="h-7 w-24 shrink-0 rounded-md border border-transparent bg-ground px-2 text-center text-xs font-medium outline-none hover:border-field focus:border-brand focus:bg-white" value={text ?? name}
      onFocus={(e) => { if (!commit(s)) { s.focus(); return } setText(name); requestAnimationFrame(() => { if (document.activeElement === e.target) e.target.select() }) }} onChange={(e) => setText(e.target.value)} onBlur={() => setText(null)}
      onKeyDown={(e) => { if (e.key === 'Escape') { setText(null); s.focus() } if (e.key === 'Enter') { e.preventDefault(); if (goTo(s, text ?? name)) { setText(null); s.focus() } else setText(name) } }} />
  )
}

/** The formula in colours that match the frames around the cells. */
function Tinted({ s, text }: { s: Session; text: string }) {
  const refs = shownRefs(s), out: ReactNode[] = []
  let at = 0
  refs.forEach((r, i) => { out.push(text.slice(at, r.from), <span key={i} style={{ color: r.color }}>{text.slice(r.from, r.to)}</span>); at = r.to })
  out.push(text.slice(at))
  return <>{out}{'\u200b'}</>
}

export function FormulaBar() {
  const s = useSession(), editing = useSheet((x) => x.editing), active = useSheet((x) => x.active), sheet = useSheet((x) => x.sheet), field = useRef<HTMLTextAreaElement>(null)
  useSheet((x) => x.tick)
  const m = s.view.mergeAt(active.r, active.c), text = editing ? editing.text : s.model.book.input(sheet, m?.r1 ?? active.r, m?.c1 ?? active.c), bar = editing?.in === 'bar'
  useLayoutEffect(() => { const f = field.current; if (bar && f && document.activeElement === f && (f.selectionStart !== editing!.at[0] || f.selectionEnd !== editing!.at[1])) f.setSelectionRange(editing!.at[0], editing!.at[1]) }, [bar, editing])
  const lines = Math.min(5, Math.max(1, text.split('\n').length, bar ? Math.ceil(text.length / 130) : 1))
  return (
    <div className="flex shrink-0 items-start gap-1.5 border-b border-line bg-white px-2 py-1">
      <NameBox />
      {editing ? <><IconButton icon={X} label="Undo typing" tip="none" size={14} className="size-7" onMouseDown={(e) => e.preventDefault()} onClick={() => cancelEdit(s)} /><IconButton icon={Check} label="Enter" tip="none" size={14} className="size-7" onMouseDown={(e) => e.preventDefault()} onClick={() => { if (commit(s)) s.focus() }} /></>
        : <IconButton icon={SquareFunction} label="Functions" tip="none" size={15} className="size-7" onClick={() => s.set({ panel: s.get().panel === 'functions' ? null : 'functions' })} />}
      <div className="relative min-w-0 flex-1" style={{ height: lines * 20 + 8 }}>
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1.5 py-1 text-[13px] leading-5"><Tinted s={s} text={text} /></div>
        <textarea ref={field} aria-label="Cell content" data-testid="formula-bar" rows={1} spellCheck={false} readOnly={s.readOnly} className="thin-scroll absolute inset-0 resize-none whitespace-pre-wrap break-words rounded-md bg-transparent px-1.5 py-1 text-[13px] leading-5 text-transparent caret-ink outline-none focus:ring-1 focus:ring-brand" value={text}
          onFocus={(e) => { const now = s.get().editing; if (s.readOnly) return; if (now) { if (now.in !== 'bar') s.set({ editing: { ...now, in: 'bar', over: false } }) } else { const f = e.currentTarget; requestAnimationFrame(() => { if (!s.get().editing) { startEdit(s, { in: 'bar' }); changeText(s, f.value, [f.selectionStart, f.selectionEnd]) } }) } }}
          onChange={(e) => { const t = e.target; if (!s.get().editing) startEdit(s, { in: 'bar' }); changeText(s, t.value, [t.selectionStart, t.selectionEnd]) }}
          onSelect={(e) => { const t = e.currentTarget, now = s.get().editing; if (now?.in === 'bar' && t.value === now.text && (now.at[0] !== t.selectionStart || now.at[1] !== t.selectionEnd)) changeText(s, now.text, [t.selectionStart, t.selectionEnd]) }}
          onKeyDown={(e) => { if (editKey(s, e)) { e.preventDefault(); e.stopPropagation() } }} />
        {bar && <Help className="left-0 top-full mt-1" />}
      </div>
    </div>
  )
}

/** Functions that fit what is typed, and what the one around the cursor expects. */
export function Help({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const s = useSession(), e = useSheet((x) => x.editing), hint = useSheet((x) => x.hint)
  const help = e && hint >= 0 && e.at[0] === e.at[1] ? helpFor(e.text, e.at[0]) : null
  if (!help) return null
  const { list, call } = help, args = call?.fn.args.split(/,\s*/) ?? []
  const on = call ? (/^…/.test(args.at(-1) ?? '') && call.arg >= args.length - 1 ? Math.max(0, args.length - 2) : call.arg) : -1
  return (
    <div className={cx('absolute z-30 w-80 max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-line bg-white text-xs shadow-pop', className)} style={style} data-testid="formula-help">
      {list.length > 0 ? <ul role="listbox" aria-label="Functions">{list.map((f, i) => (
        <li key={f.name} role="option" aria-selected={i === hint} onMouseDown={(ev) => { ev.preventDefault(); takeFunction(s, f, help.from) }} className={cx('cursor-pointer px-3 py-1.5', i === hint ? 'bg-brand-tint' : 'hover:bg-ground')}><span className="font-medium">{f.name}</span>{i === hint && <span className="mt-0.5 block text-soft">{f.about}</span>}</li>
      ))}</ul> : call && <div className="px-3 py-2"><p className="font-medium">{call.fn.name}({args.map((a, i) => <span key={i} className={i === on ? 'rounded bg-brand-tint px-0.5 text-brand-deep' : 'font-normal text-soft'}>{a}{i < args.length - 1 ? ', ' : ''}</span>)})</p><p className="mt-1 text-soft">{call.fn.about}</p></div>}
    </div>
  )
}
