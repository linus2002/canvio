import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, ClipboardPaste, Copy, CopyPlus, CornerLeftDown, Crop, Eye, EyeOff, Files, Group, Layers, Lock, LockOpen, MessageSquare, PaintBucket, Pencil, Scaling, Settings2, Trash2, Ungroup } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { MenuDivider, MenuItem } from '@/components/ui'
import { useEditor } from '@/stores/editor'
import { pageLabel, pageTitle } from '@/editor/pages/layout'
import { askText } from '@/stores/ui'
import { editor, hasPageClip } from './EditorController'

/** Everything that can be done with one page. Things that need the page itself turn to it first. */
function PageItems({ id, act }: { id: string; act: (fn: () => unknown) => () => void }) {
  const pages = useEditor((s) => s.pages), i = pages.findIndex((p) => p.id === id), p = pages[i]
  if (!p) return null
  const there = (then: () => void) => act(async () => { await editor().goToPage(id); then() })
  const rename = async () => { const name = await askText({ title: 'Rename page', label: 'Page name', value: pageTitle(p) || `Page ${i + 1}`, confirmLabel: 'Rename' }); if (name) editor().patchPage(id, { name }) }
  return <>
    <MenuItem icon={Pencil} onSelect={act(rename)}>Rename page</MenuItem>
    <MenuItem icon={CopyPlus} onSelect={act(() => editor().duplicatePage(id))}>Duplicate page</MenuItem>
    <MenuItem icon={Files} onSelect={act(() => editor().copyPages([id]))}>Copy page</MenuItem>
    <MenuItem icon={ClipboardPaste} disabled={!hasPageClip()} onSelect={act(() => editor().pastePages(id))}>Paste page</MenuItem>
    <MenuDivider />
    <MenuItem icon={ChevronUp} disabled={i === 0} onSelect={act(() => editor().movePage(id, i - 1))}>Move page up</MenuItem>
    <MenuItem icon={ChevronDown} disabled={i === pages.length - 1} onSelect={act(() => editor().movePage(id, i + 1))}>Move page down</MenuItem>
    <MenuItem icon={p.locked ? LockOpen : Lock} onSelect={act(() => editor().patchPage(id, { locked: p.locked ? undefined : true }))}>{p.locked ? 'Unlock page' : 'Lock page'}</MenuItem>
    <MenuItem icon={p.hidden ? Eye : EyeOff} onSelect={act(() => editor().patchPage(id, { hidden: p.hidden ? undefined : true }))}>{p.hidden ? 'Show page' : 'Hide page'}</MenuItem>
    <MenuDivider />
    <MenuItem icon={PaintBucket} disabled={p.locked} onSelect={there(() => editor().editBackground())}>Change background</MenuItem>
    <MenuItem icon={Scaling} disabled={p.locked} onSelect={there(() => useEditor.setState({ dialog: 'resizePage' }))}>Resize page</MenuItem>
    <MenuItem icon={Settings2} onSelect={there(() => useEditor.setState({ inspector: 'page' }))}>Page settings</MenuItem>
    <MenuDivider />
    <MenuItem icon={Trash2} danger disabled={pages.length < 2} onSelect={act(() => editor().deletePage(id))}>Delete page</MenuItem>
  </>
}

