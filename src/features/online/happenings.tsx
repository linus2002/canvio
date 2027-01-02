import { Activity as ActivityIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { api, type Happening, type Role } from '@/services/workspace/api'
import { onNews } from '@/stores/workspace'
import { errorMessage, timeAgo } from '@/utils'
import { Avatar, LEVEL_LABEL, ROLE_LABEL, fullTime } from './parts'
import { onRoom } from './room'

const lower = (s: string) => s[0].toLowerCase() + s.slice(1)
const role = (r: unknown) => lower(ROLE_LABEL[r as Role] ?? String(r)), level = (l: unknown) => lower(LEVEL_LABEL[l as 'view'] ?? String(l))

/** One thing that happened, as the rest of a sentence that starts with a name. */
export function sentence(h: Happening): string {
  const d = h.data, title = h.project?.title ?? d.title, it = title ? `"${title}"` : 'a project', team = h.team?.name ?? 'the team'
  switch (h.type) {
    case 'created': return `created ${it}`
    case 'published': return `published ${it}`
    case 'unpublished': return `took ${it} offline`
    case 'edited': return `edited ${it}`
    case 'renamed': return `renamed ${d.from ? `"${d.from}"` : 'a project'} to ${it}`
    case 'moved': return `moved ${it}${h.team ? ` to ${h.team.name}` : ''}`
    case 'trashed': return `moved ${it} to the trash`
    case 'restored': return `took ${it} out of the trash`
    case 'deleted': return `deleted ${it}`
    case 'template': return `made ${it} a team template`
    case 'shared': return `shared ${it} with ${d.person ?? 'someone'}`
    case 'access': return d.level === 'none' ? `removed ${d.person ?? 'someone'} from ${it}` : `changed what ${d.person ?? 'someone'} can do in ${it}: ${level(d.level)}`
    case 'team-access': return `changed who in ${team} can open ${it}`
    case 'link': return `made a link to ${it}: ${level(d.level)}`
    case 'opened-link': return `opened ${it} with a link`
    case 'invited': return h.projectId ? `invited someone to ${it}` : `invited ${d.person ?? 'someone'} to ${team} as ${role(d.role)}`
    case 'joined': return h.projectId ? `joined ${it}` : `joined ${team}`
    case 'left': return `left ${team}`
    case 'removed': return `removed ${d.person} from ${team}`
    case 'role': return `made ${d.person} ${role(d.role)} of ${team}`
    case 'transferred': return `made ${d.person} the owner of ${team}`
    case 'team-created': return `created ${h.team?.name ?? d.name}`
    case 'team-edited': return `changed the details of ${team}`
    case 'uploaded': return `added the file "${d.name}"`
    case 'file-deleted': return `deleted the file "${d.name}"`
    case 'kit': return `shared the brand kit "${d.name}"`
    case 'commented': return `commented on ${it}: ${d.text}`
    case 'replied': return `replied on ${it}: ${d.text}`
    case 'resolved': return `resolved a comment on ${it}`
    case 'reopened': return `reopened a comment on ${it}`
    case 'version': return `saved the version "${d.name}" of ${it}`
    case 'review-asked': return `sent ${it} for review`
    case 'review-approved': return `approved ${it}`
    case 'review-changes': return `asked for changes to ${it}`
    case 'went-back': return `took ${it} back to ${d.version ? `"${d.version}"` : `the version of ${fullTime(Number(d.at))}`}`
    case 'social-created': return `wrote the post ${it}`
    case 'social-scheduled': return `planned the post ${it}`
    case 'social-published': return `published the post ${it}`
    case 'social-failed': return `could not publish the post ${it} everywhere`
    case 'social-connected': return `connected ${d.account}`
    case 'social-disconnected': return `disconnected ${d.account}`
    case 'social-campaign': return `created the campaign "${d.name}"`
    default: return `changed ${it}`
  }
}

const when = (at: unknown, zone?: unknown) => new Date(Number(at)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', ...(zone ? { timeZone: String(zone) } : {}) }), said = (t: unknown) => (t ? `: ${t}` : '')
/** The same for a notification, which speaks to the person reading it. */
export function notice(h: Happening): string {
  const d = h.data, it = `"${h.project?.title ?? d.title ?? 'a project'}"`, team = h.team?.name ?? d.name ?? 'a team'
  switch (h.type) {
    case 'team-invite': return `invited you to ${team} as ${role(d.role)}`
    case 'project-shared': return `shared ${it} with you. You ${level(d.level)}`
    case 'access': return `changed your access to ${it}. You ${level(d.level)} now`
    case 'access-removed': return `removed your access to ${it}`
    case 'role': return `made you ${role(d.role)} of ${team}`
    case 'team-removed': return `removed you from ${team}`
    case 'team-deleted': return `deleted the team ${team}`
    case 'comment': return `commented on ${it}: ${d.text}`
    case 'reply': return `replied on ${it}: ${d.text}`
    case 'mention': return `mentioned you on ${it}: ${d.text}`
    case 'went-back': return `took ${it} back to an earlier version`
    case 'review': return `asks you to review ${it}${said(d.text)}`
    case 'review-approved': return `approved ${it}${said(d.text)}`
    case 'review-changes': return `asks for changes to ${it}${said(d.text)}`
    case 'answers': return Number(d.n) > 1 ? `answered ${it}, ${d.n} new answers` : `answered ${it}`
    case 'social-published': return `published your post ${it}`
    case 'social-failed': return Number(d.published) > 0 ? `published your post ${it} on ${d.published} of ${d.accounts} accounts. ${d.error}` : `could not publish your post ${it}. ${d.error}`
    case 'social-soon': return `will publish ${it} ${when(d.at, d.zone)}`
    case 'social-account': return `lost its access to ${d.account}. Connect it again to keep posting`
    case 'social-ending': return `will lose its access to ${d.account} on ${when(d.until)}. Connect it again before then`
    case 'social-review': return `asks you to approve the post ${it}${said(d.text)}`
    case 'social-approved': return `approved your post ${it}${d.planned ? `. It goes out ${when(d.planned)}` : ''}${said(d.text)}`
    case 'social-changes': return `asks for changes to the post ${it}${said(d.text)}`
    case 'social-rejected': return `rejected the post ${it}${said(d.text)}`
    case 'social-comment': return `commented on the post ${it}${said(d.text)}`
    case 'social-assigned': return `gave you the post ${it}`
    case 'social-campaign': return d.what === 'dates' ? `changed the dates of the campaign "${d.name}"` : `set the campaign "${d.name}" to ${{ planned: 'planned', active: 'active', paused: 'paused', done: 'finished' }[String(d.what)] ?? d.what}`
    case 'market-waiting': return `sent ${it} to the marketplace. It waits for a review`
    case 'market-report': return d.answered ? `answered the report about ${it}` : `got a report about ${it} in the marketplace`
    case 'market-approved': return `approved ${it}. It is in the marketplace now${said(d.text)}`
    case 'market-changes': return `asks for changes to ${it} before it can go in the marketplace${said(d.text)}`
    case 'market-rejected': return `did not approve ${it} for the marketplace${said(d.text)}`
    case 'market-held': return `took ${it} off the shelves while a report is looked at. You can answer it`
    case 'market-removed': return `removed ${it} from the marketplace${said(d.text)}`
    case 'market-back': return `put ${it} back in the marketplace`
    case 'market-sold': return `bought ${it}`
    case 'market-review': return `gave ${it} ${d.stars} of 5 stars${said(d.text)}`
    case 'market-answer': return `answered your review of ${it}${said(d.text)}`
    case 'market-new': return `published ${it} in the marketplace`
    case 'market-follow': return 'follows you in the marketplace'
    case 'market-decided': return d.upheld ? `looked at your report about ${it} and agreed with you` : `looked at your report about ${it} and left it as it is`
    case 'market-verified': return 'marked you as a verified creator'
    case 'market-staff': return 'made you a reviewer of the marketplace'
    default: return sentence(h)
  }
}

const socialPlace = (h: Happening) => (h.data.post ? `/social/post/${h.data.post}` : h.data.campaign ? `/social/campaigns/${h.data.campaign}` : '/social/accounts')
const marketPlace = (h: Happening): string => {
  switch (h.type) {
    case 'market-waiting': case 'market-staff': return '/market/manage'
    case 'market-report': return '/market/manage/reports'
    case 'market-changes': case 'market-rejected': return `/market/publish?item=${h.data.item}`
    case 'market-held': case 'market-removed': return '/market/studio'
    case 'market-sold': return '/market/studio/earnings'
    case 'market-follow': return '/market/studio/followers'
    case 'market-verified': return '/market/studio/profile'
    case 'market-decided': return '/market'
    default: return h.data.item ? `/market/item/${h.data.item}` : '/market'
  }
}
export const placeOf = (h: Happening): string | null => (h.type.startsWith('social-') ? socialPlace(h) : h.type.startsWith('market-') ? marketPlace(h) : h.type === 'answers' && h.project ? `/interactive/${h.project.id}/results` : h.project ? `/${h.project.kind}/${h.project.id}${h.data.commentId ? `?comment=${h.data.commentId}` : ''}` : h.team ? `/team/${h.team.id}/members` : null)

/** A feed that adds new lines while it is open. */
export function ActivityList({ path, projectId, teamId, link = true, short }: { path: string; projectId?: string; teamId?: string; link?: boolean; short?: boolean }) {
  const [list, setList] = useState<Happening[]>(), [error, setError] = useState(''), [more, setMore] = useState(false)
  useEffect(() => {
    let live = true, wait: ReturnType<typeof setTimeout> | undefined
    const load = () => void api<Happening[]>('GET', path).then((l) => { if (live) { setList(l); setMore(l.length >= 60); setError('') } }, (e) => live && setError(errorMessage(e)))
    load()
    const soon = () => { clearTimeout(wait); wait = setTimeout(load, 400) }
    const offs = [projectId ? onRoom(projectId, (m) => { if (m.type === 'activity') soon() }) : undefined, onNews((n) => { if ((n.type === 'activity' && n.teamId === teamId) || (!teamId && !projectId && n.type === 'project')) soon() })]
    return () => { live = false; clearTimeout(wait); offs.forEach((f) => f?.()) }
  }, [path, projectId, teamId])
  if (error && !list) return <p className="py-6 text-sm text-soft">{error}</p>
  if (!list) return <div className="py-6"><Spinner label="Loading activity" /></div>
  if (!list.length) return <EmptyState icon={ActivityIcon} title="Nothing has happened yet" body="Edits, comments and changes to who has access show up here." />
  const older = () => void api<Happening[]>('GET', `${path}?before=${list[list.length - 1].at}`).then((l) => { setList([...list, ...l]); setMore(l.length >= 60) }, (e) => setError(errorMessage(e)))
  return (
    <>
      <ul className="divide-y divide-line">
        {(short ? list.slice(0, 5) : list).map((h) => {
          const to = link && (h.project || h.type.startsWith('social-')) ? placeOf(h) : null, who = h.actor?.name ?? 'Someone'
          return (
            <li key={h.id} className="flex gap-3 py-3 text-[13px]">
              <Avatar person={h.actor ?? { name: who }} size={28} />
              <div className="min-w-0"><p className="line-clamp-3 break-words"><span className="font-medium">{who}</span> {to ? <Link to={to} className="rounded hover:underline">{sentence(h)}</Link> : sentence(h)}</p><time className="text-xs text-soft" dateTime={new Date(h.at).toISOString()} title={fullTime(h.at)}>{timeAgo(h.at)}</time></div>
            </li>
          )
        })}
      </ul>
      {more && !short && <Button size="sm" className="mt-3" onClick={older}>Show older</Button>}
    </>
  )
}
