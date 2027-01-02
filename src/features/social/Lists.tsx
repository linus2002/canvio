import { FileText, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { cx } from '@/utils'
import { Card, Pick, Stale } from './parts'
import { PostRows } from './PostRow'
import { useLater, usePosts, useSocial } from './store'

export type ListName = 'posts' | 'drafts' | 'review' | 'scheduled' | 'published' | 'failed'
const LISTS: Record<ListName, { label: string; query: Record<string, string>; empty: [string, string] }> = {
  posts: { label: 'All', query: {}, empty: ['No posts yet', 'Write the first one, or start from one of your designs.'] },
  drafts: { label: 'Drafts', query: { status: 'draft' }, empty: ['No drafts', 'Posts are kept here while you write them.'] },
  review: { label: 'In review', query: { review: 'pending' }, empty: ['Nothing to review', 'Posts that wait for approval show up here.'] },
  scheduled: { label: 'Scheduled', query: { status: 'scheduled,publishing', sort: 'soon' }, empty: ['Nothing is planned', 'Give a draft a date and time to plan it.'] },
  published: { label: 'Published', query: { status: 'published' }, empty: ['Nothing has been published', 'A post moves here once every platform has confirmed it.'] },
  failed: { label: 'Failed', query: { status: 'failed' }, empty: ['Nothing failed', 'When a platform refuses a post, you see why here and can try again.'] },
}
const PAGE = 40

export default function Lists({ list }: { list: ListName }) {
  const { campaigns, counts, waiting, may } = useSocial(), [typed, setTyped] = useState(''), [q, setQ] = useState(''), [campaign, setCampaign] = useState(''), [size, setSize] = useState(PAGE), later = useLater(setQ, 250), l = LISTS[list]
  useEffect(() => setSize(PAGE), [list, q, campaign])
  const { posts, total, error, reload } = usePosts({ ...l.query, q, campaign, size })
  const n: Partial<Record<ListName, number>> = { drafts: counts.draft, review: waiting, scheduled: (counts.scheduled ?? 0) + (counts.publishing ?? 0), published: counts.published, failed: counts.failed }
  return (
    <div>
      <h1 className="sr-only">Posts</h1>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Strip as="nav" aria-label="Kinds of posts" className="flex max-w-full gap-1 rounded-lg bg-card p-1">{(Object.keys(LISTS) as ListName[]).map((k) => <NavLink key={k} to={`/social/${k}`} className={({ isActive }) => cx('flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px]', isActive ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground')}>{LISTS[k].label}{!!n[k] && <span className="tabular-nums">{n[k]}</span>}</NavLink>)}</Strip>
        <label className="relative ml-auto min-w-44 flex-1 sm:max-w-64"><span className="sr-only">Search posts</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input type="search" className="field h-9 pl-9" placeholder="Search posts" value={typed} onChange={(e) => { setTyped(e.target.value); later(e.target.value.trim()) }} /></label>
        <Pick label="Campaign" value={campaign} onChange={setCampaign} options={[['', 'Every campaign'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      {error && posts && <div className="mb-4"><Stale error={error} again={reload} /></div>}
      {error && !posts ? <EmptyState title="The posts could not be loaded" body={error.message} action={<Button onClick={reload}>Try again</Button>} /> : !posts ? <Spinner label="Loading posts" /> : posts.length ? <Card className="py-1"><PostRows posts={posts} /></Card> : <EmptyState icon={FileText} title={q || campaign ? 'No post fits' : l.empty[0]} body={q || campaign ? 'Try another word or campaign.' : l.empty[1]} action={!q && may('create') && ['posts', 'drafts', 'scheduled'].includes(list) ? <Link to="/social/new" className="inline-flex h-9 items-center rounded-lg border border-field bg-card px-3.5 text-[13px] font-medium hover:bg-ground">Create post</Link> : undefined} />}
      {posts && posts.length < total && <Button className="mt-4" onClick={() => setSize(Math.min(500, size + PAGE))}>Show more ({total - posts.length})</Button>}
    </div>
  )
}
