import { CalendarX, Copy, Ellipsis, ExternalLink, FolderKanban, PencilLine, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PLATFORMS } from '../../../shared/social.mjs'
import { IconButton, Menu, MenuDivider, MenuItem, Modal } from '@/components/ui'
import { Avatar, useAct } from '@/features/online/parts'
import { askConfirm } from '@/stores/ui'
import { cx } from '@/utils'
import { MediaThumb, PlatformMark, ReviewBadge, StatusBadge, nameOf } from './parts'
import { usePostActions, useSocial } from './store'
import { ago, showMoment } from './time'
import type { Post } from './types'

export const whenOf = (p: Post): string => (p.publishedAt ? `Published ${showMoment(p.publishedAt, p.zone)}` : p.publishAt ? `${p.status === 'draft' ? 'Meant for' : 'Planned for'} ${showMoment(p.publishAt, p.zone)}` : `Changed ${ago(p.updatedAt)}`)
export const Marks = ({ post, size = 20 }: { post: Post; size?: number }) => <span className="flex shrink-0 gap-1">{[...new Set(post.targets.map((t) => t.platform))].map((p) => <PlatformMark key={p} platform={p} size={size} named />)}</span>

function MoveToCampaign({ post, onClose }: { post: Post; onClose: () => void }) {
  const { campaigns } = useSocial(), { change } = usePostActions(), [busy, act] = useAct()
  const put = (id: string | null) => void act(() => change(post.id, { campaignId: id }), id ? 'Moved to the campaign' : 'Taken out of the campaign').then((ok) => ok && onClose())
  return <Modal title="Move to a campaign" width={420} onClose={onClose}><ul className="space-y-1">{[{ id: null, name: 'No campaign', color: '#cbc3d6' }, ...campaigns].map((c) => <li key={c.id ?? ''}><button type="button" disabled={busy} aria-pressed={post.campaignId === c.id} className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-ground', post.campaignId === c.id && 'bg-brand-tint font-medium')} onClick={() => put(c.id)}><span className="size-3 rounded-full" style={{ background: c.color }} />{c.name}</button></li>)}</ul></Modal>
}

/** One post in a list, with everything that can be done without opening it. */
export function PostRow({ post, compact }: { post: Post; compact?: boolean }) {
  const { campaigns, may } = useSocial(), actions = usePostActions(), [busy, act] = useAct(), go = useNavigate(), [moving, setMoving] = useState(false)
  const campaign = campaigns.find((c) => c.id === post.campaignId), failed = post.targets.find((t) => t.status === 'failed'), url = post.targets.find((t) => t.url)?.url, to = `/social/post/${post.id}`
  const remove = async () => { if (await askConfirm({ title: 'Delete this post?', body: post.status === 'published' ? 'Only the record in CANVIO is deleted, with its numbers. The post stays on the platforms.' : 'It is deleted for good.', confirmLabel: 'Delete', danger: true })) void act(() => actions.remove(post.id), 'Post deleted') }
  return (
    <li data-post={post.id} data-status={post.status} className={cx('flex items-center gap-3 py-3', busy && 'opacity-60')}>
      <Link to={to} tabIndex={-1} aria-hidden className="shrink-0">{post.media.length ? <MediaThumb media={post.media[0]} className={cx('rounded-lg', compact ? 'size-11' : 'size-14')} /> : <span className={cx('grid place-items-center rounded-lg bg-ground text-soft', compact ? 'size-11' : 'size-14')}><PencilLine size={18} /></span>}</Link>
      <div className="min-w-0 flex-1">
        <Link to={to} className="line-clamp-1 break-words rounded text-sm font-medium hover:underline">{nameOf(post)}</Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft"><span>{whenOf(post)}</span>{campaign && !compact && <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: campaign.color }} />{campaign.name}</span>}{!compact && post.labels.slice(0, 4).map((l) => <span key={l} className="rounded-full bg-ground px-2 py-0.5">{l}</span>)}</p>
        {failed && <p className="mt-1 line-clamp-2 text-xs text-danger">{PLATFORMS[failed.platform].name}: {failed.error}</p>}
      </div>
      {!compact && post.assignee && <span title={`Made by ${post.assignee.name}`} className="hidden sm:block"><Avatar person={post.assignee} size={24} /></span>}
      <span className="hidden sm:flex"><Marks post={post} /></span>
      <span className="flex flex-col items-end gap-1"><StatusBadge status={post.status} />{post.review !== 'approved' && <ReviewBadge review={post.review} />}</span>
      {!compact && (
        <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label={`More for ${nameOf(post)}`} tip="none" aria-expanded={open} disabled={busy} onClick={toggle} />}>
          <MenuItem icon={PencilLine} onSelect={() => void go(to)}>{may('create') && ['draft', 'scheduled', 'failed'].includes(post.status) ? 'Edit' : 'Open'}</MenuItem>
          {url && <MenuItem icon={ExternalLink} onSelect={() => window.open(url, '_blank', 'noopener,noreferrer')}>View post</MenuItem>}
          {post.status === 'failed' && may('publish') && <MenuItem icon={RotateCcw} onSelect={() => void act(() => actions.act(post.id, 'publish'), 'Trying again')}>Try again</MenuItem>}
          {post.status === 'scheduled' && may('publish') && <MenuItem icon={CalendarX} onSelect={() => void act(() => actions.act(post.id, 'cancel'), 'Called off. It is a draft again')}>Call off</MenuItem>}
          {may('create') && <><MenuItem icon={Copy} onSelect={() => void act(async () => { const p = await actions.act(post.id, 'copy'); void go(`/social/post/${p.id}`) }, 'Copy created')}>Duplicate</MenuItem><MenuItem icon={FolderKanban} onSelect={() => setMoving(true)}>Move to a campaign</MenuItem><MenuDivider /><MenuItem icon={Trash2} danger disabled={post.status === 'publishing'} onSelect={() => void remove()}>Delete</MenuItem></>}
        </Menu>
      )}
      {moving && <MoveToCampaign post={post} onClose={() => setMoving(false)} />}
    </li>
  )
}
export const PostRows = ({ posts, compact }: { posts: Post[]; compact?: boolean }) => <ul className="divide-y divide-line">{posts.map((p) => <PostRow key={p.id} post={p} compact={compact} />)}</ul>
