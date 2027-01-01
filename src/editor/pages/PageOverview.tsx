import { ClipboardPaste, Copy, CopyPlus, Eye, EyeOff, Lock, LockOpen, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton } from '@/components/ui'
import { editor, hasPageClip } from '@/editor/canvas/EditorController'
import { usePageThumb, useNear } from '@/hooks'
import { useEditor } from '@/stores/editor'
import type { PageDoc } from '@/types'
import { cx, isTyping } from '@/utils'
import { backgroundCss } from '@/utils/color'
import { pageLabel, sizeOf, type Size } from './layout'
import { PageName } from './PageName'

const DRAG = 'application/x-canvio-page'
const BOX = 190

function Tile({ page: p, index, base, on, open, pick, drop }: { page: PageDoc; index: number; base: Size; on: boolean; open: () => void; pick: (how: 'one' | 'more' | 'range') => void; drop: (before: number, id: string) => void }) {
  const [ref, near] = useNear<HTMLLIElement>(), size = sizeOf(p, base), url = usePageThumb(p, size.width, size.height, 60, near)
  const [side, setSide] = useState<'left' | 'right' | null>(null), live = useEditor((s) => s.pageId === p.id)
  const k = Math.min(BOX / size.width, 150 / size.height)
  return (
    <li ref={ref} className="relative w-[206px]" draggable
      onDragStart={(e) => { if (isTyping(e.target)) return e.preventDefault(); if (!on) pick('one'); e.dataTransfer.setData(DRAG, p.id); e.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(e) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setSide(e.clientX < r.left + r.width / 2 ? 'left' : 'right') }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSide(null) }}
      onDrop={(e) => { const id = e.dataTransfer.getData(DRAG), to = side; setSide(null); if (id) { e.preventDefault(); drop(index + (to === 'right' ? 1 : 0), id) } }}>
      {side && <span className={cx('absolute bottom-8 top-0 w-1 rounded-full bg-brand', side === 'left' ? '-left-3' : '-right-3')} />}
      <button type="button" role="checkbox" aria-checked={on} aria-label={`${pageLabel(p, index)}${p.hidden ? ', hidden' : ''}${p.locked ? ', locked' : ''}`} data-page={p.id}
        className={cx('grid h-[172px] w-full place-items-center rounded-xl', on ? 'bg-brand-tint outline-2 outline-brand' : 'bg-white/60 hover:bg-white')}
        onClick={(e) => pick(e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'more' : 'one')} onDoubleClick={open}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); open() } }}>
        <span className="overflow-hidden bg-white shadow-sm ring-1 ring-ink/10" style={{ width: size.width * k, height: size.height * k, background: backgroundCss(p.background) }}>{url && <img src={url} alt="" draggable={false} className={cx('size-full', p.hidden && 'opacity-40')} />}</span>
      </button>
      <span className="pointer-events-none absolute right-2 top-2 flex gap-1 text-soft">{p.hidden && <span title="Hidden" className="grid size-6 place-items-center rounded-md bg-white shadow-sm"><EyeOff size={13} /></span>}{p.locked && <span title="Locked" className="grid size-6 place-items-center rounded-md bg-white shadow-sm"><Lock size={13} /></span>}</span>
      {/* A tick box for touch screens, where there is no key to hold for choosing several. */}
      <input type="checkbox" tabIndex={-1} aria-label={`Choose page ${index + 1} too`} checked={on} onChange={() => pick('more')} className="absolute left-2 top-2 size-4 accent-brand" />
      <div className="mt-1 flex items-center"><span className={cx('pl-1 text-[13px] font-medium tabular-nums', !live && 'text-soft')}>{index + 1}</span><PageName page={p} index={index} className="flex-1" /></div>
    </li>
  )
}

