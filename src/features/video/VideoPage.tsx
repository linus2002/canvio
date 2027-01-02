import { CalendarClock, Download, Globe, History, MessageSquare, Redo2, Share2, SlidersHorizontal, Undo2 } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Button, IconButton, Logo, PageLoader } from '@/components/ui'
import { SaveState, TitleField } from '@/editor/toolbar/TopBar'
import { useTitle, useAgain } from '@/hooks'
import { holdProject } from '@/stores/cloud'
import { isPicture } from '@/services/assets'
import { loadDesignFonts } from '@/services/fonts'
import { MissingProject, OnlineGate } from '@/features/online/OnlineGate'
import { Company, WholeComments } from '@/features/online/WholeParts'
import { useWhole, windowLeft } from '@/features/online/whole'
import { useLibrary } from '@/stores/library'
import { useWorkspace } from '@/stores/workspace'
import { droppedAssets, hasAssets, joinWorkspace } from '@/features/assets/workspace'
import { cx, isTyping } from '@/utils'
import { ExportChip, ExportDialog, offerAgain } from './ExportDialog'
import { Library } from './Library'
import { EditorPreview } from './Preview'
import { Properties } from './Properties'
import { Timeline } from './Tracks'
import { stopPicking, usePick } from './clipTools'
import { JobCard } from './Work'
import { usePlayback } from './player'
import { addMedia, duplicateSelected, flushVideo, getPlayer, leaveVideo, muteSelected, openVideo, redo, removeSelected, rename, saveVideoNow, splitSelected, undo, useVideo } from './store'

const VideoPublish = lazy(() => import('./VideoPublish'))
const HistoryDialog = lazy(() => import('@/features/online/HistoryDialog'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))

export default function VideoPage() {
  const { id = '' } = useParams()
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const [missing, setMissing] = useState(false), again = useAgain(id, () => useVideo.getState().status === 'saved')
  useEffect(() => setMissing(false), [id])
  if (!design || missing) return <MissingProject id={id} what="video" />
  return <OnlineGate design={design}><Cutter key={again} id={id} setMissing={setMissing} /></OnlineGate>
}

function Cutter({ id, setMissing }: { id: string; setMissing: (m: boolean) => void }) {
  const go = useNavigate(), wanted = (useLocation().state as { open?: string } | null)?.open
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const account = useWorkspace((s) => s.phase !== 'off' && s.phase !== 'checking'), sent = useWhole((s) => s.sent)
  const [comments, setComments] = useState(false)
  useEffect(() => { if (sent && useVideo.getState().status === 'offline') useVideo.setState({ status: 'saved' }) }, [sent])
  const { title, status, canUndo, canRedo, id: open } = useVideo()
  const [dialog, setDialog] = useState<'export' | 'share' | 'history' | 'publish' | null>(() => windowLeft<'share' | 'history' | 'publish'>(id) ?? (wanted === 'download' ? 'export' : wanted === 'publish' ? 'publish' : null))
  const [props, setProps] = useState(false)
  const closeDialog = useCallback(() => setDialog(null), [])
  useTitle(title || 'Video')
  useEffect(() => holdProject(id), [id])
  useEffect(() => joinWorkspace({ label: 'Add to video', accepts: (a) => a.type === 'video' || a.type === 'audio' || isPicture(a), insert: addMedia }), [])
  useEffect(() => {
    let live = true
    void loadDesignFonts()
    void openVideo(id).then((ok) => { if (live) { setMissing(!ok); if (ok) void offerAgain(id) } })
    addEventListener('pagehide', leaveVideo)
    return () => { live = false; removeEventListener('pagehide', leaveVideo); flushVideo(); useVideo.setState({ id: '' }) }
  }, [id, setMissing])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, slider = el.matches?.('[type=range]')
      if ((isTyping(el) && !slider && !el.matches('[type=checkbox]')) || document.querySelector('dialog[open]')) return
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      const run = (fn: () => void) => { e.preventDefault(); fn() }
      const jump = (t: number) => run(() => getPlayer()?.seek(t))
      if (mod && k === 'z') run(e.shiftKey ? redo : undo)
      else if (mod && k === 'y') run(redo)
      else if (mod && k === 'd') run(duplicateSelected)
      else if (mod || e.altKey) return
      else if (k === ' ' && !el.closest('button, summary, [type=checkbox], [role=menu]')) run(() => getPlayer()?.toggle())
      else if (k === 's') run(splitSelected)
      else if (k === 'm') run(muteSelected)
      else if (k === 'delete' || k === 'backspace') run(removeSelected)
      else if (k === 'escape') { if (usePick.getState().id) stopPicking(); else useVideo.setState({ selected: null }) }
      else if (slider || el.closest('[role=separator]')) return
      else if (k === 'home') jump(0)
      else if (k === 'end') jump(Infinity)
      else if (k === 'arrowleft' || k === 'arrowright') jump(usePlayback.getState().time + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  if (open !== id) return <PageLoader />
  return (
    <div className="flex h-dvh flex-col overflow-hidden"
      onDragOver={(e) => { if (hasAssets(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={(e) => { if (hasAssets(e)) { e.preventDefault(); addMedia(droppedAssets(e, useLibrary.getState().assets)) } }}>
      <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-1.5 px-3">
        <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
        <TitleField value={title} onCommit={rename} />
        <IconButton icon={Undo2} label="Undo" disabled={!canUndo} onClick={undo} />
        <IconButton icon={Redo2} label="Redo" disabled={!canRedo} onClick={redo} />
        <SaveState status={status} />
        <div className="ml-auto flex items-center gap-1.5">
          <Company />
          {design?.online && <IconButton icon={MessageSquare} label="Comments" active={comments} onClick={() => setComments(!comments)} />}
          {account && <IconButton icon={History} label="History" onClick={() => void saveVideoNow().then(() => setDialog('history'))} />}
          <IconButton icon={CalendarClock} label="Post to social media" className="max-sm:hidden" onClick={() => void saveVideoNow().then(() => go(`/social/new?design=${id}`))} />
          <IconButton icon={Globe} label="Publish" onClick={() => void saveVideoNow().then(() => setDialog('publish'))} />
          <ExportChip onOpen={() => setDialog('export')} />
          <IconButton icon={SlidersHorizontal} label="Settings" className="lg:hidden" active={props} onClick={() => setProps(!props)} />
          <Button size="sm" className="h-9" aria-label="Share" onClick={() => setDialog('share')}><Share2 size={15} /><span className="hidden sm:inline">Share</span></Button>
          <Button size="sm" variant="primary" className="h-9" aria-label="Download" onClick={() => setDialog('export')}><Download size={15} /><span className="hidden sm:inline">Download</span></Button>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <Library />
        <main className="grid min-h-0 min-w-0 flex-1 overflow-hidden bg-stage p-5 max-md:p-2.5 relative"><EditorPreview /><JobCard /></main>
        <div className={cx('contents', !props && 'max-lg:hidden')}><Properties onClose={() => setProps(false)} /></div>
        <WholeComments id={id} open={comments} onOpen={setComments} />
      </div>
      <Timeline />
      {dialog === 'export' && <ExportDialog onClose={closeDialog} />}
      {dialog === 'publish' && <Suspense><VideoPublish id={id} onClose={closeDialog} /></Suspense>}
      {dialog === 'share' && <Suspense><ShareDialog designId={id} onClose={closeDialog} beforeExport={saveVideoNow} /></Suspense>}
      {dialog === 'history' && <Suspense><HistoryDialog designId={id} before={saveVideoNow} onClose={closeDialog} /></Suspense>}
    </div>
  )
}
