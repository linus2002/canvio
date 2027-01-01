import { CalendarClock, ChartColumn, Circle, Check, CircleAlert, Clapperboard, ClipboardCheck, CloudOff, SendToBack, CopyPlus, Download, FileDown, FilePlus2, Globe, Grid3x3, History, Keyboard, Layers, LoaderCircle, Magnet, Menu as MenuIcon, MessageSquare, MonitorPlay, MousePointerClick, Printer, Redo2, Ruler, Scaling, Share2, Trash2, Undo2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton, Logo, Menu, MenuDivider, MenuItem } from '@/components/ui'
import { ThemeItems } from '@/components/ui/ThemePicker'
import { editor, editorOrNull } from '@/editor/canvas/EditorController'
import { downloadPackage } from '@/services/packageFile'
import { useEditor, type InspectorId, type SaveStatus } from '@/stores/editor'
import { duplicateDesign, patchDesign, trashDesign, useLibrary } from '@/stores/library'
import { toast, useUi } from '@/stores/ui'
import { errorMessage } from '@/utils'
import { designPath } from '@/features/projects/actions'
import { makeInteractive } from '@/features/interactive/setup'
import { PeersBar } from '@/features/online/layers'
import { useWorkspace } from '@/stores/workspace'
import { CreateDialog } from '@/features/projects/CreateDialog'

const ReviewButton = lazy(() => import('@/features/email/Review'))

export function SaveState({ status }: { status: SaveStatus }) {
  const [Icon, label] = status === 'saved' ? [Check, 'Saved'] : status === 'error' ? [CircleAlert, 'Not saved'] : status === 'offline' ? [CloudOff, 'Offline, saved here'] : [LoaderCircle, 'Saving']
  return <span role="status" data-status={status} className={`hidden items-center gap-1.5 px-1 text-xs sm:flex ${status === 'error' ? 'text-danger' : 'text-soft'}`}><Icon size={14} className={status === 'saving' || status === 'dirty' ? 'animate-spin' : ''} />{label}</span>
}

export function TitleField({ value, onCommit }: { value: string; onCommit: (t: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <input
      aria-label="Design name" value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()}
      onBlur={() => { const t = draft.trim(); if (t && t !== value) onCommit(t); else setDraft(value) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(value); e.currentTarget.blur() } }}
      className="h-9 w-24 min-w-0 flex-1 truncate rounded-lg px-2 text-sm font-medium hover:bg-ground focus:bg-white sm:max-w-64"
    />
  )
}

export const toggleInspector = (id: InspectorId) => useEditor.setState((s) => ({ inspector: s.inspector === id ? null : id }))

