import { useMemo } from 'react'
import { Popover } from '@/components/ui'
import { useCommentStore } from '@/features/collaboration/comments'
import { useWorkspace } from '@/stores/workspace'
import type { Peer } from '@/stores/editor'
import type { CommentThread } from '@/types'
import { cx } from '@/utils'
import { Avatar, LEVEL_LABEL } from './parts'

/* What other people do, drawn over a page. The editor and the read-only view both use these. */

export interface View { zoom: number; x: number; y: number }
export interface Box { left: number; top: number; width: number; height: number }
type BoxOf = (id: string) => Box | undefined

/** Other people's cursors, and a frame around what each of them has selected. */
export function PresenceLayer({ peers, pageId, view, boxOf }: { peers: Peer[]; pageId: string; view: View; boxOf: BoxOf }) {
  const here = peers.filter((p) => p.pageId === pageId)
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="presence">
      {here.flatMap((p) => (p.selected ?? []).map((id) => {
        const b = boxOf(id)
        if (!b) return null
        return (
          <div key={`${p.id}-${id}`} data-selected-by={p.name} className="absolute rounded-[2px] border-2" style={{ borderColor: p.color, left: b.left * view.zoom + view.x - 3, top: b.top * view.zoom + view.y - 3, width: b.width * view.zoom + 6, height: b.height * view.zoom + 6 }}>
            {p.selected![0] === id && <span className="absolute -top-5 left-0 whitespace-nowrap rounded px-1 text-[11px] leading-4 text-white" style={{ background: p.color }}>{p.editing === id ? `${p.name} is typing` : p.name}</span>}
          </div>
        )
      }))}
      {here.filter((p) => p.pointer !== false).map((p) => (
        <div key={p.id} data-cursor={p.name} className="absolute left-0 top-0 transition-transform duration-75" style={{ transform: `translate(${p.x * view.zoom + view.x}px, ${p.y * view.zoom + view.y}px)` }}>
          <svg width="18" height="20" viewBox="0 0 18 20"><path d="M1 1L16 9L9 11L6 18Z" fill={p.color} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" /></svg>
          <span className="ml-3 rounded-md px-1.5 py-0.5 text-[11px] text-white" style={{ background: p.color }}>{p.name}</span>
        </div>
      ))}
    </div>
  )
}

/** Open comments that belong to an element or a spot on this page. */
export function PinLayer({ threads, pageId, view, boxOf, onOpen }: { threads: CommentThread[]; pageId: string; view: View; boxOf: BoxOf; onOpen: (t: CommentThread) => void }) {
  const active = useCommentStore((s) => s.active), spot = useCommentStore((s) => s.spot)
  /** Several comments on one element stand next to each other. */
  const seen = new Map<string, number>()
  const pins = threads.filter((t) => !t.resolved && t.pageId === pageId).flatMap((t) => {
    if (t.objectId) {
      const b = boxOf(t.objectId)
      if (!b) return []
      const n = seen.get(t.objectId) ?? 0
      seen.set(t.objectId, n + 1)
      return [{ t, x: (b.left + b.width) * view.zoom + view.x - 6 + n * 18, y: b.top * view.zoom + view.y + 6 }]
    }
    return t.x === undefined || t.y === undefined ? [] : [{ t, x: t.x * view.zoom + view.x, y: t.y * view.zoom + view.y }]
  })
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="pins">
      {pins.map(({ t, x, y }) => (
        <button key={t.id} type="button" aria-label={`Comment by ${t.author}: ${t.text.slice(0, 60)}`} title={t.text.slice(0, 140)} onClick={() => onOpen(t)}
          className={cx('pointer-events-auto absolute grid size-7 -translate-y-full place-items-center rounded-full rounded-bl-none bg-white shadow-lift', active === t.id ? 'ring-2 ring-brand' : 'ring-1 ring-line')} style={{ left: x, top: y }}>
          <Avatar person={t.person ?? { name: t.author }} size={20} />
        </button>
      ))}
      {spot?.pageId === pageId && <span className="absolute size-7 -translate-y-full rounded-full rounded-bl-none bg-brand shadow-lift" style={{ left: spot.x * view.zoom + view.x, top: spot.y * view.zoom + view.y }} />}
    </div>
  )
}

