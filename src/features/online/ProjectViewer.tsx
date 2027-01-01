import { sizeOf } from '@/editor/pages/layout'
import { ChevronLeft, ChevronRight, Copy, MessageSquare, MonitorPlay, Play, Share2 } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button, IconButton, Logo, PageLoader, Spinner } from '@/components/ui'
import { PageScene, boardPage, boxesOf } from '@/editor/canvas/render'
import { CommentsPanel } from '@/features/collaboration/CommentsPanel'
import { useCommentStore, useComments } from '@/features/collaboration/comments'
import { designPath } from '@/features/projects/actions'
import { useTitle } from '@/hooks'
import { atLeast } from '@/services/workspace/api'
import { duplicateDesign, useLibrary } from '@/stores/library'
import { useWorkspace } from '@/stores/workspace'
import type { CommentThread, PageDoc } from '@/types'
import { cx } from '@/utils'
import { MarkLayer, PeersBar, PinLayer, PresenceLayer, type Box, type View } from './layers'
import { Avatar } from './parts'
import type { SheetHandle } from '@/features/sheets/SheetViewer'
import type { Seen, Shown } from './useProject'

const VideoViewer = lazy(() => import('@/features/video/Preview').then((m) => ({ default: m.VideoViewer })))
const DocumentViewer = lazy(() => import('@/features/documents/DocumentViewer'))
const EmailViewer = lazy(() => import('@/features/email/EmailViewer'))
const ReviewButton = lazy(() => import('@/features/email/Review'))
const SheetViewer = lazy(() => import('@/features/sheets/SheetViewer'))
const PlayDialog = lazy(() => import('@/features/interactive/PlayDialog'))
const Presenter = lazy(() => import('@/features/presentations/Presenter'))
const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))

/** Follows `?comment=` in the address, which notifications link to, once the comments are there. */
export function useCommentLink(threads: CommentThread[], open: (t: CommentThread) => void): void {
  const [query, setQuery] = useSearchParams(), wanted = query.get('comment'), go = useRef(open)
  go.current = open
  useEffect(() => {
    const t = wanted && threads.find((x) => x.id === wanted || x.replies.some((r) => r.id === wanted))
    if (!t) return
    useCommentStore.setState({ active: t.id })
    go.current(t)
    setQuery((q) => { q.delete('comment'); return q }, { replace: true })
  }, [wanted, threads, setQuery])
}

const NONE: CommentThread[] = []

/** One page, drawn again whenever it changes, with other people's cursors and the comments on it. */
function LivePage({ page, width, height, board, seen, threads, label, onOpen }: { page: PageDoc; width: number; height: number; board: boolean; seen: Seen; threads: CommentThread[]; label: string; onOpen: (t: CommentThread) => void }) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const [drawn, setDrawn] = useState<{ width: number; height: number; x: number; y: number; boxes: Map<string, Box> }>()
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(host.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    let live = true
    void (async () => {
      const b = board ? await boardPage(page) : { page, width, height, x: 0, y: 0 }
      const scale = Math.min(2, 1800 / Math.max(b.width, b.height)), scene = await PageScene.create(b.page, b.width, b.height, scale)
      scene.draw()
      const from = scene.canvas.lowerCanvasEl, to = canvas.current
      if (live && to) {
        to.width = from.width; to.height = from.height
        to.getContext('2d')!.drawImage(from, 0, 0)
        setDrawn({ width: b.width, height: b.height, x: b.x, y: b.y, boxes: boxesOf(scene.canvas) })
      }
      scene.dispose()
    })().catch(() => undefined)
    return () => { live = false }
  }, [page, width, height, board, seen.files])
  const zoom = drawn && room.w ? Math.min(room.w / drawn.width, room.h / drawn.height, 1.5) : 0
  // Boards are cut to what is on them, so their pages start somewhere else.
  const view: View = { zoom, x: (drawn?.x ?? 0) * zoom, y: (drawn?.y ?? 0) * zoom }
  const boxOf = (id: string): Box | undefined => { const b = drawn?.boxes.get(id); return b && { ...b, left: b.left - drawn!.x, top: b.top - drawn!.y } }
  const tell = (e: React.PointerEvent, pointer: boolean) => { if (!zoom) return; const r = e.currentTarget.getBoundingClientRect(); seen.at({ pageId: page.id, x: (e.clientX - r.left - view.x) / zoom, y: (e.clientY - r.top - view.y) / zoom, pointer, selected: [], editing: null }) }
  return (
    <div ref={host} className="relative grid min-h-0 w-full flex-1 place-items-center">
      <div className="relative bg-white shadow-lift" style={{ width: (drawn?.width ?? 0) * zoom, height: (drawn?.height ?? 0) * zoom }} onPointerMove={(e) => tell(e, true)} onPointerLeave={(e) => tell(e, false)}>
        <canvas ref={canvas} role="img" aria-label={label} className="size-full" />
        {zoom > 0 && <>
          <PresenceLayer peers={seen.peers} pageId={page.id} view={view} boxOf={boxOf} />
          <PinLayer threads={threads} pageId={page.id} view={view} boxOf={boxOf} onOpen={onOpen} />
          <MarkLayer pageId={page.id} view={() => view} />
        </>}
      </div>
      {!drawn && <div className="absolute"><Spinner label="Drawing the page" /></div>}
    </div>
  )
}

