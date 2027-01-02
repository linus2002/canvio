import { ArrowLeft, CalendarClock, CalendarX, Copy, Ellipsis, ExternalLink, FileHeart, RefreshCw, Send, Trash2, UserCheck } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { PLATFORMS, formatOf, problems, weigh, wordsFor } from '../../../shared/social.mjs'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, IconButton, Menu, MenuDivider, MenuItem, Segmented, Spinner, Toggle } from '@/components/ui'
import { Notice, fullTime, useAct } from '@/features/online/parts'
import { useTitle } from '@/hooks'
import { askConfirm, askText, toast } from '@/stores/ui'
import { cx } from '@/utils'
import { ReviewCard, Talk } from './Approval'
import { useDraft, type Draft, type SaveStatus, type TargetDraft } from './draft'
import { MediaField } from './MediaField'
import { Card, Label, Pick, PlatformMark, ReviewBadge, StatusBadge, nameOf } from './parts'
import { Preview, ProblemList, Rules } from './Previews'
import { send, usePostActions, useSocial } from './store'
import { AccountPicker, TargetEditor, newTarget, sameTarget } from './Targets'
import { ago, showMoment, showRepeat, soonest, zoneName } from './time'
import { WhenFields, type Timing } from './When'
import { WriteTools } from './WriteTools'
import type { FullPost } from './types'

const SAVE: Record<SaveStatus, string> = { new: 'Not saved yet', saved: 'Saved', dirty: 'Saving', saving: 'Saving', offline: 'No connection. Kept in this browser', error: 'Not saved', conflict: 'Changed by someone else' }

/** The address changes from "new" to the id once a post is stored. The same screen stays, so nobody loses the cursor. */
export default function PostPage() {
  const { postId = 'new' } = useParams(), [open, setOpen] = useState({ id: postId, turn: 0 }), made = useRef<string>(undefined), go = useNavigate()
  if (open.id !== postId) setOpen({ id: postId, turn: made.current === postId ? open.turn : open.turn + 1 }) // eslint-disable-line react-hooks/refs
  return <Composer key={open.turn} id={postId} onMade={(id) => { made.current = id; void go(`/social/post/${id}`, { replace: true }) }} />
}

