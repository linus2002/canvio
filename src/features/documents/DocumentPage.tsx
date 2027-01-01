import { ThemeItems } from '@/components/ui/ThemePicker'
import { CopyPlus, Download, FileDown, FilePlus2, History, Maximize, Menu as MenuIcon, MessageSquare, Minus, Plus, Redo2, Share2, Trash2, Undo2 } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Button, IconButton, Logo, Menu, MenuDivider, MenuItem, PageLoader } from '@/components/ui'
import { SaveState, TitleField } from '@/editor/toolbar/TopBar'
import { MissingProject, OnlineGate } from '@/features/online/OnlineGate'
import { Company, WholeComments } from '@/features/online/WholeParts'
import { useWhole, windowLeft } from '@/features/online/whole'
import { useWorkspace } from '@/stores/workspace'
import { designPath } from '@/features/projects/actions'
import { CreateDialog } from '@/features/projects/CreateDialog'
import { joinWorkspace } from '@/features/assets/workspace'
import { useTitle, useAgain } from '@/hooks'
import { holdProject } from '@/stores/cloud'
import { isPicture } from '@/services/assets'
import { loadDesignFonts } from '@/services/fonts'
import { downloadPackage } from '@/services/packageFile'
import { duplicateDesign, trashDesign, useLibrary } from '@/stores/library'
import { toast, useUi } from '@/stores/ui'
import { clamp, errorMessage, isTyping } from '@/utils'
import { DownloadDialog } from './DownloadDialog'
import { Panels } from './Panels'
import { Toolbar, useEditorTick } from './Toolbar'
import { sheets, strips } from './chrome'
import { refreshPages } from './editing'
import { GAP, sheetOf } from './geometry'
import { closeDocument, getEditor, getHost, insertAssets, leaveDocument, openDocument, rename, saveNow, useDoc } from './store'
import { DOC_CSS, EDITOR_CSS } from './styles'

const HistoryDialog = lazy(() => import('@/features/online/HistoryDialog'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))
const STAGE = '#eeeaf4'

function Stage({ onPage }: { onPage: (n: number) => void }) {
  const { settings, pages, zoom, fit, id } = useDoc()
  const scroller = useRef<HTMLElement>(null)
  const under = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), text = useRef<HTMLDivElement>(null)
  const sheet = useMemo(() => sheetOf(settings), [settings])
  const height = pages * sheet.stride - GAP

  useLayoutEffect(() => {
    const host = getHost()
    if (!host || !text.current) return
    text.current.append(host)
    refreshPages(getEditor()!)
  }, [id])
  useLayoutEffect(() => {
    under.current?.replaceChildren(sheets(settings, pages))
    over.current?.replaceChildren(strips(settings, pages, STAGE))
  }, [settings, pages])
  useLayoutEffect(() => { const e = getEditor(); if (e) refreshPages(e) }, [settings, zoom])

  useEffect(() => {
    const el = scroller.current!
    if (!fit) return
    const size = () => useDoc.setState({ zoom: Math.round(clamp((el.clientWidth - (el.clientWidth < 700 ? 20 : 64)) / sheet.width, 0.25, 1.1) * 100) / 100 })
    size()
    const ro = new ResizeObserver(size)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit, sheet.width])

  const scroll = () => { const el = scroller.current!; onPage(clamp(Math.floor((el.scrollTop + el.clientHeight * 0.4) / (sheet.stride * zoom)), 0, pages - 1)) }
  return (
    <main ref={scroller} onScroll={scroll} className="thin-scroll min-h-0 min-w-0 flex-1 overflow-auto bg-stage" style={{ overflowAnchor: 'none' }}
      onMouseDown={(e) => {
        // A press below the last line puts the cursor at the end, like on paper.
        const e2 = getEditor(), t = e.target as HTMLElement
        if (e2 && (t.dataset.sheet !== undefined)) { e.preventDefault(); const at = e2.view.posAtCoords({ left: clamp(e.clientX, e2.view.dom.getBoundingClientRect().left + 2, e2.view.dom.getBoundingClientRect().right - 2), top: e.clientY }); e2.chain().focus().setTextSelection(at?.pos ?? e2.state.doc.content.size).run() }
      }}>
      <style>{DOC_CSS + EDITOR_CSS}</style>
      <div className="mx-auto my-4 md:my-8" style={{ width: sheet.width * zoom, height: height * zoom }}>
        <div className="doc-editor doc-frame relative" style={{ width: sheet.width, height, transform: `scale(${zoom})`, transformOrigin: '0 0', '--doc-text': `${sheet.textHeight}px` } as CSSProperties}>
          <div ref={under} className="contents" />
          <div ref={text} className="absolute" style={{ left: sheet.left, top: sheet.top, width: sheet.textWidth }} />
          <div ref={over} className="contents" />
        </div>
      </div>
    </main>
  )
}

