import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { PageLoader } from '@/components/ui'
import { ApiError, api, atLeast, type ProjectCard } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { useWorkspace } from '@/stores/workspace'
import type { DesignMeta } from '@/types'
import { ProjectViewer, TurnNotice } from './ProjectViewer'
import { isLiveKind, takeCard } from './projects'
import { useProject, type Seen, type Shown } from './useProject'
import { useWhole } from './whole'

/* Decides what someone gets to see of a project: the editor, or a view that follows along. The server
   decides the same again for every request. This only picks the fitting screen. */

const Around = createContext<Seen | null>(null)
/** Who else is in the document or video that is open. */
export const useAround = (): Seen | null => useContext(Around)

const shown = (d: DesignMeta): Shown => ({ id: d.id, title: d.title, kind: d.kind, width: d.width, height: d.height, level: d.online!.level, owner: d.online!.owner })

function Watch({ design }: { design: DesignMeta }) {
  const p = shown(design)
  return <ProjectViewer p={p} seen={useProject(p, false)} />
}
/** Documents and videos: the editor for whoever has the turn, the view for the rest. */
function Turns({ design, children }: { design: DesignMeta; children: ReactNode }) {
  const p = shown(design), seen = useProject(p, true), fresh = useWhole((s) => s.fresh), had = useRef(false)
  if (seen.turn) had.current = seen.turn.yours
  // Without a connection the copy in this browser can be edited. It is sent, or kept beside the other one, later.
  else if (seen.link === 'offline' && !seen.content) had.current = true
  if (had.current) return <Around value={seen}><div key={fresh} className="contents">{children}</div></Around>
  if (!seen.turn) return <PageLoader label="Opening the project" />
  return <ProjectViewer p={p} seen={seen} notice={<TurnNotice seen={seen} />} />
}

export function OnlineGate({ design, children }: { design: DesignMeta; children: ReactNode }) {
  if (!design.online) return children
  if (!atLeast(design.online.level, 'edit') || design.trashedAt) return <Watch key={design.id} design={design} />
  return isLiveKind(design.kind) ? children : <Turns key={design.id} design={design}>{children}</Turns>
}

/** The address of a project that is not in this browser. It may still be one this person can open. */
export function MissingProject({ id, what }: { id: string; what: string }) {
  const phase = useWorkspace((s) => s.phase), { pathname, search } = useLocation()
  const here = useLibrary((s) => s.designs.some((d) => d.id === id))
  const [answer, setAnswer] = useState<{ id: string; text: string } | null>(null)
  useEffect(() => {
    if (phase !== 'in' || here) return
    let live = true
    api<ProjectCard>('GET', `/projects/${id}`).then(takeCard).catch((e) => { if (live) setAnswer({ id, text: e instanceof ApiError && !e.offline && e.status < 500 ? '' : 'The workspace cannot be reached right now.' }) })
    return () => { live = false }
  }, [phase, id, here])
  if (phase === 'checking' || (phase === 'in' && !here && answer?.id !== id)) return <PageLoader label="Opening the project" />
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center"><div>
      <h1 className="text-xl font-semibold">{phase === 'in' ? `You cannot open this ${what}` : `This ${what} is not in this browser`}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-soft">{answer?.text || (phase === 'in' ? 'It may have been deleted, or nobody has shared it with you. Ask the person who sent the address to share it with your account.' : phase === 'out' ? 'If someone shared it with you, sign in to open it. It may also have been deleted, or made on another computer.' : 'It may have been deleted, or made on another computer. Designs move between computers as .canvio files.')}</p>
      <div className="mt-5 flex justify-center gap-2">
        {phase === 'out' && <Link to={`/signin?next=${encodeURIComponent(pathname + search)}`} className="rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white">Sign in</Link>}
        <Link to="/projects" className={`rounded-lg px-4 py-2.5 text-sm font-medium ${phase === 'out' ? 'border border-field bg-white' : 'bg-brand text-white'}`}>Open your projects</Link>
      </div>
    </div></main>
  )
}
