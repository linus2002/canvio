import type { Metric } from '../../../shared/social.mjs'
import { METRICS, METRIC_NAMES, PLATFORMS, formatOf } from '../../../shared/social.mjs'
import { dayOf, showDate, showMoment, startOf, type Day } from './time'
import type { Account, Campaign, NumbersPage, Post, PostNumbers } from './types'

/* Adding up what platforms report. A number that was not given stays unknown and never counts as zero. */

export const big = (n: number): string => (Math.abs(n) >= 10_000 ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : n.toLocaleString())
export function sum(posts: Pick<PostNumbers, 'numbers'>[], m: Metric): { total: number; known: number } {
  let total = 0, known = 0
  for (const p of posts) { const v = p.numbers[m]; if (v !== null) { total += v; known++ } }
  return { total, known }
}

/** Posts per day, or per week when there are more than 45 days. */
export function perPeriod(posts: { publishedAt: number }[], from: Day, days: number, zone: string): { at: Day; days: number; n: number }[] {
  const size = days > 200 ? 30 : days > 45 ? 7 : 1, first = Date.UTC(from.year, from.month - 1, from.day), out: { at: Day; days: number; n: number }[] = []
  for (let i = 0; i < days; i += size) { const d = new Date(first + i * 86_400_000); out.push({ at: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }, days: Math.min(size, days - i), n: 0 }) }
  for (const p of posts) { const d = dayOf(p.publishedAt, zone), i = Math.floor((Date.UTC(d.year, d.month - 1, d.day) - first) / 86_400_000 / size); if (out[i]) out[i].n++ }
  return out
}

