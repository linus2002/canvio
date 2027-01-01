import { ThemeItems } from '@/components/ui/ThemePicker'
import { ClipboardList, CopyPlus, Download, FileDown, FilePlus2, FileUp, History, Images, Send, Menu as MenuIcon, MessageSquare, Redo2, Share2, Trash2, Undo2 } from 'lucide-react'
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Button, IconButton, Logo, Menu, MenuDivider, MenuItem, PageLoader } from '@/components/ui'
import { SaveState, TitleField } from '@/editor/toolbar/TopBar'
import { CommentsPanel } from '@/features/collaboration/CommentsPanel'
import { useComments } from '@/features/collaboration/comments'
import { PeersBar } from '@/features/online/layers'
import { MissingProject, OnlineGate } from '@/features/online/OnlineGate'
import { useCommentLink } from '@/features/online/ProjectViewer'
import { designPath } from '@/features/projects/actions'
import { CreateDialog } from '@/features/projects/CreateDialog'
import { useAgain, useTitle } from '@/hooks'
import { downloadPackage } from '@/services/packageFile'
import { holdProject } from '@/stores/cloud'
import { duplicateDesign, trashDesign, useLibrary } from '@/stores/library'
import { toast, useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { CommentThread } from '@/types'
import { errorMessage, isTyping } from '@/utils'
import { closeWorkbook, leaveWorkbook, openWorkbook, rename, saveNow, useBook } from './book'
import { colName } from './engine/parse'
import { FormulaBar } from './FormulaBar'
import { Grid } from './Grid'
import { CellHelp, Over } from './Over'
import { SidePanel } from './Panels'
import { cellName, marksOf, peersOn, placeOf, visit } from './places'
import { SessionProvider, useSheet, type Session } from './session'
import { StatusBar } from './Tabs'
import { Toolbar } from './Toolbar'
import { filled } from './commands'
import { commit } from './typing'

const HistoryDialog = lazy(() => import('@/features/online/HistoryDialog'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))
const DownloadDialog = lazy(() => import('./DownloadDialog'))
const SendDialog = lazy(() => import('./SendDialog'))
const BulkDialog = lazy(() => import('./bulk/BulkDialog'))
const Notes = lazy(() => import('./Notes'))
const ChartUse = lazy(() => import('./ChartUse'))
const NONE: CommentThread[] = []

type Outer = 'share' | 'history' | null

export default function SheetPage() {
  const { id = '' } = useParams()
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const [missing, setMissing] = useState(false), [dialog, setDialog] = useState<Outer>(null), again = useAgain(id, () => !useBook.getState().session || useBook.getState().session!.get().status === 'saved')
  useEffect(() => setMissing(false), [id])
  if (design && design.kind !== 'sheet') return <Navigate to={designPath(design)} replace />
  if (!design || missing) return <MissingProject id={id} what="spreadsheet" />
  return <>
    {/* Once it goes online, the shared spreadsheet is opened in place of the one in this browser. The window that did it stays open. */}
    <OnlineGate design={design}><Workbook key={`${again}:${design.online ? 'online' : 'here'}`} id={id} setMissing={setMissing} onDialog={setDialog} /></OnlineGate>
    <Suspense>
      {dialog === 'share' && <ShareDialog designId={id} onClose={() => setDialog(null)} beforeExport={() => saveNow()} />}
      {dialog === 'history' && <HistoryDialog designId={id} before={() => saveNow()} onClose={() => setDialog(null)} />}
    </Suspense>
  </>
}

function Workbook({ id, setMissing, onDialog }: { id: string; setMissing: (m: boolean) => void; onDialog: (d: Outer) => void }) {
  const session = useBook((s) => (s.id === id ? s.session : null))
  useEffect(() => holdProject(id), [id])
  useLayoutEffect(() => {
    let live = true
    void openWorkbook(id).then((ok) => { if (live && !ok) setMissing(true) }, () => live && setMissing(true))
    const leave = () => leaveWorkbook()
    addEventListener('pagehide', leave)
    return () => { live = false; removeEventListener('pagehide', leave); closeWorkbook() }
  }, [id, setMissing])
  if (!session) return <PageLoader label="Opening spreadsheet" />
  return <SessionProvider value={session}><Screen id={id} s={session} onDialog={onDialog} /></SessionProvider>
}

function Screen({ id, s, onDialog }: { id: string; s: Session; onDialog: (d: Outer) => void }) {
  const go = useNavigate(), file = useRef<HTMLInputElement>(null)
  const design = useLibrary((x) => x.designs.find((d) => d.id === id)), online = design?.online
  const { title, status, canUndo, canRedo, panel, sheet, active, tick } = useSheet((x) => x), people = useBook((x) => x.peers)
  const createOpen = useUi((x) => x.createOpen), account = useWorkspace((x) => x.phase !== 'off' && x.phase !== 'checking')
  const [dialog, setDialog] = useState<'export' | 'bulk' | 'send' | null>(null), [picture, setPicture] = useState(false)
  const threads = useComments(id)
  useTitle(title || 'Spreadsheet')

  const showThread = (t: CommentThread) => { s.set({ panel: 'comments' }); visit(s, t.pageId, t.objectId) }
  useCommentLink(threads.length ? threads : NONE, showThread)
  const marks = useMemo(() => marksOf(s, threads), [threads, s, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const peers = useMemo(() => peersOn(s, people), [people, s, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const outlines = useMemo(() => (panel === 'locks' ? s.view.placed(s.view.locks).map(({ at }) => ({ box: at, color: '#7100d6' })) : undefined), [panel, s, sheet, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || !(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase(), run = (fn: () => void) => { e.preventDefault(); fn() }
      if (k === 's') run(() => { if (commit(s)) void saveNow() })
      else if (k === 'p' || (k === 'e' && e.shiftKey)) run(() => { if (commit(s)) setDialog('export') })
      else if (k === 'f' && !s.get().editing) run(() => s.set({ panel: 'find' }))
      else if (!isTyping(e.target) && k === 'z') run(() => (e.shiftKey ? s.redo() : s.undo()))
      else if (!isTyping(e.target) && k === 'y') run(() => s.redo())
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [s])

  const open = (d: typeof dialog) => () => { if (commit(s)) { setPicture(false); setDialog(d) } }
  const share = () => { if (commit(s)) onDialog('share') }
  const copy = async () => { await saveNow(); const d = await duplicateDesign(id); if (d) { void go(designPath(d)); toast('You are now editing the copy', 'success') } }
  const pack = async () => { await saveNow(); const d = useLibrary.getState().designs.find((x) => x.id === id); if (d) await downloadPackage(d).catch((e) => toast(errorMessage(e), 'error')) }
  const add = async (f: File | undefined) => { if (!f) return; try { const { addToWorkbook } = await import('./files/open'); const n = await addToWorkbook(s, f, id); toast(n === 1 ? 'Added one sheet' : `Added ${n} sheets`, 'success') } catch (e) { toast(errorMessage(e), 'error') } }
  const talk = () => { s.set({ panel: panel === 'comments' ? null : 'comments' }) }, here = cellName(s, active.r, active.c)
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-1 px-2 sm:gap-1.5 sm:px-3">
        <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
        <Menu width={252} trigger={({ open: o, toggle }) => <IconButton icon={MenuIcon} label="File menu" aria-expanded={o} onClick={toggle} />}>
          <MenuItem icon={FilePlus2} onSelect={() => useUi.getState().setCreateOpen(true)}>New design</MenuItem>
          <MenuItem icon={CopyPlus} onSelect={() => void copy()}>Make a copy</MenuItem>
          <MenuItem icon={FileUp} onSelect={() => file.current?.click()}>Add sheets from a file</MenuItem>
          <MenuItem icon={FileDown} onSelect={() => void pack()}>Save as .canvio file</MenuItem>
          <MenuItem icon={Download} hint="Ctrl P" onSelect={open('export')}>Download or print</MenuItem>
          <MenuItem icon={Send} onSelect={open('send')}>Use selection in a project</MenuItem>
          <MenuItem icon={Images} onSelect={open('bulk')}>Fill a design from rows</MenuItem>
          <MenuItem icon={Share2} onSelect={share}>Share</MenuItem>
          {online && <MenuItem icon={ClipboardList} onSelect={() => s.set({ panel: 'changes' })}>Who changed what</MenuItem>}
          {account && <MenuItem icon={History} onSelect={() => { if (commit(s)) void saveNow().then(() => onDialog('history')) }}>History</MenuItem>}
          <MenuDivider />
          {(!online || online.level === 'manage') && <MenuItem icon={Trash2} danger onSelect={() => void saveNow().then(() => trashDesign(id)).then(() => go('/sheets'))}>Delete spreadsheet</MenuItem>}
          <ThemeItems />
        </Menu>
        <input ref={file} type="file" hidden aria-label="Spreadsheet file" data-testid="sheet-file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} />
        <TitleField value={title} onCommit={rename} />
        <IconButton icon={Undo2} label="Undo" disabled={!canUndo} onClick={() => { s.undo(); s.focus() }} /><IconButton icon={Redo2} label="Redo" disabled={!canRedo} onClick={() => { s.redo(); s.focus() }} />
        <SaveState status={status} />
        <div className="ml-auto flex items-center gap-1.5">
          {people.length > 0 && <PeersBar peers={people} pages={s.model.shown} named onGo={(p) => visit(s, p, people.find((q) => q.pageId === p)?.selected?.[0])} />}
          <IconButton icon={MessageSquare} label="Comments" active={panel === 'comments'} onClick={talk} />
          <Button size="sm" className="h-9 max-sm:px-2.5" aria-label="Share" onClick={share}><Share2 size={15} /><span className="hidden sm:inline">Share</span></Button>
          <Button size="sm" variant="primary" className="h-9 max-sm:px-2.5" aria-label="Download" onClick={open('export')}><Download size={15} /><span className="hidden sm:inline">Download</span></Button>
        </div>
      </header>
      <Toolbar comments={panel === 'comments'} onComments={talk} />
      <FormulaBar />
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col"><Grid peers={peers} marks={marks} outlines={outlines} /><StatusBar peers={peers} /></div>
        <SidePanel id={id} online={!!online} chartUse={(chart) => <Suspense><ChartUse id={id} chart={chart} before={saveNow} /></Suspense>}
          comments={<CommentsPanel designId={id} pages={[]} pageId={sheet} objectId={here} objectName={`${colName(active.c)}${active.r + 1}`} manage={online ? online.level === 'manage' : true} onJump={showThread} placeOf={(t) => placeOf(s, t)} />} />
      </div>
      <Over onSend={open('send')} onComment={() => s.set({ panel: 'comments', over: null })} onPicture={() => { s.set({ over: null }); setPicture(true); setDialog('export') }} />
      <CellHelp />
      <Suspense>
        <Notes id={id} />
        {dialog === 'export' && <DownloadDialog id={id} picture={picture} onClose={() => { setDialog(null); s.focus() }} />}
        {dialog === 'send' && <SendDialog id={id} before={saveNow} goods={s.get().chart ? { chart: s.get().chart! } : { box: filled(s.view, s.range) ?? s.range }} onClose={() => { setDialog(null); s.focus() }} />}
        {dialog === 'bulk' && <BulkDialog id={id} onClose={() => setDialog(null)} />}
      </Suspense>
      {createOpen && <CreateDialog onClose={() => useUi.getState().setCreateOpen(false)} />}
    </div>
  )
}
