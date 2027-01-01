import { ChevronLeft, ChevronRight, Copy, MonitorPlay, Play } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton, Logo, PageLoader } from '@/components/ui'
import { sizeOf } from '@/editor/pages/layout'
import { boardPage, renderPage } from '@/editor/canvas/render'
import { useTitle } from '@/hooks'
import { ProjectViewer } from '@/features/online/ProjectViewer'
import { dropFiles, takeCard } from '@/features/online/projects'
import { useProject, type Shown } from '@/features/online/useProject'
import { api, setLinkInUse, type ProjectCard } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { errorMessage } from '@/utils'
import { duplicateDesign, loadContent, useLibrary } from '@/stores/library'
import type { DocumentDoc, EmailDoc, PageDoc, PlaySpec, VideoDoc, WorkbookDoc } from '@/types'
import { designPath } from '@/features/projects/actions'
import { CommentsPanel } from './CommentsPanel'

const VideoViewer = lazy(() => import('@/features/video/Preview').then((m) => ({ default: m.VideoViewer })))
const DocumentViewer = lazy(() => import('@/features/documents/DocumentViewer'))
const EmailViewer = lazy(() => import('@/features/email/EmailViewer'))
const SheetViewer = lazy(() => import('@/features/sheets/SheetViewer'))
const PlayDialog = lazy(() => import('@/features/interactive/PlayDialog'))
const Presenter = lazy(() => import('@/features/presentations/Presenter'))

const Dead = ({ text }: { text: string }) => {
  const go = useNavigate()
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center"><div>
      <h1 className="text-xl font-semibold">This link does not open here</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-soft">{text}</p>
      <Button variant="primary" className="mt-5" onClick={() => void go('/')}>Go home</Button>
    </div></main>
  )
}
function Guest({ p }: { p: Shown }) {
  const seen = useProject(p, false)
  if (seen.gone) return <Dead text="It may have been turned off, or its time is up. Ask the person who sent it for a new one." />
  return <ProjectViewer p={p} seen={seen} />
}
/** A link to a project in the online workspace. Someone with an account gets the project on their own list, a guest can look. */
function OnlineShared({ token }: { token: string }) {
  const { phase, me } = useWorkspace(useShallow((s) => ({ phase: s.phase, me: s.me?.id })))
  const [found, setFound] = useState<{ for: string; card?: ProjectCard; error?: string }>()
  const key = `${token} ${me ?? ''}`
  useEffect(() => {
    if (phase === 'checking' || phase === 'off') return
    let live = true
    setLinkInUse(me ? null : token)
    api<{ project: ProjectCard }>('GET', `/links/${encodeURIComponent(token)}`).then(async ({ project }) => { if (me) await takeCard(project); if (live) setFound({ for: key, card: project }) }, (e) => { if (live) setFound({ for: key, error: errorMessage(e) }) })
    // What a guest looked at does not stay on this computer.
    return () => { live = false; setLinkInUse(null); if (!me) void dropFiles((a) => a.online?.user === 'guest') }
  }, [token, me, phase, key])
  if (phase === 'off') return <Dead text="It may have been turned off, or the design is stored in a different browser. Ask the owner for the .canvio file instead." />
  if (found?.for !== key) return <PageLoader label="Opening the project" />
  if (!found.card) return <Dead text={found.error!} />
  const c = found.card
  if (me) return <Navigate to={`/${c.kind}/${c.id}`} replace />
  return <Guest p={{ id: c.id, title: c.title, kind: c.kind, width: c.width, height: c.height, level: c.level, owner: c.owner }} />
}

