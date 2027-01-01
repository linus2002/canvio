import { ImagePlus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { PLATFORMS, formatOf, weigh, wordsFor, type TargetOptions } from '../../../shared/social.mjs'
import { Button, Spinner, Toggle } from '@/components/ui'
import { pickAssets } from '@/features/assets/workspace'
import { useOnline } from '@/features/online/parts'
import { isPicture } from '@/services/assets'
import { cx } from '@/utils'
import type { Draft, TargetDraft } from './draft'
import { fromAsset, mediaUrl } from './media'
import { Preparing, usePreparing } from './MediaField'
import { Label, Pick, PlatformMark } from './parts'
import { useSocial } from './store'
import type { Account, Choices } from './types'

type Change = (p: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void
export const sameTarget = (a: Pick<TargetDraft, 'accountId' | 'format'>, b: Pick<TargetDraft, 'accountId' | 'format'>): boolean => a.accountId === b.accountId && a.format === b.format

/** The format that suits what is already in the post. */
export function bestFormat(a: Account, d: Draft): string {
  const film = d.media.length === 1 && d.media[0].mime.startsWith('video/'), up = film && (d.media[0].height ?? 0) > (d.media[0].width ?? 0)
  if (a.platform === 'instagram') return film ? 'reel' : 'feed'
  if (a.platform === 'tiktok') return d.media.length && !d.media.some((m) => m.mime.startsWith('video/')) ? 'photo' : 'video'
  if (a.platform === 'youtube') return up && (d.media[0].duration ?? 999) <= 180 ? 'short' : 'video'
  return PLATFORMS[a.platform].formats[0].id
}
export const newTarget = (a: Account, d: Draft): TargetDraft => ({ accountId: a.id, platform: a.platform, format: bestFormat(a, d), text: null, options: a.platform === 'youtube' ? { title: d.title.slice(0, 100), privacy: 'public' } : {} })

export function AccountPicker({ draft, change, disabled }: { draft: Draft; change: Change; disabled: boolean }) {
  const { accounts, may } = useSocial()
  if (!accounts.length) return <p className="text-[13px] text-soft">{may('accounts') ? <>No account is connected yet. You can write the post now and <Link className="font-medium text-brand-deep underline underline-offset-2" to="/social/accounts">connect an account</Link> later.</> : 'No account is connected yet. Someone who manages this team can connect one.'}</p>
  return (
    <div role="group" aria-label="Accounts" className="flex flex-wrap gap-2">
      {accounts.map((a) => {
        const on = draft.targets.some((t) => t.accountId === a.id)
        return (
          <button key={a.id} type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={() => change((d) => ({ targets: on ? d.targets.filter((t) => t.accountId !== a.id) : [...d.targets, newTarget(a, d)] }))} className={cx('flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[13px] disabled:opacity-60', on ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-field hover:bg-ground')}>
            <PlatformMark platform={a.platform} size={26} className="rounded-full" named /><span className="max-w-44 truncate">{a.name}</span>{a.status !== 'ok' && <TriangleAlert size={14} className="text-danger" aria-label="has to be connected again" />}
          </button>
        )
      })}
    </div>
  )
}

const TIKTOK_AUDIENCE: Record<string, string> = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only you' }
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{children}</a>

function CoverField({ id, set, disabled }: { id?: string; set: (id: string | undefined) => void; disabled: boolean }) {
  const { teamId } = useSocial(), { work, run, cancel } = usePreparing()
  return (
    <div className="text-[13px]"><p className="mb-1.5 font-medium">Cover picture</p>
      {work ? <Preparing work={work} onCancel={cancel} /> : <div className="flex items-center gap-3">{id && <img src={mediaUrl(id, 'thumb')} alt="Cover" className="h-16 rounded-lg border border-line" />}{!disabled && <><Button size="sm" icon={ImagePlus} onClick={() => pickAssets({ title: 'Choose a cover', accepts: isPicture, onPick: ([a]) => { if (a) void run(async (o) => set((await fromAsset(a, { teamId }, o)).id)) } })}>{id ? 'Change' : 'Choose a picture'}</Button>{id && <Button size="sm" variant="ghost" onClick={() => set(undefined)}>Remove</Button>}</>}{!id && <span className="text-soft">Without one, a frame of the video is used.</span>}</div>}
    </div>
  )
}

function Options({ target: t, account, draft, set, disabled }: { target: TargetDraft; account: Account; draft: Draft; set: (o: Partial<TargetOptions>) => void; disabled: boolean }) {
  const { platform, options: o } = t, asks = (platform === 'tiktok' || platform === 'pinterest') && !disabled && account.status === 'ok'
  const { data, error, reload } = useOnline<Choices>(asks ? `/social/accounts/${account.id}/choices` : null)
  const film = draft.media.some((m) => m.mime.startsWith('video/')), p = PLATFORMS[platform], f = formatOf(platform, t.format), titleMax = f.title ?? p.title
  const waiting = asks && !data && (error ? <p role="alert" className="text-[13px] text-danger">{error.message} <button type="button" className="underline" onClick={reload}>Try again</button></p> : <Spinner label={`Asking ${p.name}`} />)
  return (
    <div className="space-y-4">
      {titleMax && <Label text={p.needsTitle ? 'Title' : 'Title (optional)'}><input className="field h-9 font-normal" maxLength={titleMax} disabled={disabled} value={o.title ?? ''} onChange={(e) => set({ title: e.target.value })} /></Label>}
      {platform === 'youtube' && (
        <>
          <Label text="Who can see it"><Pick label="Who can see it" className="w-full font-normal" disabled={disabled} value={o.privacy ?? 'public'} onChange={(privacy) => set({ privacy })} options={[['public', 'Everyone'], ['unlisted', 'Anyone with the link'], ['private', 'Only you']]} /></Label>
          <fieldset className="text-[13px]" disabled={disabled}><legend className="mb-1.5 font-medium">Is this video made for children?</legend><div className="flex gap-5">{([[true, 'Yes, it is'], [false, 'No, it is not']] as const).map(([v, l]) => <label key={l} className="flex items-center gap-2"><input type="radio" className="accent-brand" name={`kids-${account.id}`} checked={o.madeForKids === v} onChange={() => set({ madeForKids: v })} />{l}</label>)}</div><p className="mt-1 text-xs text-soft">YouTube asks this for every video, and turns off comments and personal ads for children's videos.</p></fieldset>
          <Label text="Tags (optional)" hint="Separate them with commas."><input className="field h-9 font-normal" maxLength={500} disabled={disabled} value={o.tags ?? ''} onChange={(e) => set({ tags: e.target.value })} /></Label>
          <CoverField id={o.coverId} disabled={disabled} set={(coverId) => set({ coverId })} />
        </>
      )}
      {platform === 'pinterest' && (
        <>
          {waiting || (data?.boards && !data.boards.length ? <p className="text-[13px] text-danger">This account has no boards. Make one on Pinterest, then <button type="button" className="underline" onClick={reload}>look again</button>.</p> : <Label text="Board"><Pick label="Board" className="w-full font-normal" disabled={disabled} value={o.boardId ?? ''} onChange={(boardId) => set({ boardId, boardName: data?.boards?.find((b) => b.id === boardId)?.name })} options={[['', 'Choose a board'], ...(data?.boards ?? (o.boardId ? [{ id: o.boardId, name: o.boardName ?? 'Board' }] : [])).map((b): [string, string] => [b.id, b.name])]} /></Label>)}
          {film && <CoverField id={o.coverId} disabled={disabled} set={(coverId) => set({ coverId })} />}
        </>
      )}
      {platform === 'tiktok' && (waiting || (
        <>
          {data?.nickname && <p className="text-[13px]">Posting to <strong className="font-semibold">{data.nickname}</strong> on TikTok.</p>}
          <Label text="Who can see this post"><Pick label="Who can see this post" className="w-full font-normal" disabled={disabled} value={o.privacy ?? ''} onChange={(privacy) => set({ privacy: privacy || undefined })} options={[['', 'Choose'], ...(data?.privacy ?? (o.privacy ? [o.privacy] : [])).filter((x) => !(o.branded && x === 'SELF_ONLY')).map((x): [string, string] => [x, TIKTOK_AUDIENCE[x] ?? x])]} /></Label>
          <fieldset disabled={disabled} className="space-y-2.5"><legend className="mb-1.5 text-[13px] font-medium">What others may do</legend>
            {([['allowComments', 'Comment', data?.commentsOff], ...(t.format === 'video' ? [['allowDuet', 'Make a Duet', data?.duetOff], ['allowStitch', 'Make a Stitch', data?.stitchOff]] : [])] as ['allowComments' | 'allowDuet' | 'allowStitch', string, boolean | undefined][]).map(([k, l, off]) => <label key={k} className={cx('flex items-center gap-2 text-[13px]', off && 'opacity-50')}><input type="checkbox" className="accent-brand" disabled={off} checked={!off && !!o[k]} onChange={(e) => set({ [k]: e.target.checked })} />{l}{off && ' (turned off in the TikTok account)'}</label>)}
          </fieldset>
          <Toggle label="This post promotes something" hint="A brand, product or service, yours or someone else's" checked={!!o.commercial} onChange={(commercial) => !disabled && set({ commercial, ...(commercial ? {} : { ownBrand: false, branded: false }) })} />
          {o.commercial && <div className="space-y-2.5 rounded-lg bg-ground p-3 text-[13px]"><label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-brand" disabled={disabled} checked={!!o.ownBrand} onChange={(e) => set({ ownBrand: e.target.checked })} /><span>Your brand<span className="block text-xs text-soft">You promote yourself or your own business. TikTok labels it "Promotional content".</span></span></label><label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-brand" disabled={disabled} checked={!!o.branded} onChange={(e) => set({ branded: e.target.checked, ...(e.target.checked && o.privacy === 'SELF_ONLY' ? { privacy: undefined } : {}) })} /><span>Branded content<span className="block text-xs text-soft">You promote another brand. TikTok labels it "Paid partnership", and it cannot be private.</span></span></label></div>}
          {t.format === 'video' && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" disabled={disabled} checked={!!o.madeByAi} onChange={(e) => set({ madeByAi: e.target.checked })} />Label it as made with AI</label>}
          <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1 accent-brand" disabled={disabled} checked={!!o.agreed} onChange={(e) => set({ agreed: e.target.checked })} /><span>By posting, you agree to TikTok's {o.branded && <><Out href="https://www.tiktok.com/legal/page/global/bc-policy/en">Branded Content Policy</Out> and </>}<Out href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en">Music Usage Confirmation</Out>.</span></label>
          <p className="text-xs text-soft">After sending, TikTok may take a few minutes before the post shows up on the profile.</p>
        </>
      ))}
      {(platform === 'linkedin' || platform === 'pinterest') && draft.media.length > 0 && !film && <Label text="Description of the picture (optional)" hint="Read aloud to people who cannot see it."><input className="field h-9 font-normal" maxLength={500} disabled={disabled} value={o.altText ?? ''} onChange={(e) => set({ altText: e.target.value })} /></Label>}
    </div>
  )
}

/** Everything about one account in this post: the format, its own words and what the platform asks. */
export function TargetEditor({ draft, target: t, change, onSelect, disabled }: { draft: Draft; target: TargetDraft; change: Change; onSelect: (t: TargetDraft) => void; disabled: boolean }) {
  const { accounts } = useSocial(), account = accounts.find((a) => a.id === t.accountId), p = PLATFORMS[t.platform], f = formatOf(t.platform, t.format)
  if (!account) return null
  const put = (patch: Partial<TargetDraft>) => change((d) => ({ targets: d.targets.map((x) => (sameTarget(x, t) ? { ...x, ...patch } : x)) }))
  const others = p.formats.filter((x) => !draft.targets.some((y) => y.accountId === t.accountId && y.format === x.id)), most = f.text ?? p.text, n = weigh(t.platform, wordsFor(t.platform, draft, t))
  const setFormat = (format: string) => { const next = { ...t, format }; put({ format }); onSelect(next) }
  return (
    <div className="space-y-4">
      {p.formats.length > 1 && <div className="flex flex-wrap items-end gap-2"><Label text="Format"><Pick label="Format" className="font-normal" disabled={disabled} value={t.format} onChange={setFormat} options={[f, ...others].map((x) => [x.id, x.name])} /></Label>
        {!disabled && others.length > 0 && <Button size="sm" variant="ghost" icon={Plus} className="mb-1" onClick={() => { const add = { ...t, format: others[0].id }; change((d) => ({ targets: [...d.targets, add] })); onSelect(add) }}>Also post as {others[0].name.toLowerCase()}</Button>}
        {!disabled && draft.targets.filter((x) => x.accountId === t.accountId).length > 1 && <Button size="sm" variant="ghost" icon={Trash2} className="mb-1" onClick={() => { change((d) => ({ targets: d.targets.filter((x) => !sameTarget(x, t)) })); onSelect(draft.targets.find((x) => !sameTarget(x, t))!) }}>Remove this format</Button>}
      </div>}
      {!f.noText && <><Toggle label={`Different text for ${p.name}`} checked={t.text !== null} onChange={(on) => !disabled && put({ text: on ? draft.text : null })} />
        {t.text !== null && <Label text={`Text for ${p.name}`}><textarea className="field min-h-28 font-normal" disabled={disabled} value={t.text} onChange={(e) => put({ text: e.target.value })} /><span className={cx('mt-1 block text-right text-xs font-normal tabular-nums', n > most ? 'text-danger' : 'text-soft')}>{n.toLocaleString()} of {most.toLocaleString()}</span></Label>}</>}
      <Options target={t} account={account} draft={draft} disabled={disabled} set={(o) => put({ options: Object.fromEntries(Object.entries({ ...draft.targets.find((x) => sameTarget(x, t))?.options, ...o }).filter(([, v]) => v !== undefined && v !== '')) as TargetOptions })} />
    </div>
  )
}