function StatusBar({ editor: e, page }: { editor: Editor; page: number }) {
  useEditorTick(e)
  const { pages, zoom } = useDoc()
  const doc = e.state.doc
  const words = useMemo(() => (doc.textBetween(0, doc.content.size, ' ', ' ').match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? []).length, [doc])
  const { from, to } = e.state.selection
  const picked = from === to ? 0 : (doc.textBetween(from, to, ' ', ' ').match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? []).length
  const set = (z: number) => useDoc.setState({ zoom: clamp(Math.round(z * 100) / 100, 0.25, 3), fit: false })
  return (
    <footer className="flex h-11 shrink-0 items-center gap-4 border-t border-line bg-card px-3 text-[13px] text-soft">
      <span data-testid="pages">Page {Math.min(page + 1, pages)} of {pages}</span>
      <span data-testid="words">{picked ? `${picked} of ${words}` : words} {words === 1 ? 'word' : 'words'}</span>
      <span className="ml-auto flex items-center gap-0.5">
        <IconButton icon={Minus} label="Zoom out" tip="none" size={16} className="size-8" onClick={() => set(zoom - 0.1)} />
        <span className="w-12 text-center tabular-nums text-ink">{Math.round(zoom * 100)}%</span>
        <IconButton icon={Plus} label="Zoom in" tip="none" size={16} className="size-8" onClick={() => set(zoom + 0.1)} />
        <IconButton icon={Maximize} label="Fit to width" tip="none" size={16} className="size-8" onClick={() => useDoc.setState({ fit: true })} />
      </span>
    </footer>
  )
}

function UndoRedo({ editor: e }: { editor: Editor }) {
  useEditorTick(e)
  return <><IconButton icon={Undo2} label="Undo" disabled={!e.can().undo()} onClick={() => e.chain().focus().undo().run()} /><IconButton icon={Redo2} label="Redo" disabled={!e.can().redo()} onClick={() => e.chain().focus().redo().run()} /></>
}

export default function DocumentPage() {
  const { id = '' } = useParams()
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const [missing, setMissing] = useState(false), again = useAgain(id, () => useDoc.getState().status === 'saved')
  useEffect(() => setMissing(false), [id])
  if (design && design.kind !== 'document') return <Navigate to={designPath(design)} replace />
  if (!design || missing) return <MissingProject id={id} what="document" />
  return <OnlineGate design={design}><Writer key={again} id={id} setMissing={setMissing} /></OnlineGate>
}