/** What a share link opens: read only, read with comments, or straight into the editor. */
export default function SharedPage() {
  const { token = '' } = useParams()
  return useLibrary((s) => s.designs.some((d) => !d.trashedAt && d.shares.some((x) => x.token === token))) ? <LocalShared token={token} /> : <OnlineShared token={token} />
}
function LocalShared({ token }: { token: string }) {
  const go = useNavigate()
  const design = useLibrary((s) => s.designs.find((d) => !d.trashedAt && d.shares.some((x) => x.token === token)))
  const access = design?.shares.find((x) => x.token === token)?.access
  const [pages, setPages] = useState<PageDoc[] | null>(null)
  const [video, setVideo] = useState<VideoDoc>()
  const [text, setText] = useState<DocumentDoc>()
  const [sheet, setSheet] = useState<WorkbookDoc>()
  const [mail, setMail] = useState<EmailDoc>()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [room, setRoom] = useState(() => Math.min(980, innerWidth - 32))
  const [i, setI] = useState(0)
  const [src, setSrc] = useState<string>()
  const [presenting, setPresenting] = useState(false)
  const [play, setPlay] = useState<PlaySpec>()
  const stop = useCallback(() => setPresenting(false), [])
  useTitle(design?.title ?? 'Shared design')
  const id = design?.id
  useEffect(() => {
    if (!id) return
    let live = true
    void (async () => {
      const c = await loadContent(id), d = useLibrary.getState().designs.find((x) => x.id === id)!
      // A whiteboard is shown as one page cut to what is on it.
      const board = d.kind === 'whiteboard' && c?.pages[0] ? await boardPage(c.pages[0]) : null
      if (!live) return
      setVideo(c?.video)
      setText(c?.document)
      setSheet(c?.sheet)
      setMail(c?.email)
      setPlay(c?.play)
      setSize(board ?? d)
      setPages(board ? [board.page] : c?.pages ?? [])
    })()
    return () => { live = false }
  }, [id])
  useEffect(() => {
    const fit = () => setRoom(Math.min(980, innerWidth - 32))
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  const page = pages?.[i]
  useEffect(() => {
    if (!page || !size.width) return
    let live = true
    const own = sizeOf(page, size)
    void renderPage(page, own.width, own.height, Math.min(1.5, 1600 / Math.max(own.width, own.height))).then((c) => live && setSrc(c.toDataURL('image/webp', 0.92)))
    return () => { live = false }
  }, [page, size])

  if (!design || !access) return null
  if (access === 'edit') return <Navigate to={designPath(design)} replace />
  if (!pages) return <PageLoader />
  return (
    <div className="flex min-h-dvh flex-col bg-stage">
      <header className="brand-bar flex items-center gap-3 px-4 py-2">
        <Link to="/" aria-label="CANVIO home"><Logo compact /></Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{design.title} <span className="font-normal text-soft">by {design.owner}, {access === 'view' ? 'view only' : 'you can comment'}</span></h1>
        <Button size="sm" icon={Copy} onClick={() => void duplicateDesign(design.id, undefined, { shares: [], collaborators: [] }).then((d) => d && go(designPath(d)))}>Make a copy</Button>
        {!video && !text && !sheet && !mail && <Button size="sm" variant="primary" icon={play ? Play : MonitorPlay} onClick={() => setPresenting(true)}>{play ? 'Try it' : 'Present'}</Button>}
      </header>
      <div className="flex flex-1 flex-col lg:flex-row">
        <main className="flex min-h-[50dvh] flex-1 flex-col items-center justify-center gap-4 p-4 sm:p-6">
          {sheet && <div className="h-[76dvh] w-full overflow-hidden rounded-xl border border-line bg-white"><Suspense fallback={<PageLoader />}><SheetViewer sheet={sheet} /></Suspense></div>}
          {mail && <Suspense fallback={<PageLoader />}><EmailViewer email={mail} width={room} /></Suspense>}
          {text && <Suspense fallback={<PageLoader />}><DocumentViewer document={text} width={room} /></Suspense>}
          {video && <Suspense><VideoViewer doc={video} width={design.width} height={design.height} /></Suspense>}
          {src && <img src={src} alt={`${design.title}, page ${i + 1}`} className="max-h-[76dvh] max-w-full bg-white shadow-lift" />}
          {pages.length > 1 && <div className="flex items-center gap-2 rounded-xl bg-card px-2 py-1 text-sm shadow-sm"><IconButton icon={ChevronLeft} label="Previous page" tip="none" disabled={i === 0} onClick={() => setI(i - 1)} /><span className="tabular-nums">{i + 1} of {pages.length}</span><IconButton icon={ChevronRight} label="Next page" tip="none" disabled={i === pages.length - 1} onClick={() => setI(i + 1)} /></div>}
        </main>
        {page && <aside className="w-full border-line bg-card p-4 lg:w-80 lg:border-l"><h2 className="mb-3 font-medium">Comments</h2><CommentsPanel designId={design.id} pages={pages} pageId={page.id} readOnly={access === 'view'} onJump={(t) => setI(Math.max(0, pages.findIndex((p) => p.id === t.pageId)))} /></aside>}
      </div>
      {presenting && <Suspense>{play ? <PlayDialog sample={{ title: design.title, pages, base: { ...size, play } }} onClose={stop} /> : <Presenter pages={pages} width={size.width} height={size.height} start={i} onClose={stop} />}</Suspense>}
    </div>
  )
}
