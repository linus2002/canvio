import { ArrowLeft, ChartColumn, Download, FileDown, MousePointerClick, Search, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { canGrade, grade, inWords, rightWords } from '@shared/player.mjs'
import { Button, EmptyState, IconButton, Segmented, Spinner } from '@/components/ui'
import { Notice, fullTime, useAct, useOnline } from '@/features/online/parts'
import { Columns, SERIES } from '@/features/social/charts'
import { csv } from '@/features/social/numbers'
import { Card, Pick } from '@/features/social/parts'
import { useTitle } from '@/hooks'
import { api, apiFile, atLeast } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import { onNews } from '@/stores/workspace'
import { cx, downloadBlob, errorMessage, formatBytes } from '@/utils'
import { addressOf, type AnswerPage, type AnswerRow, type Asked, type Numbers, type PlayCard, type QuestionSum, type Summary } from './online'

const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–')
const points = (n: number | null) => (n === null ? '' : n.toLocaleString(undefined, { maximumFractionDigits: 2 }))
const length = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`)
const SCREENS: Record<string, string> = { computer: 'Computer', tablet: 'Tablet', phone: 'Phone' }

const Fact = ({ name, value, note }: { name: string; value: string; note?: string }) => <div className="rounded-2xl border border-line bg-card p-4"><dt className="text-[13px] text-soft">{name}</dt><dd className="mt-0.5 text-2xl font-semibold">{value}</dd>{note && <dd className="mt-0.5 text-xs text-soft">{note}</dd>}</div>

/** Named bars with their numbers, as a share of `of` or next to the longest. */
const Rows = ({ rows, of, max = of ?? 1 }: { rows: { id: string; name: string; n: number; more?: string | false }[]; of?: number; max?: number }) => <ul className="space-y-2">{rows.map((r) => (
  <li key={r.id} className="text-[13px]"><span className="mb-1 flex justify-between gap-3"><span className="min-w-0 break-words">{r.name}{r.more && <span className={cx('ml-1.5 text-xs', r.more === 'Right answer' ? 'font-medium text-good' : 'text-soft')}>{r.more}</span>}</span><span className="shrink-0 tabular-nums">{r.n.toLocaleString()}{of !== undefined && <span className="text-soft"> ({share(r.n, of)})</span>}</span></span>
    <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-ground"><span className="block h-full rounded-full" style={{ width: `${max ? (r.n / max) * 100 : 0}%`, background: SERIES[0] }} /></span></li>))}</ul>

/** Days without a visit are days too. */
function everyDay(n: Numbers, days: number): { label: string; value: number; answered: number }[] {
  const size = days > 200 ? 30 : days > 45 ? 7 : 1, out: { label: string; value: number; answered: number }[] = []
  for (let i = 0; i < days; i += size) out.push({ label: new Date(n.from + i * 86_400_000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }), value: 0, answered: 0 })
  for (const d of n.days) { const b = out[Math.floor((d.at - n.from) / 86_400_000 / size)]; if (b) { b.value += d.visits; b.answered += d.answered } }
  return out
}
function Overview({ id }: { id: string }) {
  const [days, setDays] = useState(30), [table, setTable] = useState(false), { data: n, error, reload } = useOnline<Numbers>(`/projects/${id}/play/numbers?days=${days}`)
  useFresh(id, reload)
  if (!n) return error ? <Notice tone="error">{error.message}</Notice> : <Spinner label="Loading numbers" />
  const list = everyDay(n, days), unit = days > 200 ? 'visits in 30 days' : days > 45 ? 'visits in 7 days' : 'visits', all = (rows: { n: number }[]) => Math.max(1, ...rows.map((r) => r.n))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><Pick label="Period" value={String(days)} onChange={(v) => setDays(Number(v))} options={[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months']]} />{!n.play.counts && <span className="text-[13px] text-soft">Counting visits is off. Turn it on under Publish.</span>}</div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact name="Visits" value={n.visits.toLocaleString()} note={n.seconds ? `${length(n.seconds)} on average` : undefined} />
        <Fact name="Visitors" value={n.visitors.toLocaleString()} note={n.unknown ? `Not known for ${n.unknown} ${n.unknown === 1 ? 'visit' : 'visits'}` : 'Counted once a day'} />
        <Fact name="Reached the end" value={share(n.ended, n.visits)} note={n.visits ? `${n.ended} of ${n.visits} visits` : undefined} />
        {!n.play.film && <Fact name="Answers sent" value={n.answers.toLocaleString()} note={n.visits && n.play.counts ? `${share(n.answered, n.visits)} of visits` : undefined} />}
        {n.score !== null && <Fact name="Average score" value={`${Math.round(n.score * 100)}%`} note={n.timed ? `Time ran out ${n.timed} ${n.timed === 1 ? 'time' : 'times'}` : undefined} />}
        {n.graded > 0 && <Fact name="Passed" value={share(n.passed, n.graded)} note={`${n.passed} of ${n.graded}, with ${n.pass}% or more`} />}
      </dl>
      <Card title={days > 200 ? 'Visits per 30 days' : days > 45 ? 'Visits per week' : 'Visits per day'} action={<Button size="sm" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show as a chart' : 'Show as a table'}</Button>}>
        {table ? <div className="thin-scroll max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="Visits as a table"><table className="w-full text-[13px]"><thead><tr className="border-b border-line text-left text-xs text-soft"><th scope="col" className="py-2 font-medium">{days > 45 ? 'From' : 'Day'}</th><th scope="col" className="text-right font-medium">Visits</th><th scope="col" className="text-right font-medium">With answers</th></tr></thead><tbody>{list.map((d) => <tr key={d.label} className="border-b border-line last:border-0"><th scope="row" className="py-1.5 text-left font-normal">{d.label}</th><td className="text-right tabular-nums">{d.value}</td><td className="text-right tabular-nums">{d.answered}</td></tr>)}</tbody></table></div>
          : <Columns name="Visits" unit={unit} points={list} />}
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {n.pages.some((p) => p.n) && <Card title={n.play.film ? 'How far people watched' : 'Pages'} note={n.play.film ? 'Visits that got to each point' : 'How often each page was opened'}><Rows max={all(n.pages)} rows={n.pages.map((p) => ({ id: p.id, name: p.name, n: p.n, more: p.popup && 'Popup' }))} /></Card>}
        {n.clicks.length > 0 && <Card title="What people pressed" note="How many times, with the page it is on"><Rows max={all(n.clicks)} rows={n.clicks.slice(0, 12).map((c) => ({ id: c.id, name: c.name, n: c.n, more: c.page }))} /></Card>}
        {n.scores.length > 0 && <Card title="Scores" note="How many people scored in each range"><Columns name="People per score" unit="people" points={Array.from({ length: 10 }, (_, i) => ({ label: i === 9 ? '90-100%' : `${i * 10}-${i * 10 + 9}%`, value: n.scores.find((s) => s.part === i)?.n ?? 0 }))} /></Card>}
        {n.screens.length > 0 && <Card title="Screens" note="What people used"><Rows of={n.visits} rows={n.screens.map((s) => ({ id: s.screen, name: SCREENS[s.screen] ?? s.screen, n: s.n }))} /></Card>}
      </div>
      <p className="text-xs text-soft">Days follow UTC. CANVIO counts without cookies and keeps no names or internet addresses. Somebody who comes back on another day counts as a new visitor.</p>
    </div>
  )
}

function Questions({ id }: { id: string }) {
  const { data: s, error, reload } = useOnline<Summary>(`/projects/${id}/play/summary`)
  useFresh(id, reload)
  if (!s) return error ? <Notice tone="error">{error.message}</Notice> : <Spinner label="Adding up the answers" />
  if (!s.read) return <NoAnswers />
  const facts = (q: QuestionSum) => [q.right !== null && `${share(q.right, q.n)} right`, q.share !== null && q.right !== null && Math.round(q.share * 100) !== Math.round((q.right / q.n) * 100) && `${Math.round(q.share * 100)}% of the points`].filter(Boolean).join(', ')
  return (
    <div className="space-y-4">
      {s.read < s.all && <Notice>This adds up the newest {s.read.toLocaleString()} of {s.all.toLocaleString()} answers.</Notice>}
      <ol className="space-y-4">{s.questions.map((q) => (
        <li key={q.id}><Card><h2 className="font-semibold">{q.title}</h2><p className="mt-0.5 text-[13px] text-soft">{q.n} {q.n === 1 ? 'answer' : 'answers'}{facts(q) && `, ${facts(q)}`}{q.gone && '. This question is no longer on the page.'}</p>
          {q.options && <div className="mt-3"><Rows of={q.n} rows={q.options.map((o) => ({ id: o.id, name: o.text || 'Picture', n: o.n, more: o.right && 'Right answer' }))} /></div>}
          {q.mean !== undefined && <p className="mt-2 text-[13px]">Average {points(q.mean)}, middle {points(q.middle!)}, from {points(q.low!)} to {points(q.high!)}</p>}
          {!q.options && q.mean === undefined && q.n > 0 && q.right === null && <p className="mt-2 text-[13px] text-soft">Read what people wrote under Single answers.</p>}
        </Card></li>))}</ol>
    </div>
  )
}

const NoAnswers = () => <EmptyState icon={ChartColumn} title="No answers yet" body="When someone finishes the questions on your page, their answers appear here." />
/** New answers show up by themselves. */
function useFresh(id: string, reload: () => void) { useEffect(() => onNews((n) => { if ((n as { type: string; projectId?: string }).type === 'answers' && (n as { projectId?: string }).projectId === id) reload() }), [id, reload]) }

function One({ r, questions, id, manage, onGone }: { r: AnswerRow; questions: Asked[]; id: string; manage: boolean; onGone: () => void }) {
  const [open, setOpen] = useState(false), [busy, act] = useAct()
  const file = (f: { id: string; name: string }) => void act(async () => downloadBlob(await apiFile(`/projects/${id}/play/uploads/${f.id}`), f.name))
  const drop = () => void askConfirm({ title: 'Delete this answer?', body: 'It is gone for good, with the files that came with it.', confirmLabel: 'Delete', danger: true }).then((yes) => { if (yes) void act(() => api('DELETE', `/projects/${id}/play/answers`, { ids: [r.id] }), 'Answer deleted').then((ok) => { if (ok) onGone() }) })
  return (
    <li data-answer={r.code}>
      <div className="flex items-center gap-2 pr-2 hover:bg-ground"><button type="button" aria-expanded={open} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left text-[13px]" onClick={() => setOpen(!open)}><span className="font-medium">{fullTime(r.at)}</span><span className="font-mono text-xs text-soft">{r.code}</span>{r.of ? <span>{points(r.points)} of {points(r.of)} points</span> : null}{r.passed !== null && <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', r.passed ? 'bg-good-tint text-good' : 'bg-bad-tint text-danger')}>{r.passed ? 'Passed' : 'Not passed'}</span>}{r.timed && <span className="text-soft">Time ran out</span>}</button>
        {manage && <IconButton icon={Trash2} size={15} tip="none" label={`Delete answer ${r.code}`} disabled={busy} onClick={drop} />}</div>
      {open && <dl className="space-y-3 border-t border-line bg-ground px-4 py-4 text-[13px]">{r.answers === null ? <p>This answer cannot be read. The server key it was locked with has changed.</p> : questions.filter((q) => !q.gone || r.answers![q.id] !== undefined).map(({ id: k, b }) => {
        const v = r.answers![k], words = inWords(b, v), mark = canGrade(b) && v !== undefined ? grade(b, v) : null
        return <div key={k}><dt className="text-soft">{b.title}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{b.type === 'file' && Array.isArray(v) && v.length ? <span className="flex flex-wrap gap-2">{(v as { id: string; name: string; size?: number }[]).map((f) => <Button key={f.id} size="sm" icon={FileDown} disabled={busy} onClick={() => file(f)}>{f.name}{f.size ? ` (${formatBytes(f.size)})` : ''}</Button>)}</span> : words || <span className="text-soft">Not answered</span>}</dd>
          {mark && <dd className={cx('text-xs', mark.right ? 'text-good' : 'text-danger')}>{mark.right ? 'Right' : mark.points ? 'Partly right' : 'Not right'}{!mark.right && `. Right answer: ${rightWords(b)}`}</dd>}</div>
      })}</dl>}
    </li>
  )
}

const PAGE = 50
function Single({ id, title, manage }: { id: string; title: string; manage: boolean }) {
  const [data, setData] = useState<AnswerPage>(), [error, setError] = useState(''), [q, setQ] = useState(''), [code, setCode] = useState(''), [busy, act] = useAct(), base = `/projects/${id}/play/answers`
  const load = useCallback(() => { api<AnswerPage>('GET', code ? `${base}?code=${encodeURIComponent(code)}` : `${base}?n=${PAGE}`).then((d) => { setData(d); setError('') }, (e) => setError(errorMessage(e))) }, [base, code])
  useEffect(load, [load]); useFresh(id, load)
  if (!data) return error ? <Notice tone="error">{error}</Notice> : <Spinner label="Loading answers" />
  const { questions, rows, all } = data, last = rows.at(-1)
  const older = () => void act(async () => { const more = await api<AnswerPage>('GET', `${base}?n=${PAGE}&before=${last!.at}`); setData({ ...more, rows: [...rows, ...more.rows.filter((r) => !rows.some((x) => x.id === r.id))] }) })
  const save = () => void act(async () => {
    const list: AnswerRow[] = []
    for (let before: number | null = null; ;) { const p: AnswerPage = await api<AnswerPage>('GET', `${base}?n=1000${before ? `&before=${before}` : ''}`); list.push(...p.rows); if (p.rows.length < 1000) break; before = p.rows.at(-1)!.at }
    const head = ['Sent', 'Reference', 'Points', 'Out of', 'Passed', 'Seconds', ...questions.map((x) => x.b.title)]
    downloadBlob(new Blob([csv([head, ...list.map((r) => [new Date(r.at).toISOString(), r.code, r.of ? r.points : null, r.of || null, r.passed === null ? null : r.passed ? 'yes' : 'no', r.seconds, ...questions.map((x) => { const words = inWords(x.b, r.answers?.[x.id]); return x.b.type === 'number' && words && Number.isFinite(Number(words)) ? Number(words) : words })])])], { type: 'text/csv;charset=utf-8' }), `${title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80)} answers.csv`)
  })
  const empty = () => void askConfirm({ title: `Delete all ${all.toLocaleString()} answers?`, body: 'They are gone for good, with every file people sent. Download them first if you still need them.', confirmLabel: 'Delete all', danger: true }).then((yes) => { if (yes) void act(async () => { const r = await api<{ deleted: number }>('DELETE', base, { all: true }); toast(`${r.deleted.toLocaleString()} answers deleted`, 'success'); load() }) })
  const keep = data.play.keepDays
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="relative w-full sm:w-64" onSubmit={(e) => { e.preventDefault(); setCode(q.trim()) }}><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input aria-label="Find a reference" className="field pl-9 pr-9" placeholder="Find a reference, like AB12-CD34" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setCode('') }} />{q && <button type="button" aria-label="Clear the search" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded" onClick={() => { setQ(''); setCode('') }}><X size={14} /></button>}</form>
        <span className="mr-auto text-[13px] text-soft">{all.toLocaleString()} {all === 1 ? 'answer' : 'answers'}. {keep ? `Each is deleted after ${keep === 365 ? 'a year' : `${keep} days`}.` : 'They stay until you delete them.'}</span>
        {all > 0 && <Button icon={Download} disabled={busy} onClick={save}>Download as a table</Button>}{all > 0 && manage && <Button variant="danger" icon={Trash2} disabled={busy} onClick={empty}>Delete all</Button>}
      </div>
      {rows.length ? <ul aria-label="Answers" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">{rows.map((r) => <One key={r.id} {...{ r, questions, id, manage }} onGone={load} />)}</ul> : code ? <EmptyState icon={Search} title="No answer has this reference" body="Check the letters, or the answer may have been deleted already." /> : <NoAnswers />}
      {!code && rows.length < all && rows.length > 0 && <Button className="mt-3" disabled={busy} onClick={older}>Show more</Button>}
      <p className="mt-4 text-xs text-soft">People get a reference when they send. When someone asks you to delete their answers, find them with it.</p>
    </div>
  )
}

type Tab = 'overview' | 'questions' | 'answers'
export default function ResultsPage() {
  const { id = '' } = useParams(), [at, go] = useSearchParams(), d = useLibrary((s) => s.designs.find((x) => x.id === id)), tab = (['questions', 'answers'].includes(at.get('tab') ?? '') ? at.get('tab') : 'overview') as Tab, title = d?.title ?? 'Interactive project'
  useTitle(`Results of ${title}`)
  const { data, error } = useOnline<{ play: PlayCard | null }>(d?.online ? `/projects/${id}/play` : null), edit = atLeast(d?.online?.level, 'edit')
  const film = d?.kind === 'video', back = <Link to={!film ? '/interactive' : d.categoryId === 'recording' ? '/recordings' : `/video/${id}`} className="inline-flex items-center gap-1.5 rounded text-[13px] text-soft hover:text-ink"><ArrowLeft size={14} />{!film ? 'Interactive' : d.categoryId === 'recording' ? 'Recordings' : 'The video'}</Link>
  const open = d && <Link to={`/${d.kind}/${d.id}`} className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-[13px] font-medium hover:bg-ground">Open the project</Link>
  return (
    <div>
      {back}
      <header className="mb-5 mt-2 flex flex-wrap items-center gap-3"><div className="mr-auto min-w-0"><h1 className="truncate text-xl font-semibold">{title}</h1>{data?.play && <p className="mt-0.5 text-[13px] text-soft">{data.play.live ? <a href={addressOf(data.play.slug)} target="_blank" rel="noreferrer" className="rounded underline-offset-2 hover:underline">{addressOf(data.play.slug)}</a> : 'The page is offline'}</p>}</div>{open}</header>
      {!d ? <EmptyState icon={MousePointerClick} title="This project is not here" body="It may have been deleted, or it belongs to another workspace." />
        : !d.online || (data && !data.play) ? <EmptyState icon={MousePointerClick} title="Not published yet" body="Open the project and choose Publish. Its numbers then appear here." />
        : !edit ? <Notice>Only people who can edit this project can read its results.</Notice>
        : error && !data ? <Notice tone="error">{error.message}</Notice> : !data ? <Spinner label="Loading" /> : <>
          {!film && <div className="mb-5"><Segmented<Tab> label="Results" value={tab} onChange={(v) => go(v === 'overview' ? {} : { tab: v }, { replace: true })} options={[{ value: 'overview', label: 'Overview' }, { value: 'questions', label: 'Questions' }, { value: 'answers', label: 'Single answers' }]} /></div>}
          {film || tab === 'overview' ? <Overview id={id} /> : tab === 'questions' ? <Questions id={id} /> : <Single id={id} title={title} manage={atLeast(d.online.level, 'manage')} />}
        </>}
    </div>
  )
}