function Writer({ id, setMissing }: { id: string; setMissing: (m: boolean) => void }) {
  const go = useNavigate()
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const { title, status, id: open } = useDoc()
  const createOpen = useUi((s) => s.createOpen)
  const [page, setPage] = useState(0)
  const [dialog, setDialog] = useState<'export' | 'share' | 'history' | null>(() => windowLeft(id))
  const account = useWorkspace((s) => s.phase !== 'off' && s.phase !== 'checking'), sent = useWhole((s) => s.sent)
  const [comments, setComments] = useState(false)
  useEffect(() => { if (sent && useDoc.getState().status === 'offline') useDoc.setState({ status: 'saved' }) }, [sent])
  const kind = design?.kind
  useTitle(title || 'Document')
  useEffect(() => holdProject(id), [id])
  useEffect(() => joinWorkspace({ label: 'Add to document', accepts: (a) => a.type === 'pdf' || a.type === 'docx' || isPicture(a), insert: (l) => insertAssets(l) }), [])

  // A layout effect, because the last save also takes a picture of page one, which has to be on screen for that.
  useLayoutEffect(() => {
    if (kind !== 'document') return
    let live = true
    setMissing(false)
    void loadDesignFonts().catch(() => undefined).then(() => (live ? openDocument(id) : true)).then((ok) => { if (live && !ok) setMissing(true) }, () => live && setMissing(true))
    addEventListener('pagehide', leaveDocument)
    return () => { live = false; removeEventListener('pagehide', leaveDocument); closeDocument() }
  }, [id, kind, setMissing])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const editor = getEditor(), k = e.key.toLowerCase()
      if (!editor || !(e.ctrlKey || e.metaKey)) return
      const inText = editor.view.hasFocus()
      const run = (fn: () => void) => { e.preventDefault(); fn() }
      if (k === 's') run(() => void saveNow())
      else if (k === 'e' && e.shiftKey) run(() => setDialog('export'))
      else if (k === 'p') run(() => { setDialog('export'); toast('Download the PDF and print it, so the pages come out as they are here') })
      else if (k === 'k' && inText) run(() => document.getElementById('doc-link')?.click())
      else if (!inText && !isTyping(e.target)) {
        if (k === 'z') run(() => (e.shiftKey ? editor.commands.redo() : editor.commands.undo()))
        else if (k === 'y') run(() => editor.commands.redo())
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const editor = getEditor()
  if (open !== id || !editor) return <PageLoader label="Opening document" />

  const copy = async () => { await saveNow(); const d = await duplicateDesign(id); if (d) { void go(designPath(d)); toast('You are now editing the copy', 'success') } }
  const pack = async () => { await saveNow(); const d = useLibrary.getState().designs.find((x) => x.id === id); if (d) await downloadPackage(d).catch((e) => toast(errorMessage(e), 'error')) }
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-1 px-2 sm:gap-1.5 sm:px-3">
        <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
        <Menu width={252} trigger={({ open: o, toggle }) => <IconButton icon={MenuIcon} label="File menu" aria-expanded={o} onClick={toggle} />}>
          <MenuItem icon={FilePlus2} onSelect={() => useUi.getState().setCreateOpen(true)}>New design</MenuItem>
          <MenuItem icon={CopyPlus} onSelect={() => void copy()}>Make a copy</MenuItem>
          <MenuItem icon={FileDown} onSelect={() => void pack()}>Save as .canvio file</MenuItem>
          <MenuItem icon={Download} hint="Ctrl Shift E" onSelect={() => setDialog('export')}>Download</MenuItem>
          <MenuItem icon={Share2} onSelect={() => setDialog('share')}>Share</MenuItem>
          {account && <MenuItem icon={History} onSelect={() => void saveNow().then(() => setDialog('history'))}>History</MenuItem>}
          <MenuDivider />
          {(!design?.online || design.online.level === 'manage') && <MenuItem icon={Trash2} danger onSelect={() => void saveNow().then(() => trashDesign(id)).then(() => go('/'))}>Delete document</MenuItem>}
          <ThemeItems />
        </Menu>
        <TitleField value={title} onCommit={rename} />
        <UndoRedo editor={editor} />
        <SaveState status={status} />
        <div className="ml-auto flex items-center gap-1.5">
          <Company />
          {design?.online && <IconButton icon={MessageSquare} label="Comments" active={comments} onClick={() => setComments(!comments)} />}
          <Button size="sm" className="h-9 max-sm:px-2.5" aria-label="Share" onClick={() => setDialog('share')}><Share2 size={15} /><span className="hidden sm:inline">Share</span></Button>
          <Button size="sm" variant="primary" className="h-9 max-sm:px-2.5" aria-label="Download" onClick={() => setDialog('export')}><Download size={15} /><span className="hidden sm:inline">Download</span></Button>
        </div>
      </header>
      <Toolbar />
      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <Panels />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col"><Stage onPage={setPage} /><StatusBar editor={editor} page={page} /></div>
        <WholeComments id={id} open={comments} onOpen={setComments} />
      </div>
      {dialog === 'export' && <DownloadDialog onClose={() => setDialog(null)} />}
      {dialog === 'share' && <Suspense><ShareDialog designId={id} onClose={() => setDialog(null)} beforeExport={saveNow} /></Suspense>}
      {dialog === 'history' && <Suspense><HistoryDialog designId={id} before={saveNow} onClose={() => setDialog(null)} /></Suspense>}
      {createOpen && <CreateDialog onClose={() => useUi.getState().setCreateOpen(false)} />}
    </div>
  )
}