export function TopBar() {
  const { title, status, canUndo, canRedo, designId, rulers, grid, snap, inspector, peers, kind } = useEditor(useShallow((s) => ({ title: s.title, status: s.status, canUndo: s.canUndo, canRedo: s.canRedo, designId: s.designId, rulers: s.rulers, grid: s.grid, snap: s.snap, inspector: s.inspector, peers: s.peers, kind: s.kind })))
  const createOpen = useUi((s) => s.createOpen), account = useWorkspace((s) => s.phase !== 'off' && s.phase !== 'checking')
  const level = useLibrary((s) => s.designs.find((d) => d.id === designId)?.online?.level)
  const go = useNavigate(), board = kind === 'whiteboard', print = useEditor((s) => !!s.base.print), plays = useEditor((s) => !!s.base.play)
  /** What people can click is shown by the player, everything else as slides. */
  const present = () => { editor().flush(); useEditor.setState(plays ? { dialog: 'play' } : { presenting: true }) }
  const publish = () => { editor().flush(); useEditor.setState({ dialog: 'publish' }) }, online = useLibrary((s) => !!s.designs.find((d) => d.id === designId)?.online)
  /** The size of a printed piece is set together with its bleed and folds. */
  const size = () => (print ? useEditor.setState({ inspector: 'print' }) : open('resize'))
  const rename = (t: string) => { editor().rename(t); if (designId) void patchDesign(designId, { title: t }) }
  const open = (dialog: 'export' | 'resize' | 'share' | 'shortcuts' | 'transfer' | 'history') => useEditor.setState({ dialog })
  const savePackage = () => {
    editorOrNull()?.flush()
    const d = useLibrary.getState().designs.find((x) => x.id === designId)
    if (d) void downloadPackage(d).catch((e) => toast(errorMessage(e), 'error'))
  }
  return (
    <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-1 px-2 sm:gap-1.5 sm:px-3">
      <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
      <Menu width={252} trigger={({ open: o, toggle }) => <IconButton icon={MenuIcon} label="File menu" aria-expanded={o} onClick={toggle} />}>
        <MenuItem icon={FilePlus2} onSelect={() => useUi.getState().setCreateOpen(true)}>New design</MenuItem>
        <MenuItem icon={CopyPlus} onSelect={() => { editor().flush(); if (designId) void duplicateDesign(designId).then((d) => d && go(designPath(d))) }}>Make a copy</MenuItem>
        {kind === 'design' && <MenuItem icon={Clapperboard} onSelect={() => { editor().flush(); if (designId) void duplicateDesign(designId, `${title} animation`, { kind: 'animation', categoryId: 'animation', exportSettings: undefined }).then((d) => d && go(designPath(d))) }}>Animate a copy</MenuItem>}
        <MenuItem icon={SendToBack} onSelect={() => { editor().flush(); open('transfer') }}>Send to another project</MenuItem>
        <MenuItem icon={FileDown} onSelect={savePackage}>Save as .canvio file</MenuItem>
        <MenuItem icon={Download} hint="Ctrl Shift E" onSelect={() => open('export')}>Download</MenuItem>
        <MenuItem icon={Share2} onSelect={() => open('share')}>Share</MenuItem>
        {designId && <MenuItem icon={CalendarClock} onSelect={() => { editor().flush(); void go(`/social/new?design=${designId}`) }}>Post to social media</MenuItem>}
        <MenuItem icon={MonitorPlay} onSelect={present}>{plays ? 'Preview' : 'Present'}</MenuItem>
        {designId && !board && !plays && <MenuItem icon={Circle} onSelect={() => { editor().flush(); void go(`/record?design=${designId}&layout=bubble`) }}>Record while presenting</MenuItem>}
        {plays && designId && <MenuItem icon={Globe} onSelect={publish}>Publish</MenuItem>}
        {plays && online && <MenuItem icon={ChartColumn} onSelect={() => { editor().flush(); void go(`/interactive/${designId}/results`) }}>Answers and visits</MenuItem>}
        {kind === 'design' && online && <MenuItem icon={ClipboardCheck} onSelect={() => useEditor.setState({ dialog: 'review' })}>Review</MenuItem>}
        {kind === 'design' && !plays && <MenuItem icon={MousePointerClick} onSelect={makeInteractive}>Make interactive</MenuItem>}
        <MenuItem icon={MessageSquare} onSelect={() => toggleInspector('comments')}>Comments</MenuItem>
        {account && <MenuItem icon={History} onSelect={() => { editor().flush(); open('history') }}>History</MenuItem>}
        <MenuDivider />
        {!board && <MenuItem icon={Scaling} onSelect={size}>Resize</MenuItem>}
        {kind === 'design' && <MenuItem icon={Printer} onSelect={() => useEditor.setState({ inspector: 'print' })}>{print ? 'Print settings' : 'Set up for print'}</MenuItem>}
        <MenuItem icon={Ruler} hint={rulers ? 'On' : 'Off'} onSelect={() => editor().setView({ rulers: !rulers })}>Rulers</MenuItem>
        <MenuItem icon={Grid3x3} hint={grid ? 'On' : 'Off'} onSelect={() => editor().setView({ grid: !grid })}>Grid and snap to grid</MenuItem>
        <MenuItem icon={Magnet} hint={snap ? 'On' : 'Off'} onSelect={() => editor().setView({ snap: !snap })}>Alignment guides</MenuItem>
        <MenuItem icon={Keyboard} hint="?" onSelect={() => open('shortcuts')}>Keyboard shortcuts</MenuItem>
        <MenuDivider />
        {(!level || level === 'manage') && <MenuItem icon={Trash2} danger onSelect={() => { if (designId) void trashDesign(designId).then(() => go('/')) }}>Delete design</MenuItem>}
        <ThemeItems />
      </Menu>
      <TitleField value={title} onCommit={rename} />
      <IconButton icon={Undo2} label="Undo" disabled={!canUndo} onClick={() => editor().undo()} />
      <IconButton icon={Redo2} label="Redo" disabled={!canRedo} onClick={() => editor().redo()} />
      <SaveState status={status} />
      <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
        {peers.length > 0 && <PeersBar peers={peers} pages={useEditor.getState().pages} onGo={(p) => editor().goToPage(p)} />}
        {kind === 'design' && online && designId && <Suspense><span className="hidden sm:inline-flex"><ReviewButton id={designId} quiet before={async () => editorOrNull()?.flush()} /></span></Suspense>}
        <IconButton icon={Layers} label="Layers" active={inspector === 'layers'} onClick={() => toggleInspector('layers')} />
        <IconButton icon={MessageSquare} label="Comments" className="hidden sm:inline-flex" active={inspector === 'comments'} onClick={() => toggleInspector('comments')} />
        {!board && <Button variant="ghost" size="sm" icon={Scaling} className="hidden h-9 lg:inline-flex" onClick={size}>Resize</Button>}
        {print && <Button variant="ghost" size="sm" icon={Printer} aria-pressed={inspector === 'print'} className="hidden h-9 sm:inline-flex" onClick={() => toggleInspector('print')}>Print</Button>}
        <Button variant="ghost" size="sm" icon={MonitorPlay} className="hidden h-9 md:inline-flex" onClick={present}>{plays ? 'Preview' : 'Present'}</Button>
        {plays && <Button size="sm" icon={Globe} className="hidden h-9 sm:inline-flex" onClick={publish}>Publish</Button>}
        <Button size="sm" icon={Share2} className="hidden h-9 sm:inline-flex" onClick={() => open('share')}>Share</Button>
        <Button size="sm" variant="primary" className="h-9" aria-label="Download" onClick={() => { editor().flush(); open('export') }}><Download size={15} /><span className="hidden sm:inline">Download</span></Button>
      </div>
      {createOpen && <CreateDialog onClose={() => useUi.getState().setCreateOpen(false)} />}
    </header>
  )
}
