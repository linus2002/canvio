import { Check, MapPin, MessageSquare, Pencil, RotateCcw, Trash2, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, Toggle } from '@/components/ui'
import { Avatar, fullTime } from '@/features/online/parts'
import { askConfirm } from '@/stores/ui'
import type { CommentReply, CommentThread, PageDoc } from '@/types'
import { cx, timeAgo } from '@/utils'
import { addReply, addThread, deleteComment, editComment, isMine, setResolved, useCommentStore, useComments } from './comments'

function Composer({ placeholder, label, onSend, start = '', onCancel }: { placeholder: string; label: string; onSend: (t: string) => Promise<void>; start?: string; onCancel?: () => void }) {
  const [text, setText] = useState(start), [busy, setBusy] = useState(false)
  const people = useCommentStore((s) => s.people)
  const box = useRef<HTMLTextAreaElement>(null)
  /** The name being typed after an @, and where it starts. */
  const [name, setName] = useState<{ at: number; text: string } | null>(null), [pick, setPick] = useState(0)
  const found = name ? people.filter((p) => p.username.toLowerCase().startsWith(name.text) || p.name.toLowerCase().includes(name.text)).slice(0, 6) : []
  useEffect(() => { if (onCancel) { box.current?.focus(); box.current?.setSelectionRange(start.length, start.length) } }, [onCancel, start])
  const send = () => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    onSend(t).then(() => { setText(''); setName(null) }, () => undefined).finally(() => setBusy(false))
  }
  const look = (el: HTMLTextAreaElement) => { const m = /(?:^|\s)@([a-z0-9_]*)$/i.exec(el.value.slice(0, el.selectionStart)); setName(m ? { at: el.selectionStart - m[1].length, text: m[1].toLowerCase() } : null); setPick(0) }
  const choose = (i: number) => {
    const p = found[i]
    if (!p || !name) return
    const next = `${text.slice(0, name.at)}${p.username} `, end = next.length
    setText(next + text.slice(name.at + name.text.length).replace(/^ /, '')); setName(null)
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(end, end) })
  }
  return (
    <div className="relative">
      <textarea
        ref={box} aria-label={placeholder} rows={2} className="field resize-none text-[13px]" placeholder={people.length > 1 ? `${placeholder}. Use @ to name someone` : placeholder} value={text} maxLength={4000}
        onChange={(e) => { setText(e.target.value); look(e.target) }} onBlur={() => setName(null)}
        onKeyDown={(e) => {
          if (found.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
            e.preventDefault(); e.stopPropagation()
            if (e.key === 'Escape') setName(null)
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setPick((pick + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length)
            else choose(pick)
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send()
          else if (e.key === 'Escape' && onCancel) { e.stopPropagation(); onCancel() }
        }}
      />
      {found.length > 0 && (
        <ul role="listbox" aria-label="People" className="absolute inset-x-0 top-full z-10 mt-1 rounded-xl border border-line bg-white p-1 shadow-pop">
          {found.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === pick} onMouseDown={(e) => { e.preventDefault(); choose(i) }} className={cx('flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px]', i === pick && 'bg-ground')}>
              <Avatar person={p} size={22} /><span className="min-w-0 truncate">{p.name} <span className="text-soft">@{p.username}</span></span>
            </li>
          ))}
        </ul>
      )}
      {(text.trim() || onCancel) && <div className="mt-1.5 flex justify-end gap-1.5">{onCancel && <Button size="sm" onClick={onCancel}>Cancel</Button>}<Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={send}>{label}</Button></div>}
    </div>
  )
}

/** The text with the names of people in it set apart. */
function Words({ text }: { text: string }) {
  const people = useCommentStore((s) => s.people)
  const names = useMemo(() => new Map(people.map((p) => [p.username.toLowerCase(), p.name])), [people])
  return <p className="whitespace-pre-wrap break-words text-[13px]">{text.split(/(@[a-z0-9_]{3,30})/gi).map((w, i) => (w[0] === '@' && names.has(w.slice(1).toLowerCase()) ? <span key={i} title={names.get(w.slice(1).toLowerCase())} className="font-medium text-brand-deep">{w}</span> : <Fragment key={i}>{w}</Fragment>))}</p>
}

function One({ t, c, readOnly, manage }: { t: CommentThread; c: CommentReply; readOnly?: boolean; manage?: boolean }) {
  const [editing, setEditing] = useState(false)
  const top = c.id === t.id, mine = isMine(c) && !c.deleted
  const remove = () => {
    // Someone who manages the project can clear away a whole discussion. Everyone else takes back their own words.
    const whole = top && (manage || !c.person)
    void askConfirm({ title: whole ? 'Delete this thread?' : 'Delete this comment?', body: whole ? 'The comment and its replies are removed for everyone.' : top && t.replies.length ? 'Replies from other people stay.' : 'It is removed for everyone.', confirmLabel: 'Delete', danger: true }).then((ok) => { if (ok) void deleteComment(t, c.id, whole).catch(() => undefined) })
  }
  if (editing) return <Composer placeholder="Edit comment" label="Save" start={c.text} onCancel={() => setEditing(false)} onSend={(x) => editComment(t, c.id, x).then(() => setEditing(false))} />
  return (
    <div className="group/one">
      <div className="flex min-h-7 items-center gap-2">
        {c.person && <Avatar person={c.person} size={22} />}
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.author} <time className="text-xs font-normal text-soft" title={fullTime(c.createdAt)} dateTime={new Date(c.createdAt).toISOString()}>{timeAgo(c.createdAt)}{c.editedAt ? ', edited' : ''}</time></span>
        {!readOnly && <span className="flex">
          {mine && <IconButton icon={Pencil} size={14} tip="none" className="size-7 opacity-0 focus-visible:opacity-100 group-hover/one:opacity-100 pointer-coarse:opacity-100" label="Edit comment" onClick={() => setEditing(true)} />}
          {top && <IconButton icon={t.resolved ? RotateCcw : Check} size={15} tip="none" className="size-7" label={t.resolved ? 'Reopen' : 'Mark as resolved'} onClick={() => void setResolved(t, !t.resolved).catch(() => undefined)} />}
          {(mine || manage) && <IconButton icon={Trash2} size={14} tip="none" className={cx('size-7', !top && 'opacity-0 focus-visible:opacity-100 group-hover/one:opacity-100 pointer-coarse:opacity-100')} label={top ? 'Delete thread' : 'Delete reply'} onClick={remove} />}
        </span>}
      </div>
      {c.deleted ? <p className="text-[13px] italic text-soft">This comment was deleted</p> : <Words text={c.text} />}
    </div>
  )
}

