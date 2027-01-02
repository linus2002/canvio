import { Guard } from '@/components/ui/Guard'
import { toast } from '@/stores/ui'
import { Suspense, lazy, useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { useTitle } from '@/hooks'
import { holdProject } from '@/stores/cloud'
import { useEditor } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { designPath } from '@/features/projects/actions'
import { ContextMenu } from './canvas/ContextMenu'
import { editorOrNull } from './canvas/EditorController'
import { Stage } from './canvas/Stage'
import { placeAssets } from './canvas/placeAssets'
import { useShortcuts } from './canvas/useShortcuts'
import { MissingProject, OnlineGate } from '@/features/online/OnlineGate'
import type { DesignMeta } from '@/types'
import { joinWorkspace } from '@/features/assets/workspace'
import { Inspector } from './layers/Inspector'
import { PageStrip, SlideRail } from './pages/PageStrip'
import { SidePanel } from './sidebar/SidePanel'
import { placeInDesign } from '@/features/discover/place'
import { ContextBar } from './toolbar/ContextBar'
import { boardPage } from './canvas/render'
import { TopBar } from './toolbar/TopBar'

const Timeline = lazy(() => import('./timeline/Timeline').then((m) => ({ default: m.Timeline })))
const ExportDialog = lazy(() => import('./export/ExportDialog'))
const ResizeDialog = lazy(() => import('./toolbar/ResizeDialog'))
const PrintDialog = lazy(() => import('@/features/print/PrintDialog'))
const PlayDialog = lazy(() => import('@/features/interactive/PlayDialog'))
const PublishDialog = lazy(() => import('@/features/interactive/PublishDialog'))
const ReviewDialog = lazy(() => import('@/features/email/Review').then((m) => ({ default: m.ReviewDialog })))
const ShortcutsDialog = lazy(() => import('./toolbar/ShortcutsDialog'))
const CropDialog = lazy(() => import('./images/CropDialog'))
const PhotoLab = lazy(() => import('@/editor/photo/PhotoLab'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))
const HistoryDialog = lazy(() => import('@/features/online/HistoryDialog'))
const TransferDialog = lazy(() => import('@/features/transfer/TransferDialog'))
const Presenter = lazy(() => import('@/features/presentations/Presenter'))

function Present() {
  const { pages, pageId, base: { width, height }, kind } = useEditor.getState()
  // A whiteboard has no page edges, so what is on it becomes one page that fills the screen.
  const [deck, setDeck] = useState(kind === 'whiteboard' ? null : { pages, width, height })
  useEffect(() => {
    if (deck) return
    let live = true
    void boardPage(pages[0]).then((b) => live && setDeck({ pages: [b.page], width: b.width, height: b.height }))
    return () => { live = false }
  }, [deck, pages])
  if (!deck) return null
  return <Presenter {...deck} start={Math.max(0, deck.pages.findIndex((p) => p.id === pageId))} onClose={() => useEditor.setState({ presenting: false })} />
}

function Dialogs() {
  const dialog = useEditor((s) => s.dialog), presenting = useEditor((s) => s.presenting), designId = useEditor((s) => s.designId)
  const close = () => useEditor.setState({ dialog: null })
  return (
    <Suspense>
      {dialog === 'export' && <ExportDialog onClose={close} />}
      {(dialog === 'resize' || dialog === 'resizePage') && <ResizeDialog onlyPage={dialog === 'resizePage'} onClose={close} />}
      {dialog === 'print' && <PrintDialog onClose={close} />}
      {dialog === 'play' && <PlayDialog onClose={close} />}
      {dialog === 'publish' && designId && <PublishDialog designId={designId} onClose={close} />}
      {dialog === 'review' && designId && <ReviewDialog id={designId} before={async () => editorOrNull()?.flush()} onClose={close} />}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={close} />}
      {dialog === 'crop' && <CropDialog onClose={close} />}
      {(dialog === 'cutout' || dialog === 'select' || dialog === 'retouch' || dialog === 'size') && <PhotoLab start={dialog === 'cutout' ? 'background' : dialog} onClose={close} />}
      {dialog === 'share' && designId && <ShareDialog designId={designId} onClose={close} beforeExport={() => editorOrNull()?.flush()} />}
      {dialog === 'history' && designId && <HistoryDialog designId={designId} onClose={close} before={() => editorOrNull()?.flush()} />}
      {dialog === 'transfer' && <TransferDialog onClose={close} />}
      {presenting && <Present />}
    </Suspense>
  )
}

export default function EditorPage() {
  const { id = '' } = useParams()
  const design = useLibrary((s) => s.designs.find((d) => d.id === id))
  const [missing, setMissing] = useState(false)
  useEffect(() => setMissing(false), [id])
  if (!design || missing) return <MissingProject id={id} what="design" />
  if (!location.pathname.startsWith(`/${design.kind}/`)) return <Navigate to={designPath(design) + location.search} replace />
  return <OnlineGate design={design}><Workspace design={design} onMissing={() => setMissing(true)} /></OnlineGate>
}

const failed = () => { useEditor.setState({ dialog: null, presenting: false }); toast('This window stopped working. Your design is not affected.', 'error') }

function Workspace({ design, onMissing }: { design: DesignMeta; onMissing: () => void }) {
  const { id } = design
  const title = useEditor((s) => s.title)
  const timeline = useEditor((s) => s.timeline && s.kind !== 'whiteboard' && !s.fullscreen)
  const inspector = useEditor((s) => s.inspector), dialog = useEditor((s) => s.dialog)
  useTitle(title || design.title)
  useShortcuts()
  useEffect(() => holdProject(id), [id])
  useEffect(() => joinWorkspace({ label: 'Add to design', accepts: (a) => !['audio', 'font', 'docx', 'icc'].includes(a.type), insert: (l) => placeAssets(l), found: placeInDesign }), [])
  return (
    <div className="flex h-dvh flex-col overflow-hidden overscroll-none">
      <TopBar />
      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <SidePanel />
        <Guard what="The slide list"><SlideRail /></Guard>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Guard what="The toolbar"><ContextBar /></Guard>
          <Stage key={`${id}:${design.online ? 'online' : 'here'}`} designId={id} onMissing={onMissing} />
          {timeline && <Guard what="The timeline"><Suspense><Timeline /></Suspense></Guard>}
          <Guard what="The page list"><PageStrip /></Guard>
        </div>
        <Guard key={inspector ?? ''} what="This panel"><Inspector /></Guard>
      </div>
      <ContextMenu />
      <Guard key={dialog ?? ''} what="This window" onClose={failed}><Dialogs /></Guard>
    </div>
  )
}
