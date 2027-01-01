import { ArrowRight, CircleAlert, PlugZap } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { PLATFORMS } from '../../../shared/social.mjs'
import { EmptyState } from '@/components/ui'
import { useOnline } from '@/features/online/parts'
import { Card, PageHead, PlatformMark, STATUS } from './parts'
import { PostRows } from './PostRow'
import { usePosts, useSocial, useSocialNews, withTeam } from './store'
import { showDate } from './time'
import { big, sum } from './numbers'
import type { NumbersPage, PostStatus } from './types'

const More = ({ to, children }: { to: string; children: string }) => <Link to={to} className="inline-flex items-center gap-1 rounded text-[13px] font-medium text-brand-deep hover:underline">{children}<ArrowRight size={14} /></Link>
const WAY: Record<PostStatus, string> = { draft: 'drafts', scheduled: 'scheduled', publishing: 'scheduled', published: 'published', failed: 'failed' }

export default function Overview() {
  const { accounts, campaigns, counts, waiting, queue, teamId, zone, may, now } = useSocial()
  const soon = usePosts({ status: 'scheduled,publishing', sort: 'soon', size: 5 }), out = usePosts({ status: 'published', size: 5 }), failed = usePosts({ status: 'failed', size: 3 }), from = useMemo(() => Math.floor(now / 86_400_000) * 86_400_000 - 29 * 86_400_000, [Math.floor(now / 86_400_000)]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data, reload } = useOnline<NumbersPage>(withTeam('/social/numbers', teamId, { from }))
  useSocialNews(teamId, reload)
  const broken = accounts.filter((a) => a.status !== 'ok'), running = campaigns.filter((c) => c.status === 'active' || c.status === 'planned').slice(0, 4)
  return (
    <div className="space-y-5">
      <PageHead title="Social media" note="Plan, publish and follow posts made with your CANVIO designs." />
      {broken.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-[#fff2dc] p-3.5 text-[13px]"><CircleAlert size={17} /><span className="flex-1">{broken.map((a) => `${a.name} (${PLATFORMS[a.platform].name})`).join(', ')} {broken.length === 1 ? 'needs' : 'need'} to be connected again. Posts to {broken.length === 1 ? 'it' : 'them'} will fail until then.</span><More to="/social/accounts">Connect again</More></div>}
      {queue.late > 0 && <div role="status" className="rounded-xl bg-[#fff2dc] p-3.5 text-[13px]">{queue.late === 1 ? 'One task is' : `${queue.late} tasks are`} running late on the server and will be caught up.</div>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Posts by status">
        {(['draft', 'scheduled', 'publishing', 'published', 'failed'] as PostStatus[]).map((s) => { const x = STATUS[s]; return <li key={s}><Link to={`/social/${WAY[s]}`} className="block rounded-2xl border border-line bg-white p-4 hover:border-field"><span className="flex items-center gap-1.5 text-[13px]" style={{ color: x.ink }}><x.icon size={15} />{s === 'draft' ? 'Drafts' : x.label}</span><span className="mt-1 block text-2xl font-semibold tabular-nums">{counts[s] ?? 0}</span></Link></li> })}
        <li><Link to="/social/review" className="block rounded-2xl border border-line bg-white p-4 hover:border-field"><span className="text-[13px] text-[#1a5a7d]">In review</span><span className="mt-1 block text-2xl font-semibold tabular-nums">{waiting}</span></Link></li>
      </ul>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          {!!failed.posts?.length && <Card title="Needs attention" action={<More to="/social/failed">All failed posts</More>}><PostRows posts={failed.posts} compact /></Card>}
          <Card title="Coming up" action={<More to="/social/calendar">Calendar</More>}>{soon.posts?.length ? <PostRows posts={soon.posts} compact /> : <p className="text-[13px] text-soft">{soon.posts ? 'Nothing is planned.' : 'Loading'}</p>}</Card>
          <Card title="Recently published" action={<More to="/social/published">All published</More>}>{out.posts?.length ? <PostRows posts={out.posts} compact /> : <p className="text-[13px] text-soft">{out.posts ? 'Nothing has been published yet.' : 'Loading'}</p>}</Card>
        </div>
        <div className="space-y-5">
          <Card title="Accounts" action={<More to="/social/accounts">Manage</More>}>
            {accounts.length ? <ul className="space-y-3">{accounts.slice(0, 8).map((a) => <li key={a.id} className="flex items-center gap-3 text-[13px]"><PlatformMark platform={a.platform} size={28} named /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="block truncate text-xs text-soft">{a.status === 'ok' ? 'Connected' : 'Connect again'}</span></span>{typeof a.numbers?.followers === 'number' && <span className="text-right text-xs text-soft"><span className="block text-sm font-medium tabular-nums text-ink">{big(a.numbers.followers)}</span>followers</span>}</li>)}</ul>
              : <EmptyState icon={PlugZap} title="No account connected" body={may('accounts') ? 'Connect a Page, profile or channel to publish to it.' : 'An admin of the team can connect accounts.'} action={may('accounts') ? <Link to="/social/accounts" className="brand-action inline-flex h-9 items-center rounded-lg px-3.5 text-[13px] font-medium text-white">Connect an account</Link> : undefined} />}
          </Card>
          <Card title="Last 30 days" action={<More to="/social/analytics">Analytics</More>}>
            {data ? data.posts.length ? <dl className="grid grid-cols-2 gap-4">{(['engagement', 'reach', 'likes', 'comments'] as const).map((m) => { const s = sum(data.posts, m); return <div key={m}><dt className="text-[13px] capitalize text-soft">{m}</dt><dd className="text-xl font-semibold tabular-nums">{s.known ? big(s.total) : <span title="No platform gave this number yet">–</span>}</dd><dd className="text-xs text-soft">{s.known} of {data.posts.length} posts</dd></div> })}</dl> : <p className="text-[13px] text-soft">Numbers appear here after the first post since {showDate(from, zone)}.</p> : <p className="text-[13px] text-soft">Loading</p>}
          </Card>
          <Card title="Campaigns" action={<More to="/social/campaigns">All</More>}>
            {running.length ? <ul className="space-y-3">{running.map((c) => { const total = Object.values(c.posts).reduce((a, b) => a + b, 0), done = c.posts.published ?? 0; return <li key={c.id}><Link to={`/social/campaigns/${c.id}`} className="block rounded text-[13px] hover:underline"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: c.color }} /><span className="min-w-0 flex-1 truncate font-medium">{c.name}</span><span className="text-xs text-soft">{done} of {total} out</span></span></Link></li> })}</ul> : <p className="text-[13px] text-soft">No campaign is running.</p>}
          </Card>
        </div>
      </div>
    </div>
  )
}