function Thread({ t, pages, onJump, readOnly, manage, placeOf }: { t: CommentThread; pages: PageDoc[]; onJump: (t: CommentThread) => void; readOnly?: boolean; manage?: boolean; placeOf?: (t: CommentThread) => string | undefined }) {
  const page = pages.findIndex((p) => p.id === t.pageId), place = placeOf?.(t), active = useCommentStore((s) => s.active === t.id)
  const el = useRef<HTMLLIElement>(null)
  useEffect(() => { if (active) el.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [active])
  return (
    <li ref={el} data-thread={t.id} aria-current={active || undefined} className={cx('rounded-xl border p-3', active ? 'border-brand' : 'border-line', t.resolved && 'bg-ground')}>
      <One t={t} c={t} readOnly={readOnly} manage={manage} />
      {(page >= 0 || place) && <button type="button" onClick={() => { useCommentStore.setState({ active: t.id }); onJump(t) }} className="mt-1.5 rounded text-xs text-brand-deep hover:underline">{place ?? (t.objectId ? `Element on page ${page + 1}` : t.x !== undefined ? `Spot on page ${page + 1}` : `Page ${page + 1}`)}</button>}
      {t.resolved && t.resolvedBy && <p className="mt-1.5 text-xs text-soft">Resolved by {t.resolvedBy}</p>}
      {t.replies.length > 0 && <ul className="mt-2.5 space-y-2 border-l-2 border-line pl-3">{t.replies.map((r) => <li key={r.id}><One t={t} c={r} readOnly={readOnly} manage={manage} /></li>)}</ul>}
      {!t.resolved && !readOnly && <div className="mt-2.5"><Composer placeholder="Reply" label="Reply" onSend={(x) => addReply(t, x)} /></div>}
    </li>
  )
}

export function CommentsPanel({ designId, pages, pageId, objectId, objectName, onJump, readOnly, manage, canMark, placeOf }: {
  designId: string; pages: PageDoc[]; pageId: string; objectId?: string; objectName?: string; onJump: (t: CommentThread) => void; readOnly?: boolean
  /** May remove what other people wrote. */
  manage?: boolean
  /** The page beside this panel can be clicked to mark a spot. */
  canMark?: boolean
  /** Names the place of a thread where there are no pages, such as a cell. */
  placeOf?: (t: CommentThread) => string | undefined
}) {
  const threads = useComments(designId)
  const { active, marking, spot } = useCommentStore()
  const [done, setDone] = useState(false)
  const wanted = threads.find((t) => t.id === active)?.resolved
  useEffect(() => { if (wanted !== undefined) setDone(wanted) }, [wanted, active])
  useEffect(() => () => useCommentStore.setState({ marking: false, spot: null }), [])
  const list = threads.filter((t) => t.resolved === done), here = spot?.pageId === pageId ? spot : null
  return (
    <div className="space-y-4">
      {!readOnly && (
        <div>
          <div className="mb-1.5 flex items-center gap-1 text-xs text-soft">
            <p className="min-w-0 flex-1">{here ? 'On the spot you marked' : marking ? 'Click the page where the comment belongs' : objectId ? `On ${objectName}` : pages.length ? (canMark ? 'On this page. Select an element, or mark a spot.' : 'On this page') : 'About the whole project'}</p>
            {canMark && (here || marking
              ? <IconButton icon={X} size={14} tip="none" className="size-7" label="Remove the mark" onClick={() => useCommentStore.setState({ marking: false, spot: null })} />
              : <IconButton icon={MapPin} size={15} tip="none" className="size-7" label="Mark a spot" onClick={() => useCommentStore.setState({ marking: true, spot: null })} />)}
          </div>
          <Composer placeholder="Add a comment" label="Comment" onSend={(x) => addThread(designId, x, here ? { ...here } : { pageId, objectId }).then(() => useCommentStore.setState({ spot: null, marking: false }))} />
        </div>
      )}
      <Toggle label="Show resolved" checked={done} onChange={setDone} />
      {list.length ? <ul className="space-y-3">{list.map((t) => <Thread key={t.id} t={t} pages={pages} onJump={onJump} readOnly={readOnly} manage={manage} placeOf={placeOf} />)}</ul> : <p className="flex flex-col items-center gap-2 py-8 text-center text-[13px] text-soft"><MessageSquare size={20} />{done ? 'Nothing resolved yet' : 'No open comments'}</p>}
    </div>
  )
}