function Composer({ id, onMade }: { id: string; onMade: (id: string) => void }) {
  const social = useSocial(), { teamId, accounts, campaigns, saved, members, may, zone } = social, [q] = useSearchParams(), go = useNavigate(), actions = usePostActions(), [busy, act] = useAct()
  const start = (): Partial<Draft> => {
    const t = saved.find((s) => s.id === q.get('template'))?.data, c = campaigns.find((x) => x.id === q.get('campaign')), at = Number(q.get('at')), base = { ...(t ? { text: t.text ?? '', link: t.link ?? '', labels: t.labels ?? [], category: t.category ?? '' } : {}) }
    const wanted = t?.targets?.length ? accounts.flatMap((a) => t.targets!.filter((x) => x.platform === a.platform).map((x): TargetDraft => ({ accountId: a.id, platform: a.platform, format: x.format, text: x.text, options: x.options }))) : (c ? accounts.filter((a) => c.accounts.includes(a.id)) : accounts.length === 1 ? accounts : []).map((a) => newTarget(a, { media: [], title: '' } as unknown as Draft))
    return { zone, ...base, ...(at ? { publishAt: at } : {}), ...(c ? { campaignId: c.id } : {}), ...(q.get('text') ? { text: q.get('text')! } : {}), ...(wanted.length ? { targets: wanted } : {}) }
  }
  const { post, draft, status, error, change, save, settle, run, forget } = useDraft(id, teamId, start, onMade)
  const [picked, setPicked] = useState<{ accountId: string; format: string } | null>(null), [timing, setTiming] = useState<Timing | null>(null), [later, setLater] = useState<boolean>(), [side, setSide] = useState<'preview' | 'rules'>('preview'), [whenApproved, setWhenApproved] = useState(true), text = useRef<HTMLTextAreaElement>(null)
  useTitle(post ? nameOf(post) : 'Create a post')
  const checks = useMemo(() => draft?.targets.map((t) => { const a = accounts.find((x) => x.id === t.accountId); return { target: t, list: [...(a && a.status !== 'ok' ? [{ level: 'stop' as const, text: `Connect ${a.name} again first.` }] : []), ...problems(t.platform, draft, t, { publicMedia: social.publicMedia, longest: a?.longest ?? undefined })] } }) ?? [], [draft, accounts, social.publicMedia])

  if (error && !post && status !== 'offline' && status !== 'error') return <EmptyState title="This post cannot be opened" body={error.status === 404 ? 'It was deleted, or it belongs to another workspace.' : error.message} action={<Button onClick={() => void go('/social')}>Back to social media</Button>} />
  if (!draft || (id !== 'new' && !post)) return <Spinner label="Opening the post" />
  const state = post?.status ?? 'draft', out = state === 'published' || state === 'publishing', edit = may('create') && !out, target = draft.targets.find((t) => picked && sameTarget(t, picked)) ?? draft.targets[0], stops = checks.reduce((n, c) => n + c.list.filter((x) => x.level === 'stop').length, 0)
  const reviewed = !!teamId && post?.review !== 'approved' && (social.settings.stages.length > 0 || !may('publish')), planned = later ?? !!draft.publishAt, waiting = post?.review === 'pending'
  const campaign = campaigns.find((c) => c.id === draft.campaignId), categories = saved.filter((s) => s.type === 'category'), labels = saved.filter((s) => s.type === 'label'), moved = timing && post && (timing.publishAt !== post.publishAt || timing.zone !== post.zone || JSON.stringify(timing.repeat) !== JSON.stringify(post.repeat))
  const strict = draft.targets.filter((t) => t.text === null && !formatOf(t.platform, t.format).noText).map((t) => ({ t, most: formatOf(t.platform, t.format).text ?? PLATFORMS[t.platform].text, n: weigh(t.platform, wordsFor(t.platform, draft, t)) })).sort((a, b) => b.n / b.most - a.n / a.most)[0]

  const blocked = () => { if (!draft.targets.length) { toast('Choose at least one account first', 'error'); return true } if (stops) { const c = checks.find((x) => x.list.some((y) => y.level === 'stop'))!; setPicked(c.target); setSide('preview'); toast(`${PLATFORMS[c.target.platform].name}: ${c.list.find((y) => y.level === 'stop')!.text}`, 'error'); return true } return false }
  const publish = async () => { if (blocked()) return; const left = draft.targets.length; if (await askConfirm({ title: state === 'failed' ? 'Send this post again?' : 'Publish this post now?', body: state === 'failed' ? 'Only the accounts that do not have it yet get it.' : `It goes to ${left === 1 ? '1 account' : `${left} accounts`} right away. CANVIO cannot take it back afterwards.`, confirmLabel: state === 'failed' ? 'Send again' : 'Publish now' })) await run((p) => actions.act(p.id, 'publish')) }
  const plan = async () => { if (blocked()) return; if (!draft.publishAt) { toast('Choose a date and time first', 'error'); return } const p = await run((x) => actions.act(x.id, 'schedule', { publishAt: draft.publishAt, zone: draft.zone, repeat: draft.repeat })); if (p) toast(`Planned for ${showMoment(p.publishAt!, p.zone)}`, 'success') }
  const move = async () => { const p = await run((x) => actions.act(x.id, 'schedule', { ...timing })); if (p) { setTiming(null); toast(`Moved to ${showMoment(p.publishAt!, p.zone)}`, 'success') } }
  const ask = async () => { if (blocked()) return; const p = await run((x) => actions.act(x.id, 'review', { action: 'ask', whenApproved: planned && whenApproved })); if (p) toast('Sent for review', 'success') }
  const remove = async () => { if (!(await askConfirm({ title: 'Delete this post?', body: out ? 'Only the record in CANVIO is deleted, with its numbers. The post stays on the platforms.' : 'It is deleted for good.', confirmLabel: 'Delete', danger: true }))) return; await forget(); if (!post || await act(() => actions.remove(post.id), 'Post deleted')) void go('/social/posts') }
  const copy = () => void act(async () => { if (!(await save())) return; const p = await actions.act(post!.id, 'copy'); void go(`/social/post/${p.id}`) }, 'Copy created')
  const asTemplate = async () => { const name = await askText({ title: 'Save as post template', label: 'Name', value: nameOf(draft), confirmLabel: 'Save' }); if (name) void act(async () => { await send('POST', '/social/saved', { team: teamId, type: 'template', name, data: { text: draft.text, link: draft.link, labels: draft.labels, category: draft.category, targets: draft.targets.map(({ platform, format, text: own, options }) => ({ platform, format, text: own, options })) } }); social.reload() }, 'Saved. Start new posts from it under Saved items') }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <IconButton icon={ArrowLeft} label="Back" onClick={() => (history.length > 1 ? void go(-1) : void go('/social'))} />
        <h1 className="mr-1 text-xl font-semibold">{id === 'new' && !post ? 'Create a post' : out ? 'Post' : 'Edit post'}</h1>
        <StatusBadge status={state} />{post && <ReviewBadge review={post.review} />}
        <span role="status" data-save={status} data-id={post?.id} className={cx('text-[13px]', ['error', 'conflict'].includes(status) ? 'text-danger' : 'text-soft')}>{may('create') ? SAVE[status] : ''}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {edit && state !== 'scheduled' && (reviewed ? <Button variant="primary" icon={UserCheck} disabled={busy || waiting} onClick={() => void ask()}>{waiting ? 'Waiting for review' : 'Send for review'}</Button> : may('publish') && <>{planned ? <Button variant="primary" icon={CalendarClock} disabled={busy} onClick={() => void plan()}>Schedule</Button> : <Button variant="primary" icon={Send} disabled={busy} onClick={() => void publish()}>{state === 'failed' ? 'Try again' : 'Publish now'}</Button>}</>)}
          {state === 'scheduled' && post?.can.publish && <><Button icon={CalendarX} disabled={busy} onClick={() => void run((p) => actions.act(p.id, 'cancel')).then((p) => p && toast('Called off. It is a draft again', 'success'))}>Call off</Button><Button icon={Send} disabled={busy} onClick={() => void publish()}>Publish now</Button></>}
          {post && may('create') && <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label="More" aria-expanded={open} onClick={toggle} />}><MenuItem icon={Copy} onSelect={copy}>Duplicate</MenuItem><MenuItem icon={FileHeart} onSelect={() => void asTemplate()}>Save as post template</MenuItem><MenuDivider /><MenuItem icon={Trash2} danger disabled={state === 'publishing'} onSelect={() => void remove()}>Delete</MenuItem></Menu>}
        </div>
      </div>

      {status === 'conflict' && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-warn-tint p-3.5 text-[13px]"><span className="flex-1">Someone else changed this post while you were writing.</span><Button size="sm" onClick={() => void settle(false)}>Take their version</Button><Button size="sm" variant="primary" onClick={() => void settle(true)}>Keep mine</Button></div>}
      {status === 'error' && error && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-bad-tint p-3.5 text-[13px] text-danger"><span className="flex-1">This could not be saved: {error.message}</span><Button size="sm" onClick={() => void save()}>Try again</Button></div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          {post && (out || state === 'failed') && <Results post={post} />}
          <Card title="Accounts"><AccountPicker draft={draft} change={change} disabled={!edit} /></Card>
          <Card title="Content">
            <div className="space-y-4">
              <div>
                <textarea ref={text} aria-label="Text of the post" className="field min-h-40 text-[15px]" placeholder="What do you want to say?" disabled={!edit} value={draft.text} onChange={(e) => change({ text: e.target.value })} />
                <div className="mt-1 flex items-center justify-between gap-3">{edit ? <WriteTools box={text} value={draft.text} onChange={(v) => change({ text: v })} tags={campaign?.tags} /> : <span />}{strict && <span className={cx('text-xs tabular-nums', strict.n > strict.most ? 'text-danger' : 'text-soft')}>{strict.n.toLocaleString()} of {strict.most.toLocaleString()} for {PLATFORMS[strict.t.platform].name}</span>}</div>
              </div>
              <MediaField draft={draft} change={change} disabled={!edit} openDesign={id === 'new' ? q.get('design') ?? undefined : undefined} wantsFilm={draft.targets.some((t) => formatOf(t.platform, t.format).needs === 'video')} />
              <Label text="Link (optional)"><input type="url" className="field h-9 font-normal" placeholder="https://" disabled={!edit} value={draft.link} onChange={(e) => change({ link: e.target.value })} /></Label>
            </div>
          </Card>
          {target && (
            <Card title="For each account" note="What only one platform asks for, and its own words if you like.">
              {draft.targets.length > 1 && <Strip role="tablist" aria-label="Accounts of this post" className="-mt-1 mb-4 flex gap-1.5 pb-1">{checks.map(({ target: t, list }) => { const on = sameTarget(t, target), f = formatOf(t.platform, t.format), bad = list.some((x) => x.level === 'stop'); return <button key={`${t.accountId}${t.format}`} type="button" role="tab" aria-selected={on} onClick={() => setPicked(t)} className={cx('flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]', on ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}><PlatformMark platform={t.platform} size={20} named={PLATFORMS[t.platform].formats.length > 1} />{PLATFORMS[t.platform].formats.length > 1 ? f.name : PLATFORMS[t.platform].name}{bad && <span className="size-2 rounded-full bg-danger" title="Something has to be fixed"><span className="sr-only">Something has to be fixed</span></span>}</button> })}</Strip>}
              <TargetEditor key={`${target.accountId}${target.format}`} draft={draft} target={target} change={change} onSelect={setPicked} disabled={!edit} />
            </Card>
          )}
          {state === 'scheduled' && post ? (
            <Card title="Planned" note={`${showMoment(post.publishAt!, post.zone)}, ${zoneName(post.zone)}${post.repeat ? `. ${showRepeat(post.repeat, post.zone)}` : ''}`}>
              {post.can.publish ? <><WhenFields value={timing ?? { publishAt: post.publishAt, zone: post.zone, repeat: post.repeat }} onChange={setTiming} />{moved && <div className="mt-4 flex gap-2"><Button variant="primary" disabled={busy || !timing.publishAt} onClick={() => void move()}>Reschedule</Button><Button onClick={() => setTiming(null)}>Keep the old time</Button></div>}</> : <p className="text-[13px] text-soft">Someone who may publish can change the time.</p>}
            </Card>
          ) : edit && (
            <Card title="When">
              <div className={cx('max-w-sm', planned && 'mb-4')}><Segmented label="When to publish" value={planned ? 'later' : 'now'} onChange={(v) => { setLater(v === 'later'); change(v === 'later' ? { publishAt: draft.publishAt ?? soonest() } : { publishAt: null, repeat: null }) }} options={[{ value: 'now', label: reviewed ? 'No date yet' : 'Publish now' }, { value: 'later', label: 'Choose a time' }]} /></div>
              {planned && <WhenFields value={draft} onChange={(t) => change({ publishAt: t.publishAt, zone: t.zone, repeat: t.repeat })} />}
              {planned && reviewed && <div className="mt-4"><Toggle label="Plan it as soon as it is approved" checked={whenApproved} onChange={setWhenApproved} /></div>}
              {planned && <p className="mt-3 text-xs text-soft">The CANVIO server sends it. Your browser can be closed, but the server has to be running at that time.</p>}
            </Card>
          )}
          <Card title="Organise">
            <div className="grid gap-4 sm:grid-cols-2">
              <Label text="Name (only seen here)"><input className="field h-9 font-normal" maxLength={200} disabled={!edit} value={draft.title} onChange={(e) => change({ title: e.target.value })} /></Label>
              <Label text="Campaign"><Pick label="Campaign" className="w-full font-normal" disabled={!may('create')} value={draft.campaignId ?? ''} onChange={(v) => change({ campaignId: v || null })} options={[['', 'None'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} /></Label>
              <Label text="Category"><Pick label="Category" className="w-full font-normal" disabled={!may('create')} value={draft.category} onChange={(v) => change({ category: v })} options={[['', 'None'], ...[...new Set([...categories.map((c) => c.name), ...(draft.category ? [draft.category] : [])])].map((c): [string, string] => [c, c])]} /></Label>
              <LabelsField value={draft.labels} known={labels.map((l) => l.name)} disabled={!may('create')} onChange={(l) => change({ labels: l })} />
              {teamId && <Label text="Made by"><Pick label="Made by" className="w-full font-normal" disabled={!edit} value={draft.assigneeId ?? ''} onChange={(v) => change({ assigneeId: v || null })} options={[['', 'Nobody in particular'], ...members.filter((m) => !['viewer', 'commenter'].includes(m.role)).map((m): [string, string] => [m.id, m.name])]} /></Label>}
              {teamId && !social.settings.stages.length && <fieldset className="text-[13px]" disabled={!edit}><legend className="mb-1.5 font-medium">Reviewers</legend><div className="thin-scroll max-h-32 space-y-1.5 overflow-y-auto rounded-lg border border-field p-2.5">{members.filter((m) => m.role !== 'viewer').map((m) => <label key={m.id} className="flex items-center gap-2"><input type="checkbox" className="accent-brand" checked={draft.reviewers.includes(m.id)} onChange={(e) => change((d) => ({ reviewers: e.target.checked ? [...d.reviewers, m.id] : d.reviewers.filter((x) => x !== m.id) }))} />{m.name}</label>)}</div></fieldset>}
            </div>
          </Card>
        </div>

        <aside className="space-y-5 xl:sticky xl:top-5" aria-label="Preview and review">
          {post && <ReviewCard post={post} run={run} />}
          {target ? (
            <Card>
              <div className="mb-4 flex items-center gap-2"><PlatformMark platform={target.platform} size={22} /><h2 className="flex-1 font-semibold">{PLATFORMS[target.platform].name}{PLATFORMS[target.platform].formats.length > 1 && <span className="font-normal text-soft">, {formatOf(target.platform, target.format).name.toLowerCase()}</span>}</h2><Segmented label="Show" value={side} onChange={setSide} options={[{ value: 'preview', label: 'Preview' }, { value: 'rules', label: 'Limits' }]} /></div>
              {side === 'preview' ? <Preview draft={draft} target={target} account={accounts.find((a) => a.id === target.accountId)} /> : <Rules draft={draft} target={target} />}
              {!out && <div className="mt-4"><ProblemList list={checks.find((c) => sameTarget(c.target, target))?.list ?? []} /></div>}
              {side === 'preview' && <p className="mt-3 text-xs text-soft">A guide to shape and length. The platform's own screen looks a little different.</p>}
            </Card>
          ) : <Card title="Preview"><p className="text-[13px] text-soft">Choose an account to see how the post will look there, and what the platform allows.</p></Card>}
          {post && <Talk post={post} run={run} may={may('comment')} />}
          {post && post.log.length > 0 && <Card title="History"><ol className="thin-scroll max-h-72 space-y-3 overflow-y-auto text-[13px]">{post.log.map((l) => { const t = post.targets.find((x) => x.id === l.targetId); return <li key={l.id}><p className={cx('break-words', l.level === 'error' && 'text-danger')}>{t && <span className="font-medium">{PLATFORMS[t.platform].name}: </span>}{l.text}</p><time className="text-xs text-soft" title={fullTime(l.at)}>{l.actor ? `${l.actor.name}, ` : ''}{ago(l.at)}</time></li> })}</ol></Card>}
        </aside>
      </div>
    </div>
  )
}

const TARGET: Record<string, string> = { waiting: 'Waiting for its turn', publishing: 'Sending', checking: 'Sent. Waiting until the platform confirms it', published: 'Published', failed: 'Not published' }
/** What became of the post on each account. */
function Results({ post }: { post: FullPost }) {
  return (
    <Card title={post.status === 'published' ? 'Published' : post.status === 'publishing' ? 'On its way' : 'What happened'} note={post.design ? <>Made from the design <Link className="font-medium text-brand-deep underline underline-offset-2" to={`/${post.design.kind}/${post.design.id}`}>{post.design.title}</Link></> : undefined}>
      <ul className="divide-y divide-line" data-testid="results">
        {post.targets.map((t) => (
          <li key={t.id} data-target={t.platform} data-status={t.status} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
            <PlatformMark platform={t.platform} size={28} />
            <div className="min-w-0 flex-1 text-[13px]"><p className="font-medium">{t.accountName}</p><p className={cx(t.status === 'failed' ? 'text-danger' : 'text-soft')}>{TARGET[t.status]}{t.publishedAt ? `, ${showMoment(t.publishedAt, post.zone)}` : ''}</p>{t.error && <p className="mt-1 break-words">{t.error}</p>}{t.note && <p className="mt-1 text-soft">{t.note}</p>}</div>
            {t.status === 'failed' && ['auth', 'account'].includes(t.code) && <Link to="/social/accounts" className="inline-flex h-8 items-center gap-2 rounded-lg border border-field px-3 text-[13px] font-medium hover:bg-ground"><RefreshCw size={14} />Connect again</Link>}
            {t.url && <a href={t.url} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-2 rounded-lg border border-field px-3 text-[13px] font-medium hover:bg-ground"><ExternalLink size={14} />View post</a>}
          </li>
        ))}
      </ul>
      {post.series.length > 1 && <Notice>This post is one of {post.series.length} in a repeating series.</Notice>}
    </Card>
  )
}

function LabelsField({ value, known, disabled, onChange }: { value: string[]; known: string[]; disabled: boolean; onChange: (l: string[]) => void }) {
  const [text, setText] = useState(''), add = (s: string) => { const l = s.trim().slice(0, 40); setText(''); if (l && !value.includes(l) && value.length < 20) onChange([...value, l]) }
  return (
    <div className="text-[13px]"><label htmlFor="post-labels" className="mb-1.5 block font-medium">Labels</label>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-field px-2 py-1.5 focus-within:outline-2 focus-within:outline-brand">
        {value.map((l) => <span key={l} className="inline-flex items-center gap-1 rounded-full bg-brand-tint py-0.5 pl-2.5 pr-1 text-xs text-brand-deep">{l}{!disabled && <button type="button" aria-label={`Remove label ${l}`} className="grid size-4 place-items-center rounded-full hover:bg-raise" onClick={() => onChange(value.filter((x) => x !== l))}>×</button>}</span>)}
        <input id="post-labels" list="known-labels" disabled={disabled} className="min-w-20 flex-1 bg-transparent outline-none" placeholder={value.length ? '' : 'Type and press Enter'} value={text} onChange={(e) => { const v = e.target.value; if (v.endsWith(',')) add(v.slice(0, -1)); else setText(v) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)) }} onBlur={() => add(text)} />
        <datalist id="known-labels">{known.filter((k) => !value.includes(k)).map((k) => <option key={k} value={k} />)}</datalist>
      </div>
    </div>
  )
}
