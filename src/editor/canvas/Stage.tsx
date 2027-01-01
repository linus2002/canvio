import type { Point } from 'fabric'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Spinner } from '@/components/ui'
import { DRAG_TYPE, insert, type Insert } from '@/editor/elements/insert'
import { joinSession } from '@/features/collaboration/session'
import { useCommentStore, useComments } from '@/features/collaboration/comments'
import { useCommentLink } from '@/features/online/ProjectViewer'
import { MarkLayer, PinLayer, PresenceLayer } from '@/features/online/layers'
import { joinOnline } from '@/features/online/live'
import type { CommentThread } from '@/types'
import { useEditor, type InspectorId, type PanelId } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { useTheme } from '@/services/theme'
import { uploadFiles } from '@/stores/uploads'
import { droppedAssets, hasAssets } from '@/features/assets/workspace'
import { cx } from '@/utils'
import { EditorController, editorOrNull, setEditor } from './EditorController'
import { placeAssets } from './placeAssets'
import { Rulers } from './Rulers'
import { nearby } from '@/editor/pages/layout'
import { PageBars } from '@/editor/pages/PageBars'
import { PageOverview } from '@/editor/pages/PageOverview'
import { usePlaces } from '@/editor/pages/usePlaces'

const boxOf = (id: string) => editorOrNull()?.boxOf(id)

/** Roughly where an element of a page that is not on the canvas is, from what is stored. */
function storedBox(pageId: string, id: string) {
  const o = useEditor.getState().pages.find((p) => p.id === pageId)?.objects.find((x) => x.id === id), n = (v: unknown, d = 0) => (typeof v === 'number' ? v : d)
  return o && { left: n(o.left), top: n(o.top), width: n(o.width) * n(o.scaleX, 1), height: n(o.height) * n(o.scaleY, 1) }
}

/** The other pages in view, each with its own place, for what people and comments show on them. */
function useOtherViews(on: boolean): { id: string; view: { zoom: number; x: number; y: number } }[] {
  const at = usePlaces()
  return on ? nearby(at.slots, at.y, at.room).filter((s) => s.id !== at.pageId).map((s) => ({ id: s.id, view: { zoom: at.zoom, x: at.x + s.left, y: at.y + s.top } })) : []
}

function OtherCursors() {
  const peers = useEditor((s) => s.peers), views = useOtherViews(true)
  return views.map((v) => peers.some((p) => p.pageId === v.id) && <PresenceLayer key={v.id} peers={peers} pageId={v.id} view={v.view} boxOf={(id) => storedBox(v.id, id)} />)
}

/** Other people's cursors and selections, positioned from the shared viewport. */
function Cursors() {
  // With nobody else here, panning does not have to touch this layer at all. Moved elements move their frames, hence `pages`.
  const { peers, view, pageId } = useEditor(useShallow((s) => ({ peers: s.peers, view: s.peers.length ? s.view : null, pageId: s.pageId, pages: s.peers.length ? s.pages : null, loading: s.loading })))
  const many = useEditor((s) => s.pages.length > 1)
  return view && <><PresenceLayer peers={peers} pageId={pageId} view={view} boxOf={boxOf} />{many && <OtherCursors />}</>
}

export function showThread(t: CommentThread): void {
  useEditor.setState({ inspector: 'comments' })
  const s = useEditor.getState()
  if (s.pages.some((p) => p.id === t.pageId) && s.pageId !== t.pageId) void editorOrNull()?.goToPage(t.pageId)
}
function OtherPins({ threads, onOpen }: { threads: CommentThread[]; onOpen: (t: CommentThread) => void }) {
  return useOtherViews(true).map((v) => threads.some((t) => t.pageId === v.id && !t.resolved) && <PinLayer key={v.id} threads={threads} pageId={v.id} view={v.view} boxOf={(id) => storedBox(v.id, id)} onOpen={onOpen} />)
}
/** Comments on this page, and the click that places a new one. */
function Pins({ designId }: { designId: string }) {
  const threads = useComments(designId), any = threads.some((t) => !t.resolved && (t.objectId || t.x !== undefined))
  const spot = useCommentStore((s) => !!s.spot)
  const { view, pageId, loading, time } = useEditor(useShallow((s) => ({ view: any || spot ? s.view : null, pageId: s.pageId, pages: any ? s.pages : null, loading: s.loading, time: s.time !== null })))
  useCommentLink(loading ? NONE : threads, showThread)
  const open = (t: CommentThread) => { useCommentStore.setState({ active: t.id }); showThread(t) }
  // A comment belongs to the page that was clicked, whichever one is open.
  const place = (x: number, y: number) => { const s = useEditor.getState(), hit = editorOrNull()?.pageView.at(x, y); if (hit && hit.id !== s.pageId) void editorOrNull()?.goToPage(hit.id, false); return hit && { pageId: hit.id, x: hit.point.x, y: hit.point.y } }
  return <>
    {view && !loading && !time && <PinLayer threads={threads} pageId={pageId} view={view} boxOf={boxOf} onOpen={open} />}
    {any && !time && <OtherPins threads={threads} onOpen={open} />}
    <MarkLayer pageId={pageId} view={() => useEditor.getState().view} place={place} />
  </>
}
const NONE: CommentThread[] = []