/** Every page at once, to put them in order. The canvas stays as it is underneath. */
export function PageOverview() {
  const { pages, base, pageId } = useEditor(useShallow((s) => ({ pages: s.pages, base: s.base, pageId: s.pageId })))
  const [chosen, setChosen] = useState<string[]>([pageId]), last = useRef(pageId), root = useRef<HTMLDivElement>(null)
  const ids = pages.filter((p) => chosen.includes(p.id)).map((p) => p.id), list = pages.filter((p) => ids.includes(p.id))
  const close = () => useEditor.setState({ overview: false })
  const open = (id: string) => { close(); void editor().goToPage(id) }
  const pick = (i: number, how: 'one' | 'more' | 'range') => {
    const { id } = pages[i]
    if (how === 'range') { const a = pages.findIndex((p) => p.id === last.current), [x, y] = a < i ? [a, i] : [i, a]; return setChosen(pages.slice(Math.max(0, x), y + 1).map((p) => p.id)) }
    last.current = id
    setChosen(how === 'one' ? [id] : chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  }
  const act = useRef<(e: KeyboardEvent) => void>(() => undefined)
  act.current = (e) => {
    if (isTyping(e.target) && !(e.target as HTMLInputElement).matches('[type=checkbox]')) return
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), run = (fn: () => void) => { e.preventDefault(); e.stopPropagation(); fn() }
    if (document.querySelector('dialog[open]')) return
    if (e.key === 'Escape') return run(close)
    if (e.key === 'Delete' || e.key === 'Backspace') return run(() => { if (ids.length) editor().deletePages(ids) })
    if (mod && k === 'a') return run(() => setChosen(pages.map((p) => p.id)))
    if (mod && k === 'd') return run(() => { if (ids.length) setChosen(editor().duplicatePages(ids)) })
    if (mod && k === 'c') return run(() => editor().copyPages(ids))
    if (mod && k === 'v') return run(() => editor().pastePages(ids[ids.length - 1]))
    if (e.key.startsWith('Arrow')) {
      const from = pages.findIndex((p) => p.id === (document.activeElement as HTMLElement | null)?.dataset?.page)
      if (from < 0) return
      const tiles = [...root.current!.querySelectorAll<HTMLElement>('[data-page]')], here = tiles[from].getBoundingClientRect()
      const row = tiles.filter((t) => Math.abs(t.getBoundingClientRect().top - tiles[0].getBoundingClientRect().top) < 4).length
      const to = tiles[from + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key] ?? 0)]
      return run(() => { if (to && here) { to.focus(); pick(tiles.indexOf(to), e.shiftKey ? 'range' : 'one') } })
    }
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => act.current(e)
    addEventListener('keydown', on, true)
    root.current?.querySelector<HTMLElement>(`[data-page="${pageId}"]`)?.focus({ preventScroll: false })
    return () => removeEventListener('keydown', on, true)
    // Only on opening: the page that was open has the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const hidden = list.length > 0 && list.every((p) => p.hidden), locked = list.length > 0 && list.every((p) => p.locked), none = !ids.length
  return (
    <section ref={root} aria-label="All pages" className="absolute inset-0 z-10 flex flex-col bg-stage">
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-white px-3 py-1.5">
        <span role="status" className="mr-auto text-[13px]">{ids.length} of {pages.length} {pages.length === 1 ? 'page' : 'pages'} selected</span>
        <IconButton icon={CopyPlus} label="Duplicate" disabled={none} onClick={() => setChosen(editor().duplicatePages(ids))} />
        <IconButton icon={Copy} label="Copy" disabled={none} onClick={() => editor().copyPages(ids)} />
        <IconButton icon={ClipboardPaste} label="Paste after" disabled={!hasPageClip()} onClick={() => editor().pastePages(ids[ids.length - 1])} />
        <IconButton icon={hidden ? Eye : EyeOff} label={hidden ? 'Show' : 'Hide'} disabled={none} onClick={() => editor().patchPages(ids, { hidden: hidden ? undefined : true })} />
        <IconButton icon={locked ? LockOpen : Lock} label={locked ? 'Unlock' : 'Lock'} disabled={none} onClick={() => editor().patchPages(ids, { locked: locked ? undefined : true })} />
        <IconButton icon={Trash2} label="Delete" disabled={none || ids.length === pages.length} onClick={() => editor().deletePages(ids)} />
        <Button size="sm" icon={X} className="ml-2" onClick={close}>Close</Button>
      </div>
      <ol className="thin-scroll grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,206px)] content-start justify-center gap-x-5 gap-y-5 overflow-y-auto overscroll-contain p-6">
        {pages.map((p, i) => <Tile key={p.id} page={p} index={i} base={base} on={chosen.includes(p.id)} open={() => open(p.id)} pick={(how) => pick(i, how)} drop={(before, id) => editor().movePages(ids.includes(id) ? ids : [id], before)} />)}
        <li><button type="button" onClick={() => { editor().addPage(pages[pages.length - 1].id) }} className="grid h-[172px] w-[206px] place-items-center rounded-xl border border-dashed border-field text-soft hover:bg-white hover:text-ink"><span className="flex flex-col items-center gap-1 text-[13px]"><Plus size={20} />Add page</span></button></li>
      </ol>
    </section>
  )
}