/** A project someone may look at, and perhaps comment on. It changes as others edit it. */
export function ProjectViewer({ p, seen, notice }: { p: Shown; seen: Seen; notice?: ReactNode }) {
  const go = useNavigate(), { pathname } = useLocation()
  const me = useWorkspace((s) => s.me), mine = useLibrary((s) => s.designs.some((d) => d.id === p.id))
  const [i, setI] = useState(0), [panel, setPanel] = useState(() => innerWidth >= 1024), [presenting, setPresenting] = useState<{ pages: PageDoc[]; width: number; height: number } | null>(null), [sharing, setSharing] = useState(false), [trying, setTrying] = useState(false)
  const box = useRef<HTMLElement>(null), [room, setRoom] = useState(() => Math.min(980, innerWidth - 32))
  const threads = useComments(p.id)
  const [book, setBook] = useState<SheetHandle | null>(null), [cell, setCell] = useState<{ sheet: string; id: string; name: string } | null>(null)
  const c = seen.content, pages = c?.pages ?? [], at = Math.min(i, Math.max(0, pages.length - 1)), page = pages[at], pageId = page?.id ?? ''
  const says = !!me && atLeast(p.level, 'comment')
  useTitle(c?.title ?? p.title)
  const { at: tell } = seen
  useEffect(() => { if (pageId) tell({ pageId, x: 0, y: 0, pointer: false, selected: [], editing: null }) }, [pageId, tell])
  useEffect(() => { const fit = () => setRoom(Math.min(980, (box.current?.clientWidth ?? innerWidth) - 32)); fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit) }, [panel, !c])
  useEffect(() => { if (cell) tell({ pageId: cell.sheet, x: 0, y: 0, pointer: false, selected: [cell.id], editing: null }) }, [cell, tell])
  const jump = (t: CommentThread) => { if (c?.sheet) return book?.go(t.pageId, t.objectId); const n = pages.findIndex((x) => x.id === t.pageId); if (n >= 0) setI(n) }
  const openThread = (t: CommentThread) => { useCommentStore.setState({ active: t.id }); setPanel(true); jump(t) }
  useCommentLink(c && (!c.sheet || book) ? threads : NONE, openThread)
  const stopTrying = useCallback(() => setTrying(false), [])
  const present = async () => { const b = p.kind === 'whiteboard' && pages[0] ? await boardPage(pages[0]) : null; setPresenting(b ? { pages: [b.page], width: b.width, height: b.height } : { pages, width: c!.width, height: c!.height }) }
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-stage">
      <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-2 px-3">
        <Link to="/" aria-label="CANVIO home" className="rounded-lg"><Logo compact /></Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{c?.title ?? p.title} <span className="font-normal text-soft">{p.owner ? `by ${p.owner.name}, ` : ''}{atLeast(p.level, 'edit') ? 'watching' : p.level === 'comment' ? 'you can comment' : 'view only'}</span></h1>
        <PeersBar peers={seen.peers} pages={c?.sheet ? book?.sheets ?? [] : pages} named={!!c?.sheet} holder={seen.turn?.holder?.id} onGo={(id) => c?.sheet ? book?.go(id, seen.peers.find((x) => x.pageId === id)?.selected?.[0]) : setI(Math.max(0, pages.findIndex((x) => x.id === id)))} />
        {(p.kind === 'email' || p.kind === 'design') && mine && <Suspense><ReviewButton id={p.id} quiet={p.kind === 'design'} /></Suspense>}
        <IconButton icon={MessageSquare} label="Comments" active={panel} onClick={() => setPanel(!panel)} />
        {mine && <Button size="sm" className="h-9 max-sm:px-2.5" aria-label="Make a copy" onClick={() => void duplicateDesign(p.id).then((d) => d && go(designPath(d)))}><Copy size={15} /><span className="hidden md:inline">Make a copy</span></Button>}
        {mine && <Button size="sm" className="h-9 max-sm:px-2.5" aria-label="Share" onClick={() => setSharing(true)}><Share2 size={15} /><span className="hidden md:inline">Share</span></Button>}
        {pages.length > 0 && (c?.play ? <Button size="sm" variant="primary" className="h-9 max-sm:px-2.5" aria-label="Try it" onClick={() => setTrying(true)}><Play size={15} /><span className="hidden md:inline">Try it</span></Button>
          : <Button size="sm" variant="primary" className="h-9 max-sm:px-2.5" aria-label="Present" onClick={() => void present()}><MonitorPlay size={15} /><span className="hidden md:inline">Present</span></Button>)}
      </header>
      {(notice || (seen.link === 'offline' && c)) && <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-card px-4 py-2 text-[13px]">{notice ?? 'No connection. You see the project as it was, and it updates by itself when the connection is back.'}</div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main ref={box} className={cx('thin-scroll flex min-h-0 min-w-0 flex-1 flex-col items-center gap-3 overflow-y-auto', !c?.sheet && 'p-4')}>
          {!c && <div className="grid flex-1 place-items-center"><Spinner label="Opening the project" /></div>}
          {c?.document && <Suspense fallback={<PageLoader />}><DocumentViewer document={c.document} width={room} /></Suspense>}
          {c?.video && <Suspense><VideoViewer doc={c.video} width={c.width} height={c.height} /></Suspense>}
          {c?.email && <Suspense fallback={<PageLoader />}><EmailViewer email={c.email} width={room} /></Suspense>}
          {c?.sheet && <Suspense fallback={<PageLoader />}><SheetViewer sheet={c.sheet} people={seen.peers} threads={threads} onOpen={setBook} onPlace={setCell} /></Suspense>}
          {c && page && <LivePage key={page.id} page={page} width={sizeOf(page, c).width} height={sizeOf(page, c).height} board={p.kind === 'whiteboard'} seen={seen} threads={threads} label={`${c.title}, page ${at + 1}`} onOpen={openThread} />}
          {pages.length > 1 && <div className="flex shrink-0 items-center gap-2 rounded-xl bg-card px-2 py-1 text-sm shadow-sm"><IconButton icon={ChevronLeft} label="Previous page" tip="none" disabled={at === 0} onClick={() => setI(at - 1)} /><span className="tabular-nums">{at + 1} of {pages.length}</span><IconButton icon={ChevronRight} label="Next page" tip="none" disabled={at === pages.length - 1} onClick={() => setI(at + 1)} /></div>}
        </main>
        {panel && (
          <aside aria-label="Comments" className="thin-scroll max-h-[42dvh] w-full shrink-0 overflow-y-auto border-line bg-card p-4 max-lg:border-t lg:max-h-none lg:w-80 lg:border-l">
            <h2 className="mb-3 font-semibold">Comments</h2>
            {!me && <p className="mb-4 rounded-xl bg-ground p-3 text-[13px] text-soft"><Link className="font-medium text-brand-deep hover:underline" to={`/signin?next=${encodeURIComponent(pathname)}`}>Sign in</Link> to comment or edit, if this link allows it.</p>}
            <CommentsPanel designId={p.id} pages={pages} pageId={cell?.sheet ?? pageId} objectId={cell?.id} objectName={cell?.name} readOnly={!says} manage={p.level === 'manage'} canMark={!!page} onJump={jump} placeOf={c?.sheet ? book?.placeOf : undefined} />
          </aside>
        )}
      </div>
      {presenting && <Suspense><Presenter {...presenting} start={at} onClose={() => setPresenting(null)} /></Suspense>}
      {trying && c && <Suspense><PlayDialog sample={{ title: c.title, pages, base: c }} onClose={stopTrying} /></Suspense>}
      {sharing && <Suspense><ShareDialog designId={p.id} onClose={() => setSharing(false)} /></Suspense>}
    </div>
  )
}

export const TurnNotice = ({ seen }: { seen: Seen }) => {
  const me = useWorkspace((s) => s.me?.id), h = seen.turn?.holder
  if (!h) return null
  return <><Avatar person={{ id: h.userId, name: h.name, picture: h.picture }} size={22} /><span>{h.userId === me ? 'You have this open for editing in another window. Close it there to edit here.' : `${h.name} is editing. You can edit as soon as ${h.name} is done.`}</span></>
}
