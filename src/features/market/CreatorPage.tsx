import { BadgeCheck, ExternalLink, Link2, PencilLine } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { Avatar, copyText, useAct, useOnline } from '@/features/online/parts'
import { useTitle } from '@/hooks'
import { BASE, api } from '@/services/workspace/api'
import { CollectionRow, ItemGrid, Long, ReportButton, ReportDialog, Stars, day, many, useAccount } from './parts'
import type { CreatorPage as Data } from './types'

export default function CreatorPage() {
  const { name = '' } = useParams(), { data: c, error, reload } = useOnline<Data>(`/market/creators/${encodeURIComponent(name)}`), [busy, act] = useAct(), signed = useAccount(), [report, setReport] = useState(false)
  useTitle(c?.name ?? 'Creator')
  if (!c) return error ? <EmptyState title="This creator has no page" body={error.status === 404 ? 'They have not shared anything in the marketplace.' : error.message} action={<Link to="/market" className="font-medium text-brand-deep hover:underline">Back to the marketplace</Link>} /> : <Spinner />
  const follow = () => { if (signed()) void act(async () => { await api(c.follows ? 'DELETE' : 'PUT', `/market/creators/${c.username}/follow`, c.follows ? undefined : {}); reload() }, c.follows ? 'You no longer follow them' : 'You hear about their next resources') }
  const facts: [string, React.ReactNode][] = [['Resources', c.resources.toLocaleString()], ['Followers', c.followers.toLocaleString()], ['Following', c.following.toLocaleString()], ['Got by', many(c.got, 'person', 'people')], ['Rating', c.stars === null ? 'No reviews yet' : <Stars key="s" value={c.stars} count={c.reviews} />]]
  return (
    <>
      <div className="h-36 overflow-hidden rounded-2xl bg-ground sm:h-44">{c.cover ? <img src={`${BASE}/market/covers/${c.cover}`} alt="" className="size-full object-cover" /> : <div className="size-full" style={{ background: 'linear-gradient(135deg,#4B00A8 0%,#7100D6 30%,#A000E8 50%,#D000D9 70%,#FF4FCB 100%)' }} />}</div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-2 sm:px-5"><Avatar person={c} size={80} className="-mt-9 rounded-full ring-4 ring-card" />
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0 sm:pt-3"><h1 className="flex items-center gap-1.5 text-xl font-semibold"><span className="truncate">{c.name}</span>{c.verified && <BadgeCheck size={18} role="img" aria-label="Verified creator" className="shrink-0 text-brand" />}</h1><p className="text-[13px] text-soft">@{c.username}, creator since {day(c.since)}</p></div>
        <div className="flex gap-2 sm:pt-3"><Button size="sm" icon={Link2} onClick={() => void copyText(`${location.origin}/market/creator/${c.username}`, 'Link copied')}>Copy link</Button>{c.own ? <Link to="/market/studio/profile" className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-field px-2.5 text-xs font-medium hover:bg-ground"><PencilLine size={14} />Edit page</Link> : <Button size="sm" variant={c.follows ? 'outline' : 'primary'} aria-pressed={c.follows} disabled={busy} onClick={follow}>{c.follows ? 'Following' : 'Follow'}</Button>}</div></div>
      <div className="mt-5 grid gap-5 px-2 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0 space-y-3">{c.about && <Long text={c.about} />}{c.links.length > 0 && <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">{c.links.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer noopener nofollow" className="inline-flex items-center gap-1 break-all rounded text-brand-deep hover:underline"><ExternalLink size={12} aria-hidden />{l.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></li>)}</ul>}</div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-soft">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl></div>
      <CollectionRow title="Collections" list={c.collections} />
      <section className="mt-8"><h2 className="mb-4 text-base font-semibold">Resources</h2>{c.items.length ? <ItemGrid items={c.items} /> : <EmptyState title="Nothing here at the moment" body={c.own ? 'What you publish appears here after it was approved.' : 'Follow them to hear about their next resource.'} />}</section>
      {!c.own && <div className="mt-8"><ReportButton onClick={() => setReport(true)}>Report this creator</ReportButton></div>}
      {report && <ReportDialog about="creator" id={c.id} name={c.name} onClose={() => setReport(false)} />}
    </>
  )
}