/** A cell for a spreadsheet. Programs run text that starts with these signs as a formula, so it gets a quote in front. */
export function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  const s = /^[\s]*[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\n\r;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
export const csv = (rows: (string | number | null | undefined)[][]): string => `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`

export type ReportKind = 'account' | 'campaign' | 'post' | 'engagement' | 'activity'
export const REPORTS: Record<ReportKind, { name: string; about: string }> = {
  account: { name: 'Account performance', about: 'One line per account, with followers at the start and end' },
  campaign: { name: 'Campaign performance', about: 'One line per campaign' },
  post: { name: 'Post performance', about: 'Every published post with all its numbers' },
  engagement: { name: 'Engagement summary', about: 'Likes, comments, shares and saves per platform' },
  activity: { name: 'Publishing activity', about: 'Everything planned, sent and failed' },
}
export interface Table { head: string[]; rows: (string | number | null)[][]; /** Where the numbers start; they are set to the right. */ numbers: number }
const NONE = 'Without a campaign'

/** The rows of a report, the same for the spreadsheet and the PDF. */
export function reportTable(kind: ReportKind, o: { page: NumbersPage; accounts: Account[]; campaigns: Campaign[]; posts: Post[]; zone: string }): Table {
  const { page, accounts, campaigns, posts, zone } = o, names = METRICS.map((m) => METRIC_NAMES[m]), all = (l: PostNumbers[], list: Metric[] = METRICS) => list.map((m) => { const s = sum(l, m); return s.known ? s.total : null })
  if (kind === 'account') {
    const gone = [...new Map(page.posts.filter((p) => !accounts.some((a) => a.id === p.accountId)).map((p) => [`${p.platform}${p.accountName}`, p])).values()]
    return { head: ['Account', 'Platform', 'Followers at start', 'Followers at end', 'Posts', ...names], numbers: 2, rows: [
      ...accounts.map((a) => { const days = page.followers.find((f) => f.accountId === a.id)?.days.filter((d) => d.followers !== null) ?? [], l = page.posts.filter((p) => p.accountId === a.id); return [a.name, PLATFORMS[a.platform].name, days[0]?.followers ?? null, days.at(-1)?.followers ?? null, l.length, ...all(l)] }),
      ...gone.map((g) => { const l = page.posts.filter((p) => p.platform === g.platform && p.accountName === g.accountName && !accounts.some((a) => a.id === p.accountId)); return [`${g.accountName} (disconnected)`, PLATFORMS[g.platform].name, null, null, l.length, ...all(l)] }),
    ] }
  }
  if (kind === 'campaign') {
    const line = (name: string, id: string | null) => { const l = page.posts.filter((p) => p.campaignId === id); return [name, new Set(l.map((p) => p.postId)).size, ...all(l)] }
    return { head: ['Campaign', 'Posts', ...names], numbers: 1, rows: [...campaigns.map((c) => line(c.name, c.id)), ...(page.posts.some((p) => !p.campaignId) ? [line(NONE, null)] : [])] }
  }
  if (kind === 'engagement') {
    const list: Metric[] = ['engagement', 'likes', 'comments', 'shares', 'saves', 'clicks'], platforms = [...new Set(page.posts.map((p) => p.platform))]
    return { head: ['Platform', 'Posts', ...list.map((m) => METRIC_NAMES[m]), 'Engagement per post'], numbers: 1, rows: platforms.map((p) => { const l = page.posts.filter((x) => x.platform === p), s = sum(l, 'engagement'); return [PLATFORMS[p].name, l.length, ...all(l, list), s.known ? Math.round((s.total / s.known) * 10) / 10 : null] }) }
  }
  if (kind === 'activity') return { head: ['Post', 'Platform', 'Account', 'Status', 'Planned for', 'Published', 'Campaign', 'Reason', 'Address'], numbers: 9, rows: posts.flatMap((p) => p.targets.map((t) => [p.title || p.text.slice(0, 80), PLATFORMS[t.platform].name, t.accountName, p.status === 'scheduled' ? 'Scheduled' : { waiting: 'Waiting', publishing: 'Sending', checking: 'Waiting for the platform', published: 'Published', failed: 'Failed' }[t.status], p.publishAt ? showMoment(p.publishAt, zone) : null, t.publishedAt ? showMoment(t.publishedAt, zone) : null, campaigns.find((c) => c.id === p.campaignId)?.name ?? null, t.error || null, t.url])) }
  return { head: ['Post', 'Platform', 'Kind', 'Account', 'Published', 'Campaign', 'Post ID', 'Address', ...names], numbers: 8, rows: page.posts.map((p) => [p.title, PLATFORMS[p.platform].name, formatOf(p.platform, p.format).name, p.accountName, showDate(p.publishedAt, zone), campaigns.find((c) => c.id === p.campaignId)?.name ?? null, p.remoteId, p.url, ...METRICS.map((m) => p.numbers[m])]) }
}
export const rangeOf = (from: Day, to: Day, zone: string): { from: number; to: number } => ({ from: startOf(from, zone), to: startOf({ ...to, day: to.day + 1 }, zone) })

/** The text of an A4 page on its side, between margins of 12 mm, in pixels. */
const ROOM = 1031
/** Every column gets room for its longest word, and what is left goes to the columns with the most text. */
export function columnWidths(rows: string[][], points: number): number[] {
  const letter = points * (96 / 72) * 0.62, long = (w: string) => w.length + (w.match(/[mw]/gi)?.length ?? 0) * 0.55, most = (i: number, f: (cell: string) => number) => Math.max(...rows.map((r) => f(r[i] ?? '')))
  const need = rows[0].map((_, i) => Math.min(most(i, (c) => Math.max(...c.split(/\s+/).map(long))), 30) * letter + 24), all = need.reduce((a, b) => a + b, 0)
  if (all >= ROOM) return need.map((n) => Math.floor((n * ROOM) / all))
  const more = rows[0].map((_, i) => Math.max(0, Math.min(most(i, (c) => c.length), 90) * letter + 24 - need[i])), sum = more.reduce((a, b) => a + b, 0), left = ROOM - all
  return need.map((n, i) => Math.floor(n + (sum ? (left * more[i]) / sum : left / need.length)))
}