const RulerGuides = lazy(() => import('@/features/print/RulerGuides').then((m) => ({ default: m.RulerGuides })))

/** A design that goes online is opened afresh. What was open around it, such as the share dialog, stays. */
let around: { id: string; at: number; dialog: 'share' | 'history' | 'publish' | null; inspector: InspectorId | null; panel: PanelId | null; pageId: string } | null = null

export function Stage({ designId, onMissing }: { designId: string; onMissing: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const loading = useEditor((s) => s.loading)
  const rulers = useEditor((s) => s.rulers), paper = useEditor((s) => !!s.base.print)
  const overview = useEditor((s) => s.overview)
  const joining = useEditor((s) => s.link === 'joining')
  const [over, setOver] = useState(false)

  useEffect(() => {
    const el = document.createElement('canvas')
    host.current!.append(el)
    const c = new EditorController(el, host.current!, designId)
    setEditor(c)
    if (import.meta.env.DEV) Object.assign(window, { __editor: c })
    let leave: (() => void) | undefined
    let live = true
    void c.open().then((ok) => {
      if (!live) return
      if (ok && around?.id === designId && Date.now() - around.at < 5000) {
        const { dialog, inspector, panel, pageId } = around
        useEditor.setState({ dialog, inspector, panel })
        if (useEditor.getState().pages.some((p) => p.id === pageId)) void c.goToPage(pageId, false).then(() => c.pageView.scrollTo(pageId, false))
      }
      around = null
      if (ok) leave = useLibrary.getState().designs.find((d) => d.id === designId)?.online ? joinOnline(designId, c) : joinSession(designId, c)
      else onMissing()
    })
    const holder = host.current!
    return () => {
      live = false
      const s = useEditor.getState()
      if (s.designId === designId) around = { id: designId, at: Date.now(), dialog: s.dialog === 'share' || s.dialog === 'history' || s.dialog === 'publish' ? s.dialog : null, inspector: s.inspector, panel: s.panel, pageId: s.pageId }
      leave?.()
      setEditor(null)
      void c.dispose().finally(() => holder.replaceChildren(...[...holder.children].filter((n) => !n.contains(el))))
    }
  }, [designId])
  const dark = useTheme((s) => s.dark)
  useEffect(() => editorOrNull()?.canvas.requestRenderAll(), [dark])

  return (
    <div
      className="relative min-h-0 flex-1 bg-stage"
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE) || hasAssets(e) || e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => {
        setOver(false)
        const ed = editorOrNull()
        if (!ed) return
        // Dropped things go to the page they were dropped on.
        const drop = (put: (at: Point) => unknown) => { e.preventDefault(); void ed.pageAt(e.clientX, e.clientY).then(put) }
        const data = e.dataTransfer.getData(DRAG_TYPE)
        if (data) drop((at) => insert(JSON.parse(data) as Insert, at))
        else if (hasAssets(e)) { const list = droppedAssets(e, useLibrary.getState().assets); drop((at) => placeAssets(list, at)) }
        else if (e.dataTransfer.files.length) { const files = [...e.dataTransfer.files]; drop((at) => uploadFiles(files).then((a) => placeAssets(a, at))) }
      }}
    >
      <div ref={host} id="workspace" data-testid="stage" className="absolute inset-0 overflow-hidden" />
      {rulers && <Rulers />}
      {rulers && paper && !loading && <Suspense><RulerGuides /></Suspense>}
      <Cursors />
      <Pins designId={designId} />
      <PageBars />
      {overview && <PageOverview />}
      {loading && <div className="late absolute right-4 top-3 rounded-lg bg-card px-3 py-1.5 shadow-sm"><Spinner label="Loading page" /></div>}
      {/* Until the shared document has arrived there is nothing yet that an edit could be written into. */}
      {joining && <div className="absolute inset-0 grid place-items-center bg-stage/60"><div className="rounded-lg bg-card px-4 py-2.5 shadow-sm"><Spinner label="Opening the shared project" /></div></div>}
      <div className={cx('pointer-events-none absolute inset-2 rounded-xl border-2 border-dashed border-brand transition-opacity', over ? 'opacity-100' : 'opacity-0')} />
    </div>
  )
}
