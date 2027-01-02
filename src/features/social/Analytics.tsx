import { ArrowDown, ArrowUp, ChartNoAxesColumn, Download, ExternalLink, FileText, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { METRICS, METRIC_NAMES, PLATFORMS, formatOf, gives, whyNot, type Metric } from '../../../shared/social.mjs'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, IconButton, Modal, Spinner } from '@/components/ui'
import { Notice, useAct, useOnline } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { cx, timeAgo } from '@/utils'
import { Bars, Columns, Line, SERIES } from './charts'
import { big, perPeriod, rangeOf, sum } from './numbers'
import { Card, Label, PageHead, Pick, PlatformMark } from './parts'
import { ReportDialog } from './ReportDialog'
import { useSocial, useSocialNews, withTeam } from './store'
import { addDays, dayKey, dayOf, showCalendarDay, showDate, showMoment, zoneName, type Day } from './time'
import type { Numbers, NumbersPage, PostNumbers } from './types'

const reason = (p: PostNumbers, m: Metric): string => (!gives(p.platform, p.kind, m) ? whyNot(p.platform, p.kind, m) : p.none || (p.at ? `${PLATFORMS[p.platform].name} has not given this number for the post.` : 'Not fetched yet.'))

/** Totals. Each tile says how many posts it could count, because platforms leave numbers out. */
export function NumberTiles({ posts }: { posts: PostNumbers[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {METRICS.map((m) => { const s = sum(posts, m), why = [...new Set(posts.filter((p) => p.numbers[m] === null).map((p) => reason(p, m)))]; return (
        <div key={m} data-metric={m} className="rounded-2xl border border-line bg-card p-4"><dt className="text-[13px] text-soft">{METRIC_NAMES[m]}</dt><dd className="mt-0.5 text-2xl font-semibold">{s.known ? <span title={s.total.toLocaleString()}>{big(s.total)}</span> : <><span aria-hidden>–</span><span className="sr-only">Not available</span></>}</dd><dd className="mt-0.5 text-xs text-soft" title={why.join('\n')}>{s.known ? `from ${s.known} of ${posts.length} ${posts.length === 1 ? 'post' : 'posts'}` : why[0] ?? 'Not available'}</dd></div>
      ) })}
    </dl>
  )
}

const COLUMNS: Metric[] = ['impressions', 'views', 'reach', 'engagement', 'likes', 'comments', 'shares', 'saves', 'clicks']
export function PostTable({ posts, chosen, onChoose }: { posts: PostNumbers[]; chosen?: string[]; onChoose?: (ids: string[]) => void }) {
  const { zone } = useSocial(), [by, setBy] = useState<Metric | 'publishedAt'>('publishedAt'), [up, setUp] = useState(false), [open, setOpen] = useState<PostNumbers | null>(null), [n, setN] = useState(25), designs = useLibrary((s) => s.designs)
  const list = useMemo(() => [...posts].sort((a, b) => { const x = by === 'publishedAt' ? a.publishedAt : a.numbers[by], y = by === 'publishedAt' ? b.publishedAt : b.numbers[by]; return x === null ? (y === null ? 0 : 1) : y === null ? -1 : up ? x - y : y - x }), [posts, by, up])
  const head = (k: typeof by, label: string) => <th key={k} scope="col" aria-sort={by === k ? (up ? 'ascending' : 'descending') : undefined} className={cx('whitespace-nowrap px-2 py-2 font-medium', k !== 'publishedAt' && 'text-right')}><button type="button" className="inline-flex items-center gap-1 rounded hover:underline" onClick={() => { if (by === k) setUp(!up); else { setBy(k); setUp(false) } }}>{label}{by === k && (up ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>
  return (
    <Card title="Posts" note={onChoose ? 'Choose up to 4 to compare them.' : undefined}>
      <Strip className="flex relative -mx-5 px-5" tabIndex={0} role="region" aria-label="Numbers of each post">
        <table className="w-full min-w-[980px] text-[13px]"><thead><tr className="border-b border-line text-left text-xs text-soft">{onChoose && <th className="w-8"><span className="sr-only">Compare</span></th>}<th scope="col" className="px-2 py-2 font-medium">Post</th>{head('publishedAt', 'Published')}{COLUMNS.map((m) => head(m, METRIC_NAMES[m]))}<th className="w-20"><span className="sr-only">More</span></th></tr></thead>
          <tbody>{list.slice(0, n).map((p) => { const on = chosen?.includes(p.id), to = p.design && designs.some((d) => d.id === p.design!.id) ? `/${p.design.kind}/${p.design.id}` : null; return (
            <tr key={p.id} data-numbers={p.id} className="border-b border-line last:border-0">
              {onChoose && <td><input type="checkbox" aria-label={`Compare ${p.title}`} className="accent-brand" checked={!!on} disabled={!on && (chosen?.length ?? 0) >= 4} onChange={() => onChoose(on ? chosen!.filter((x) => x !== p.id) : [...chosen!, p.id])} /></td>}
              <th scope="row" className="max-w-64 px-2 py-2.5 text-left font-normal"><span className="flex items-center gap-2"><PlatformMark platform={p.platform} size={22} named /><span className="min-w-0"><Link to={`/social/post/${p.postId}`} className="block truncate rounded font-medium hover:underline">{p.title}</Link><span className="block truncate text-xs text-soft">{p.accountName}, {formatOf(p.platform, p.format).name.toLowerCase()}</span></span></span></th>
              <td className="whitespace-nowrap px-2">{showDate(p.publishedAt, zone)}</td>
              {COLUMNS.map((m) => <td key={m} className="px-2 text-right tabular-nums" title={p.numbers[m] === null ? reason(p, m) : p.numbers[m]!.toLocaleString()}>{p.numbers[m] === null ? <span className="text-soft"><span aria-hidden>–</span><span className="sr-only">Not available. {reason(p, m)}</span></span> : big(p.numbers[m]!)}</td>)}
              <td className="whitespace-nowrap text-right"><IconButton icon={ChartNoAxesColumn} size={15} className="size-7" tip="none" label={`History of ${p.title}`} onClick={() => setOpen(p)} />{to && <Link to={to} aria-label={`Open the design of ${p.title}`} title="Open the design" className="inline-grid size-7 place-items-center rounded-lg align-top hover:bg-ground"><FileText size={15} /></Link>}</td>
            </tr>
          ) })}</tbody></table>
      </Strip>
      {list.length > n && <Button size="sm" className="mt-3" onClick={() => setN(n + 50)}>Show more ({list.length - n})</Button>}
      {open && <History p={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}

/** How one post did, day by day, with where it came from. */
function History({ p, onClose }: { p: PostNumbers; onClose: () => void }) {
  const { zone, campaigns } = useSocial(), { data, error } = useOnline<{ targetId: string; days: { day: number; at: number; numbers: Partial<Numbers> }[] }[]>(`/social/posts/${p.postId}/numbers`), days = data?.find((t) => t.targetId === p.id)?.days, given = METRICS.filter((m) => days?.some((d) => typeof d.numbers[m] === 'number')), [m, setM] = useState<Metric>(), show = m ?? (given.includes('engagement') ? 'engagement' : given[0]), design = useLibrary((s) => s.designs.find((d) => d.id === p.design?.id))
  const facts: [string, React.ReactNode][] = [['Platform', `${PLATFORMS[p.platform].name}, ${p.accountName}`], ['Published', showMoment(p.publishedAt, zone)], ['Campaign', campaigns.find((c) => c.id === p.campaignId)?.name ?? 'None'], ['Post ID', p.remoteId ?? 'Not given by the platform'], ['Address', p.url ? <a className="inline-flex items-center gap-1 text-brand-deep underline" href={p.url} target="_blank" rel="noreferrer noopener">Open<ExternalLink size={13} /></a> : 'Not given by the platform'], ['Design', p.design ? design ? <Link className="text-brand-deep underline" to={`/${design.kind}/${design.id}`}>{p.design.title}</Link> : `${p.design.title} (not in this browser)` : 'Made without a design'], ['Numbers from', p.at ? timeAgo(p.at) : 'Not fetched yet']]
  return (
    <Modal title={p.title} width={640} onClose={onClose}>
      {error ? <Notice tone="error">{error.message}</Notice> : !days ? <Spinner /> : show ? <><div className="mb-3 flex items-center gap-2"><Pick label="Number" value={show} onChange={(v) => setM(v as Metric)} options={given.map((x) => [x, METRIC_NAMES[x]])} /><span className="text-xs text-soft">Total at the end of each day</span></div><Line name={`${METRIC_NAMES[show]} of ${p.title}`} unit={METRIC_NAMES[show].toLowerCase()} height={180} points={days.map((d) => ({ label: showDate(d.at, zone).replace(/,? \d{4}$/, ''), value: d.numbers[show] ?? null }))} /></> : <Notice>{p.none || 'No numbers have been given for this post yet. They are fetched for the first time about an hour after it goes out.'}</Notice>}
      <dl className="mt-4 grid grid-cols-[110px_1fr] gap-y-1.5 border-t border-line pt-4 text-[13px]">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
    </Modal>
  )
}

const RANGES: [string, string][] = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['own', 'Own dates']]
const parse = (s: string): Day | null => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); return m && +m[1] > 1999 ? { year: +m[1], month: +m[2], day: +m[3] } : null }

export default function Analytics() {
  const { accounts, campaigns, zone, teamId, may, reload: again } = useSocial(), today = dayOf(Date.now(), zone), [range, setRange] = useState('30'), [own, setOwn] = useState({ from: dayKey(addDays(today, -29)), to: dayKey(today) }), [account, setAccount] = useState(''), [campaign, setCampaign] = useState(''), [chosen, setChosen] = useState<string[]>([]), [report, setReport] = useState(false), [busy, act] = useAct()
  const first = (range === 'own' && parse(own.from)) || addDays(today, -(Number(range) || 30) + 1), last = (range === 'own' && parse(own.to)) || today, wrong = dayKey(last) < dayKey(first), r = rangeOf(first, last, zone), days = Math.max(1, Math.round((Date.UTC(last.year, last.month - 1, last.day) - Date.UTC(first.year, first.month - 1, first.day)) / 86_400_000) + 1)
  const { data, error, reload } = useOnline<NumbersPage>(wrong ? null : withTeam('/social/numbers', teamId, { ...r, account, campaign }))
  useSocialNews(teamId, reload)
  const periods = useMemo(() => (data ? perPeriod(data.posts, first, days, zone) : []), [data, dayKey(first), days, zone]) // eslint-disable-line react-hooks/exhaustive-deps
  const compare = chosen.map((id) => data?.posts.find((p) => p.id === id)).filter((p) => !!p), paid = accounts.filter((a) => a.paidNumbers && (!account || a.id === account)), size = periods[0]?.days ?? 1
  const label = (d: Day) => showCalendarDay(d, { day: 'numeric', month: 'short' })
  const refresh = (id: string) => void act(() => api('POST', `/social/accounts/${id}/numbers`), 'New numbers fetched').then(() => { reload(); again() })
  return (
    <div className="space-y-5">
      <PageHead title="Analytics" note="These numbers come from the platforms. Where a platform gives none, you see a dash and the reason."><Button icon={Download} disabled={!data} onClick={() => setReport(true)}>Reports</Button></PageHead>
      <div className="flex flex-wrap items-end gap-2">
        <Pick label="Period" value={range} onChange={setRange} options={RANGES} />
        {range === 'own' && <><Label text="From"><input type="date" className="field h-9 font-normal" value={own.from} onChange={(e) => setOwn({ ...own, from: e.target.value })} /></Label><Label text="To"><input type="date" className="field h-9 font-normal" value={own.to} onChange={(e) => setOwn({ ...own, to: e.target.value })} /></Label></>}
        <Pick label="Account" value={account} onChange={setAccount} options={[['', 'Every account'], ...accounts.map((a): [string, string] => [a.id, `${a.name} (${PLATFORMS[a.platform].name})`])]} />
        <Pick label="Campaign" value={campaign} onChange={setCampaign} options={[['', 'Every campaign'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} />
        {may('create') && accounts.filter((a) => a.id === account && !a.paidNumbers && a.status === 'ok').map((a) => <Button key={a.id} icon={RefreshCw} disabled={busy} onClick={() => refresh(a.id)}>Fetch now</Button>)}
      </div>
      {wrong && <Notice tone="error">The first day comes after the last.</Notice>}
      {paid.length > 0 && may('create') && <Notice><span className="flex flex-wrap items-center gap-3"><span className="flex-1">X charges the owner of the app for each look at numbers, so CANVIO only asks when you say so.</span>{paid.map((a) => <Button key={a.id} size="sm" icon={RefreshCw} disabled={busy} onClick={() => refresh(a.id)}>Fetch for {a.name}</Button>)}</span></Notice>}
      {error && !data ? <EmptyState title="The numbers could not be loaded" body={error.message} action={<Button onClick={reload}>Try again</Button>} /> : !data ? !wrong && <Spinner label="Loading numbers" /> : (
        <>
          {data.posts.length ? <NumberTiles posts={data.posts} /> : <EmptyState icon={ChartNoAxesColumn} title="Nothing was published in this period" body="Choose a longer period, or another account or campaign." />}
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {data.posts.length > 0 && <Card title="Posts published" note={size === 1 ? 'Per day' : size === 7 ? 'Per week' : 'Per 30 days'}><Columns name="Posts published" unit={size === 1 ? 'published' : `in ${size} days`} points={periods.map((p) => ({ label: label(p.at), value: p.n }))} /></Card>}
            {data.followers.length > 0 && !campaign && <Card title="Followers" note="Each account has its own scale. CANVIO counts from the day an account was connected."><div className="grid gap-5 sm:grid-cols-2">{data.followers.map((f) => { const a = accounts.find((x) => x.id === f.accountId), known = f.days.filter((d) => d.followers !== null); if (!a) return null; const change = known.length > 1 ? known[known.length - 1].followers! - known[0].followers! : null; return <div key={f.accountId} data-followers={a.platform}><p className="flex items-center gap-2 text-[13px]"><PlatformMark platform={a.platform} size={18} named /><span className="min-w-0 flex-1 truncate font-medium">{a.name}</span></p>{known.length ? <><p className="mt-1 text-lg font-semibold">{big(known[known.length - 1].followers!)}{change !== null && <span className="ml-2 text-xs font-normal text-soft">{change >= 0 ? '+' : '−'}{Math.abs(change).toLocaleString()} in this period</span>}</p>{known.length > 1 && <Line name={`Followers of ${a.name}`} unit="followers" points={f.days.map((d) => ({ label: showCalendarDay(dayOf(d.day, 'UTC'), { day: 'numeric', month: 'short' }), value: d.followers }))} />}</> : <p className="mt-1 text-xs text-soft">{gives(a.platform, a.kind, 'followers') ? 'No count yet for this period.' : whyNot(a.platform, a.kind, 'followers')}</p>}</div> })}</div></Card>}
          </div>
          {compare.length > 1 && <Card title="Comparison" action={<Button size="sm" onClick={() => setChosen([])}>Clear</Button>}><ul className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-[13px]">{compare.map((p, i) => <li key={p.id} className="flex max-w-xs items-center gap-2"><span className="size-3 shrink-0 rounded-sm" style={{ background: SERIES[i] }} /><PlatformMark platform={p.platform} size={16} named /><span className="truncate">{p.title}</span></li>)}</ul><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{METRICS.filter((m) => compare.some((p) => p.numbers[m] !== null)).map((m) => <Bars key={m} name={METRIC_NAMES[m]} rows={compare.map((p, i) => ({ label: p.title, value: p.numbers[m], color: SERIES[i], why: reason(p, m) }))} />)}</div></Card>}
          {data.posts.length > 0 && <PostTable posts={data.posts} chosen={chosen.filter((id) => data.posts.some((p) => p.id === id))} onChoose={setChosen} />}
          <p className="text-xs text-soft">Days in {zoneName(zone)}. Engagement counts likes, comments, shares and saves; for Instagram it is the total Instagram reports.</p>
        </>
      )}
      {report && data && <ReportDialog range={r} days={[first, last]} account={account} campaign={campaign} onClose={() => setReport(false)} />}
    </div>
  )
}
