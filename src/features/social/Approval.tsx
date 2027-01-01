import { Check, MessageSquare, PencilLine, Send, Trash2, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '@/components/ui'
import { Avatar, fullTime, useAct } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { cx, timeAgo } from '@/utils'
import { Card, ReviewBadge } from './parts'
import { usePostActions, useSocial } from './store'
import type { FullPost, PostNote } from './types'

type Run = (fn: (p: FullPost) => Promise<FullPost>) => Promise<FullPost | null>
const DID: Record<PostNote['kind'], string> = { comment: '', asked: 'sent this for review', approved: 'approved this', changes: 'asked for changes', rejected: 'rejected this' }

/** The way through the approval steps, with what can be done now. */
export function ReviewCard({ post, run }: { post: FullPost; run: Run }) {
  const { members } = useSocial(), me = useWorkspace((s) => s.me), actions = usePostActions(), [text, setText] = useState(''), [busy, setBusy] = useState(false)
  if (!post.teamId || (post.review === 'none' && !post.stages.length)) return null
  const names = (ids: string[]) => ids.map((id) => members.find((m) => m.id === id)?.name).filter(Boolean).join(', ') || 'The admins of the team'
  const decide = async (action: 'approve' | 'changes' | 'reject' | 'withdraw') => { setBusy(true); const ok = await run((p) => actions.act(p.id, 'review', { action, text })); setBusy(false); if (ok) setText('') }
  return (
    <Card title="Approval" action={<ReviewBadge review={post.review} />}>
      <ol className="space-y-2.5">
        {post.stages.map((s, i) => {
          const done = post.review === 'approved' || (post.review === 'pending' && i < post.stage), now = post.review === 'pending' && i === post.stage
          return <li key={i} className="flex items-start gap-3 text-[13px]"><span className={cx('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold', done ? 'bg-[#e3f5ea] text-[#17653a]' : now ? 'bg-brand text-white' : 'bg-ground text-soft')}>{done ? <Check size={14} /> : i + 1}</span><span><span className={cx(now && 'font-medium')}>{s.name}</span><span className="block text-xs text-soft">{names(s.people)}{now && ' decides now'}</span></span></li>
        })}
      </ol>
      {post.can.decide && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <textarea aria-label="Your note" className="field min-h-20" placeholder="A note. It is needed for changes and rejections" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="primary" icon={Check} disabled={busy} onClick={() => void decide('approve')}>Approve</Button><Button size="sm" icon={PencilLine} disabled={busy || !text.trim()} onClick={() => void decide('changes')}>Ask for changes</Button><Button size="sm" icon={X} className="text-danger" disabled={busy || !text.trim()} onClick={() => void decide('reject')}>Reject</Button></div>
        </div>
      )}
      {post.review === 'pending' && post.can.edit && (post.askedBy === me?.id || post.can.publish) && <Button size="sm" variant="ghost" icon={Undo2} className="mt-3" disabled={busy} onClick={() => void decide('withdraw')}>Take back from review</Button>}
      {post.review === 'approved' && <p className="mt-3 text-[13px] text-soft">Changing the words, files or accounts asks for approval again.</p>}
    </Card>
  )
}

export function Talk({ post, run, may }: { post: FullPost; run: Run; may: boolean }) {
  const me = useWorkspace((s) => s.me), actions = usePostActions(), { teamId } = useSocial(), [text, setText] = useState(''), [editing, setEditing] = useState<{ id: string; text: string } | null>(null), [busy, act] = useAct()
  if (!teamId && !post.notes.length) return null
  const say = () => void act(async () => { if (await run((p) => actions.act(p.id, 'notes', { text }))) setText('') })
  const change = (method: 'PATCH' | 'DELETE', id: string, body?: object) => void run((p) => api<FullPost>(method, `/social/posts/${p.id}/notes/${id}`, body)).then(() => setEditing(null))
  return (
    <Card title="Comments">
      {post.notes.length > 0 && (
        <ul className="mb-4 space-y-4">
          {post.notes.map((n) => (
            <li key={n.id} className="flex gap-2.5 text-[13px]"><Avatar person={n.author ?? { name: '?' }} size={26} />
              <div className="min-w-0 flex-1"><p><span className="font-medium">{n.author?.name ?? 'Someone who left'}</span> <span className="text-soft">{DID[n.kind]}{n.kind !== 'comment' && n.stage ? ` (${n.stage})` : ''}</span></p>
                {editing?.id === n.id ? <form className="mt-1 space-y-2" onSubmit={(e) => { e.preventDefault(); change('PATCH', n.id, { text: editing.text }) }}><textarea autoFocus aria-label="Change your comment" className="field min-h-16" value={editing.text} onChange={(e) => setEditing({ id: n.id, text: e.target.value })} /><div className="flex gap-2"><Button size="sm" type="submit" variant="primary" disabled={!editing.text.trim()}>Save</Button><Button size="sm" onClick={() => setEditing(null)}>Cancel</Button></div></form> : n.text && <p className="whitespace-pre-wrap break-words">{n.text}</p>}
                <time className="text-xs text-soft" title={fullTime(n.at)}>{timeAgo(n.at)}{n.editedAt ? ', edited' : ''}</time>
              </div>
              {n.kind === 'comment' && n.author?.id === me?.id && editing?.id !== n.id && <span className="flex"><IconButton icon={PencilLine} size={14} className="size-7" label="Edit comment" onClick={() => setEditing({ id: n.id, text: n.text })} /><IconButton icon={Trash2} size={14} className="size-7" label="Delete comment" onClick={() => change('DELETE', n.id)} /></span>}
            </li>
          ))}
        </ul>
      )}
      {may ? <form onSubmit={(e) => { e.preventDefault(); say() }}><textarea aria-label="Write a comment" className="field min-h-16" maxLength={4000} placeholder={teamId ? 'Write a comment. Use @username to tell someone' : 'Write a note for yourself'} value={text} onChange={(e) => setText(e.target.value)} /><Button size="sm" type="submit" icon={Send} className="mt-2" disabled={busy || !text.trim()}>Comment</Button></form> : !post.notes.length && <p className="flex items-center gap-2 text-[13px] text-soft"><MessageSquare size={15} />No comments yet</p>}
    </Card>
  )
}
