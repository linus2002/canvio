import { ThumbsUp } from 'lucide-react'
import { useState } from 'react'
import { Button, Spinner } from '@/components/ui'
import { Avatar, useAct, useOnline } from '@/features/online/parts'
import { Pick } from '@/features/social/parts'
import { api } from '@/services/workspace/api'
import { askConfirm, askText } from '@/stores/ui'
import { cx } from '@/utils'
import { FiveStars, Long, Pages, PickStars, ReportButton, ReportDialog, Stars, day, many, useAccount } from './parts'
import type { Detail, Paged, Review } from './types'

/** One review. `answer` is for the maker of what it is about. */
export function ReviewLine({ r, onChange, answer, children }: { r: Review; onChange: () => void; answer?: boolean; children?: React.ReactNode }) {
  const [busy, act] = useAct(), signed = useAccount(), [report, setReport] = useState(false)
  const vote = () => { if (signed()) void act(async () => { await api('PUT', `/market/reviews/${r.id}/helpful`, { on: !r.foundHelpful }); onChange() }) }
  const reply = async () => { const text = await askText({ title: r.answer ? 'Change your answer' : 'Answer this review', label: 'Your answer', value: r.answer?.text ?? '', confirmLabel: 'Post answer' }); if (text !== null) void act(async () => { await api('PUT', `/market/reviews/${r.id}/answer`, { text }); onChange() }, 'Answer posted') }
  return (
    <li className="py-4">
      <div className="flex gap-3"><Avatar person={r.by ?? { name: 'Someone who left' }} size={30} />
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="flex flex-wrap items-center gap-x-2"><span className="font-medium">{r.by?.name ?? 'Someone who left'}</span><FiveStars value={r.stars} size={12} /><time className="text-xs text-soft" dateTime={new Date(r.at).toISOString()}>{day(r.at)}{r.edited && ', edited'}</time></p>
          <p className="text-xs text-soft">{r.bought ? 'Bought it' : r.used ? 'Got it from the marketplace' : ''}{r.n > 1 && `, version ${r.n}`}</p>
          {children}
          {r.body && <div className="mt-1.5"><Long text={r.body} /></div>}
          {r.answer && <div className="mt-2 rounded-lg bg-ground p-3"><p className="text-xs text-soft">Answer of the creator, {day(r.answer.at)}</p><p className="mt-0.5 whitespace-pre-wrap break-words">{r.answer.text}</p></div>}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {!r.mine && <button type="button" disabled={busy} aria-pressed={r.foundHelpful} onClick={vote} className={cx('inline-flex items-center gap-1.5 rounded text-xs hover:underline', r.foundHelpful ? 'font-medium text-brand-deep' : 'text-soft')}><ThumbsUp size={12} aria-hidden />Helpful{r.helpful > 0 && ` (${r.helpful})`}</button>}
            {r.mine && r.helpful > 0 && <span className="text-xs text-soft">{many(r.helpful, 'person', 'people')} found this helpful</span>}
            {answer && <button type="button" disabled={busy} onClick={() => void reply()} className="rounded text-xs font-medium text-brand-deep hover:underline">{r.answer ? 'Change answer' : 'Answer'}</button>}
            {!r.mine && <ReportButton onClick={() => setReport(true)} />}
          </div>
        </div>
      </div>
      {report && <ReportDialog about="review" id={r.id} name="this review" onClose={() => setReport(false)} />}
    </li>
  )
}

function Write({ item: i, onDone }: { item: Detail; onDone: () => void }) {
  const mine = i.mine?.review, [stars, setStars] = useState(mine?.stars ?? 0), [body, setBody] = useState(mine?.body ?? ''), [open, setOpen] = useState(!mine), [busy, act] = useAct()
  if (!open) return <div className="flex gap-2"><Button size="sm" onClick={() => setOpen(true)}>Change your review</Button><Button size="sm" variant="ghost" onClick={async () => { if (await askConfirm({ title: 'Delete your review?', body: 'Your stars and words are removed.', confirmLabel: 'Delete', danger: true })) void act(async () => { await api('DELETE', `/market/items/${i.id}/review`); onDone() }, 'Review deleted') }}>Delete it</Button></div>
  return (
    <form className="rounded-xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api('PUT', `/market/items/${i.id}/review`, { stars, body }); setOpen(false); onDone() }, 'Review posted') }}>
      <p className="mb-2 text-[13px] font-medium">{mine ? 'Your review' : 'How is it?'}</p><PickStars value={stars} onChange={setStars} />
      <textarea aria-label="Your review" className="field mt-3 min-h-20" maxLength={2000} placeholder="What works well, and what does not? You can leave this empty." value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="mt-3 flex gap-2"><Button type="submit" variant="primary" size="sm" disabled={busy || !stars}>Post review</Button>{mine && <Button size="sm" onClick={() => setOpen(false)}>Cancel</Button>}</div>
    </form>
  )
}

export function Reviews({ item: i, onChange }: { item: Detail; onChange: () => void }) {
  const [sort, setSort] = useState('helpful'), [page, setPage] = useState(1), { data: d, reload } = useOnline<Paged<Review>>(`/market/items/${i.id}/reviews?sort=${sort}&page=${page}`), changed = () => { reload(); onChange() }
  return (
    <section id="reviews" className="mt-8 scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">Reviews</h2>{!!d && d.total > 1 && <Pick label="Order of reviews" value={sort} onChange={(v) => { setSort(v); setPage(1) }} options={[['helpful', 'Most helpful'], ['new', 'Newest'], ['high', 'Highest rated'], ['low', 'Lowest rated']]} />}</div>
      {i.stars !== null && <div className="mb-4 flex flex-wrap items-center gap-6"><p className="text-2xl font-semibold"><Stars value={i.stars} size={20} /><span className="block text-xs font-normal text-soft">{many(i.reviews, 'review')}</span></p>
        <ul className="min-w-48 flex-1 space-y-1">{[5, 4, 3, 2, 1].map((n) => <li key={n} className="flex items-center gap-2 text-xs text-soft"><span className="w-12 shrink-0">{many(n, 'star')}</span><span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-ground"><span className="block h-full rounded-full bg-[#c77700]" style={{ width: `${((i.spread[n] ?? 0) / Math.max(1, i.reviews)) * 100}%` }} /></span><span className="w-6 shrink-0 text-right tabular-nums">{i.spread[n] ?? 0}</span></li>)}</ul></div>}
      {i.mine?.review?.hidden ? <p className="text-[13px] text-soft">Your review was taken down by a reviewer. {i.mine.review.hiddenWhy}</p> : i.mine?.got && !i.own && !i.hidden ? <Write key={i.mine.review?.id ?? 'new'} item={i} onDone={changed} /> : !i.own && <p className="text-[13px] text-soft">Only people who got this resource can review it.</p>}
      {!d ? <Spinner /> : d.items.length ? <ul className="mt-2 divide-y divide-line">{d.items.map((r) => <ReviewLine key={r.id} r={r} onChange={reload} answer={i.own} />)}</ul> : <p className="mt-2 text-[13px] text-soft">No reviews yet.</p>}
      {d && <Pages page={d.page} pages={d.pages} onPage={setPage} />}
    </section>
  )
}