export function ContextMenu() {
  const { menuAt, selection: s, kind, pages, pageId } = useEditor(useShallow((x) => ({ menuAt: x.menuAt, selection: x.menuAt && !x.menuAt.page ? x.selection : null, kind: x.kind, pages: x.pages, pageId: x.pageId })))
  const ref = useRef<HTMLDivElement>(null)
  const close = () => useEditor.setState({ menuAt: null })
  useEffect(() => {
    if (!menuAt) return
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close() }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    // Wait a beat: the press that opened the menu is still in flight.
    const timer = setTimeout(() => addEventListener('pointerdown', away, true))
    addEventListener('wheel', away, true)
    addEventListener('keydown', esc)
    return () => { clearTimeout(timer); removeEventListener('pointerdown', away, true); removeEventListener('wheel', away, true); removeEventListener('keydown', esc) }
  }, [menuAt])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !menuAt) return
    el.style.left = `${Math.min(menuAt.x, innerWidth - el.offsetWidth - 8)}px`
    el.style.top = `${Math.max(8, Math.min(menuAt.y, innerHeight - el.offsetHeight - 8))}px`
  }, [menuAt, s])
  if (!menuAt) return null
  const act = (fn: () => unknown) => () => { close(); void fn() }
  const others = pages.filter((p) => p.id !== pageId)
  return (
    <div ref={ref} role="menu" data-popover className="thin-scroll fixed z-50 max-h-[80dvh] w-60 overflow-y-auto rounded-xl border border-line bg-card p-1.5 shadow-pop" onContextMenu={(e) => e.preventDefault()}>
      {s ? <>
        <MenuItem icon={Copy} hint="Ctrl C" onSelect={act(() => editor().copy())}>Copy</MenuItem>
        <MenuItem icon={ClipboardPaste} hint="Ctrl V" onSelect={act(() => editor().paste())}>Paste</MenuItem>
        <MenuItem icon={CopyPlus} hint="Ctrl D" onSelect={act(() => editor().duplicate())}>Duplicate</MenuItem>
        {s.kind === 'image' && <MenuItem icon={Crop} onSelect={act(() => useEditor.setState({ dialog: 'crop' }))}>Crop</MenuItem>}
        {s.kind === 'image' && !s.locked && <MenuItem icon={PaintBucket} onSelect={act(() => editor().useAsBackground())}>Use as background</MenuItem>}
        <MenuDivider />
        <MenuItem icon={ArrowUpToLine} hint="Ctrl ]" onSelect={act(() => editor().arrange('front'))}>Bring to front</MenuItem>
        <MenuItem icon={ArrowDownToLine} hint="Ctrl [" onSelect={act(() => editor().arrange('back'))}>Send to back</MenuItem>
        {s.canGroup && <MenuItem icon={Group} hint="Ctrl G" onSelect={act(() => editor().group())}>Group</MenuItem>}
        {s.canUngroup && <MenuItem icon={Ungroup} hint="Ctrl Shift G" onSelect={act(() => editor().ungroup())}>Ungroup</MenuItem>}
        <MenuItem icon={CornerLeftDown} disabled={s.locked} onSelect={act(() => editor().toggleClip())}>{s.clipped ? 'Release clipping' : 'Clip to the layer below'}</MenuItem>
        <MenuItem icon={s.locked ? LockOpen : Lock} hint="Ctrl L" onSelect={act(() => editor().toggleLock())}>{s.locked ? 'Unlock' : 'Lock'}</MenuItem>
        <MenuItem icon={MessageSquare} onSelect={act(() => useEditor.setState({ inspector: 'comments' }))}>Comment</MenuItem>
        {others.length > 0 && <><MenuDivider /><p className="px-2.5 py-1 text-xs text-soft">Copy to page</p>{others.length > 1 && <MenuItem onSelect={act(() => editor().copyToPage('all'))}>All other pages</MenuItem>}{others.slice(0, 12).map((p) => <MenuItem key={p.id} disabled={p.locked} onSelect={act(() => editor().copyToPage(p.id))}>{pageLabel(p, pages.indexOf(p))}</MenuItem>)}</>}
        <MenuDivider />
        <MenuItem icon={Trash2} danger hint="Del" onSelect={act(() => editor().remove())}>Delete</MenuItem>
      </> : menuAt.page ? <PageItems id={menuAt.page} act={act} /> : <>
        <MenuItem icon={ClipboardPaste} hint="Ctrl V" onSelect={act(() => editor().paste())}>Paste</MenuItem>
        <MenuItem hint="Ctrl A" icon={Layers} onSelect={act(() => editor().selectAll())}>Select all</MenuItem>
        <MenuDivider />
        {kind === 'whiteboard' ? <MenuItem icon={PaintBucket} onSelect={act(() => editor().editBackground())}>Change background</MenuItem> : <PageItems id={pageId} act={act} />}
      </>}
    </div>
  )
}
