import { Check, ClipboardCheck, PencilLine, Send, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Modal, Spinner } from '@/components/ui'
import { Avatar, Notice, useAct, useOnline } from '@/features/online/parts'
import { onRoom } from '@/features/online/room'
import { api } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import type { PublicUser, ReviewState } from '@/types'
import { cx, timeAgo } from '@/utils'
import { REVIEW } from './reviewState'

interface Review { rev: number; state: ReviewState; note: string; answer: string; askedBy: PublicUser | null; askedAt: number | null; decidedBy: PublicUser | null; decidedAt: number | null; reviewers: PublicUser[]; people: PublicUser[]; canAsk: boolean; canDecide: boolean }

export function ReviewDialog({ id, before, onClose }: { id: string; before?: () => Promise<void>; onClose: () => void }) {
  const mail = useLibrary((s) => s.designs.find((d) => d.id === id)?.kind === 'email'), it = mail ? 'email' : 'project', { data: r, error, reload, set } = useOnline<Review>(`/projects/${id}/review`), [busy, act] = useAct(), [text, setText] = useState(''), [picked, setPicked] = useState<string[]>([])
  useEffect(() => onRoom(id, (m) => { if (m.type === 'review') reload() }), [id, reload])
  const send = (action: 'ask' | 'withdraw' | 'approve' | 'changes', done: string) => act(async () => {
    await before?.()
    // An email is saved whole, so its list entry knows the version on the screen. A design changes live, so it is the one from when this opened.
    const rev = mail ? useLibrary.getState().designs.find((d) => d.id === id)?.online?.rev : r?.rev
    try { set(await api<Review>('POST', `/projects/${id}/review`, { action, text, reviewers: picked, rev })); setText('') } catch (e) { if ((e as { code?: string }).code === 'changed') reload(); throw e }
  }, done)
  const one = r?.people.length === 1 ? r.people[0].id : null
  useEffect(() => { if (one) setPicked([one]) }, [one])
  return (
    <Modal title="Review" width={460} onClose={onClose}>
      {error ? <Notice tone="error">{error.message}</Notice> : !r ? <Spinner label="Opening the review" /> : (
        <div className="space-y-5">
          <p className={cx('inline-block rounded-full px-3 py-1 text-[13px] font-medium', REVIEW[r.state].tone)} data-testid="review-state">{REVIEW[r.state].name}</p>
          {r.state !== 'none' && (
            <ul className="space-y-3 text-[13px]">
              {r.askedBy && <li className="flex gap-3"><Avatar person={r.askedBy} size={28} /><div><p><span className="font-medium">{r.askedBy.name}</span> asked for a review {timeAgo(r.askedAt!)}{r.reviewers.length > 0 && `, from ${r.reviewers.map((x) => x.name).join(', ')}`}</p>{r.note && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-ground px-3 py-2">{r.note}</p>}</div></li>}
              {r.decidedAt && <li className="flex gap-3"><Avatar person={r.decidedBy ?? { name: 'Someone' }} size={28} /><div><p><span className="font-medium">{r.decidedBy?.name ?? 'Someone'}</span> {r.state === 'changes' ? 'asked for changes' : 'approved it'} {timeAgo(r.decidedAt)}</p>{r.answer && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-ground px-3 py-2">{r.answer}</p>}</div></li>}
            </ul>
          )}
          {r.state === 'outdated' && <Notice>The {it} was changed after it was approved. Ask for a new review if that is needed.</Notice>}
          {r.canDecide && (
            <section className="space-y-3 border-t border-line pt-4">
              <h3 className="text-sm font-semibold">Your answer</h3>
              <textarea aria-label="Your note" className="field h-auto min-h-20 py-2" placeholder="What is good, or what should change" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex flex-wrap gap-2"><Button variant="primary" icon={Check} disabled={busy} onClick={() => void send('approve', 'Approved')}>Approve</Button><Button icon={PencilLine} disabled={busy || !text.trim()} onClick={() => void send('changes', 'Sent back with your note')}>Ask for changes</Button></div>
            </section>
          )}
          {r.state === 'waiting' && r.canAsk && <Button icon={Undo2} size="sm" disabled={busy} onClick={() => void send('withdraw', 'Taken back from review')}>Take back from review</Button>}
          {r.state !== 'waiting' && r.canAsk && (
            <section className="space-y-3 border-t border-line pt-4">
              <h3 className="text-sm font-semibold">Ask for a review</h3>
              {r.people.length ? <fieldset className="space-y-1"><legend className="mb-1 text-[13px] text-soft">Who should look at it</legend>{r.people.map((p) => <label key={p.id} className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 text-[13px]"><input type="checkbox" className="size-4 accent-brand" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} /><Avatar person={p} size={24} />{p.name}</label>)}</fieldset>
                : <p className="text-[13px] text-soft">Nobody else can comment on this {it} yet. Share it with someone first, or approve it yourself.</p>}
              <textarea aria-label="Message" className="field h-auto min-h-20 py-2" placeholder="What should they look at? (optional)" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
              <Button variant="primary" icon={Send} disabled={busy || (r.people.length > 0 && !picked.length)} onClick={() => void send('ask', 'Sent for review')}>Send for review</Button>
            </section>
          )}
          <p className="text-xs text-soft">An approval counts for the {it} as it is then. Any later change takes it back.</p>
        </div>
      )}
    </Modal>
  )
}

/** Shows where the project stands, for people who edit it and people who review it. */
export function ReviewButton({ id, before, quiet }: { id: string; before?: () => Promise<void>; /** Only there once somebody asked. */ quiet?: boolean }) {
  const online = useLibrary((s) => s.designs.find((d) => d.id === id)?.online), [open, setOpen] = useState(false), state = online?.review ?? 'none'
  if (!online || (quiet && state === 'none' && !open)) return null
  return (
    <>
      <Button size="sm" className="h-9 max-lg:px-2.5" aria-label={`Review: ${REVIEW[state].name}`} onClick={() => setOpen(true)}><ClipboardCheck size={15} /><span className="hidden lg:inline">{state === 'none' ? 'Review' : REVIEW[state].name}</span></Button>
      {open && <ReviewDialog id={id} before={before} onClose={() => setOpen(false)} />}
    </>
  )
}
export default ReviewButton