/** Waits for the click that says where a comment belongs. */
export function MarkLayer({ pageId, view, place }: { pageId: string; view: () => View; place?: (x: number, y: number) => { pageId: string; x: number; y: number } | null | undefined }) {
  const marking = useCommentStore((s) => s.marking)
  if (!marking) return null
  return (
    <button type="button" aria-label="Click where the comment belongs" className="absolute inset-0 cursor-crosshair"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect(), v = view(), own = place?.(e.clientX - r.left, e.clientY - r.top)
        if (own) return useCommentStore.setState({ marking: false, spot: { pageId: own.pageId, x: Math.round(own.x), y: Math.round(own.y) } })
        useCommentStore.setState({ marking: false, spot: { pageId, x: Math.round((e.clientX - r.left - v.x) / v.zoom), y: Math.round((e.clientY - r.top - v.y) / v.zoom) } })
      }} />
  )
}

/** Who has the project open. Pressing it lists what everyone is doing. */
export function PeersBar({ peers, pages = [], onGo, holder, named }: { peers: Peer[]; pages?: { id: string; name?: string }[]; onGo?: (pageId: string) => void; holder?: string | null; /** Says the name of the page instead of its number. */ named?: boolean }) {
  const me = useWorkspace((s) => s.me)
  // One person with two windows is one face.
  const people = useMemo(() => [...new Map(peers.map((p) => [p.userId ?? p.id, p])).values()], [peers])
  if (!people.length) return null
  const does = (p: Peer): string => {
    if (holder === p.id) return 'Editing now'
    const n = pages.findIndex((x) => x.id === p.pageId), where = n >= 0 && pages.length > 1 ? (named ? ` on ${pages[n].name}` : ` on page ${n + 1}`) : ''
    return p.editing ? `Typing${where}` : p.selected?.length ? `Editing${where}` : `${p.level && p.level !== 'edit' && p.level !== 'manage' ? LEVEL_LABEL[p.level] : 'Looking'}${where}`
  }
  return (
    <Popover align="end" width={248} panelClass="p-2" trigger={({ open, toggle }) => (
      <button type="button" aria-expanded={open} aria-label={`${people.map((p) => p.name).join(', ')} ${people.length > 1 ? 'are' : 'is'} here`} onClick={toggle} className="flex items-center rounded-full pl-1">
        {people.slice(0, 3).map((p) => <Avatar key={p.id} person={{ id: p.userId, name: p.name, picture: p.picture }} size={30} color={p.color} className="-ml-1.5 rounded-full ring-2 ring-white first:ml-0" />)}
        {people.length > 3 && <span className="-ml-1.5 grid size-[30px] place-items-center rounded-full bg-white text-xs font-semibold text-ink ring-2 ring-white">+{people.length - 3}</span>}
      </button>
    )}>
      <ul aria-label="People here">
        {me && <li className="flex items-center gap-2.5 px-2 py-1.5 text-[13px]"><Avatar person={me} size={26} /><span className="min-w-0 flex-1 truncate">{me.name} <span className="text-soft">(you)</span></span></li>}
        {people.map((p) => {
          const row = <><Avatar person={{ id: p.userId, name: p.name, picture: p.picture }} size={26} color={p.color} /><span className="min-w-0 flex-1 text-left"><span className="block truncate">{p.name}</span><span className="block text-xs text-soft">{does(p)}</span></span></>
          return <li key={p.id}>{onGo && pages.length > 1 && pages.some((x) => x.id === p.pageId) ? <button type="button" title={`Go to ${p.name}`} onClick={() => onGo(p.pageId)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-ground">{row}</button> : <span className="flex items-center gap-2.5 px-2 py-1.5 text-[13px]">{row}</span>}</li>
        })}
      </ul>
    </Popover>
  )
}
