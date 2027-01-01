import { FileSpreadsheet, FileText } from 'lucide-react'
import { useState } from 'react'
import { PLATFORMS } from '../../../shared/social.mjs'
import { Button, Modal } from '@/components/ui'
import { api } from '@/services/workspace/api'
import { emptyDocument } from '@/stores/library'
import { useTeam } from '@/stores/workspace'
import { cx, downloadBlob, safeFileName } from '@/utils'
import { Preparing, usePreparing } from './MediaField'
import { REPORTS, big, columnWidths, csv, reportTable, sum, type ReportKind, type Table } from './numbers'
import { useSocial, withTeam } from './store'
import { showCalendarDay, type Day } from './time'
import type { NumbersPage, Post } from './types'

const esc = (v: unknown): string => String(v ?? '–').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** The PDF leaves out columns nobody has a value for, and long addresses, so that the rest stays readable. */
export function reportHtml(title: string, lines: string[], tiles: [string, string][], t: Table): string {
  const keep = t.head.map((h, i) => (i < t.numbers ? !['Post ID', 'Address'].includes(h) : t.rows.some((r) => r[i] !== null)) ), row = <T,>(r: T[]) => r.filter((_, i) => keep[i])
  const table = (head: string[], rows: string[][], points = 0) => {
    const size = (html: string) => (points ? `<span style="font-size: ${points}pt">${html}</span>` : html), wide = points ? columnWidths([head.map(esc), ...rows], points) : []
    const line = (cells: string[], tag: 'th' | 'td') => `<tr>${cells.map((c, i) => `<${tag}${wide.length ? ` colwidth="${wide[i]}"` : ''}><p>${size(tag === 'th' ? `<strong>${esc(c)}</strong>` : c)}</p></${tag}>`).join('')}</tr>`
    return `<table>${wide.length ? `<colgroup>${wide.map((w) => `<col style="width: ${w}px">`).join('')}</colgroup>` : ''}<tbody>${line(head, 'th')}${rows.map((r) => line(r, 'td')).join('')}</tbody></table>`
  }
  return `<h1>${esc(title)}</h1>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}${tiles.length ? table(tiles.map((x) => x[0]), [tiles.map((x) => `<strong>${esc(x[1])}</strong>`)]) : ''}<p></p>${t.rows.length ? table(row(t.head), t.rows.map((r) => row(r).map((v) => esc(typeof v === 'number' ? v.toLocaleString() : v))), keep.filter(Boolean).length > 8 ? 8.5 : 10) : '<p>Nothing to report for this period.</p>'}<p></p><p>Numbers come from the platforms. A dash means that the platform gave none.</p>`
}

export function ReportDialog({ range, days, account, campaign, onClose }: { range: { from: number; to: number }; days: [Day, Day]; account: string; campaign: string; onClose: () => void }) {
  const social = useSocial(), { teamId, accounts, campaigns, zone } = social, team = useTeam(), [kind, setKind] = useState<ReportKind>('post'), { work, run, cancel } = usePreparing()
  const day = (d: Day) => showCalendarDay(d, { day: 'numeric', month: 'short', year: 'numeric' }), name = REPORTS[kind].name, period = `${day(days[0])} to ${day(days[1])}`
  const make = (as: 'csv' | 'pdf') => void run(async (o) => {
    const [page, posts] = await Promise.all([
      api<NumbersPage>('GET', withTeam('/social/numbers', teamId, { ...range, account, campaign }), undefined, { signal: o.signal }),
      kind === 'activity' ? api<{ posts: Post[] }>('GET', withTeam('/social/posts', teamId, { ...range, campaign, size: 500 }), undefined, { signal: o.signal }).then((r) => r.posts.map((p) => ({ ...p, targets: p.targets.filter((t) => !account || t.accountId === account) }))) : [],
    ])
    const t = reportTable(kind, { page, accounts: account ? accounts.filter((a) => a.id === account) : accounts, campaigns: campaign ? campaigns.filter((c) => c.id === campaign) : campaigns, posts, zone }), file = safeFileName(`${name} ${period}`)
    if (as === 'csv') return downloadBlob(new Blob([csv([t.head, ...t.rows])], { type: 'text/csv;charset=utf-8' }), `${file}.csv`)
    const { documentPdf } = await import('@/features/documents/exportPdf'), empty = emptyDocument(), a = accounts.find((x) => x.id === account), c = campaigns.find((x) => x.id === campaign)
    const tiles = kind === 'activity' ? [] : (['engagement', 'reach', 'views', 'impressions'] as const).map((m): [string, string] => { const s = sum(page.posts, m); return [m[0].toUpperCase() + m.slice(1), s.known ? big(s.total) : '–'] })
    const html = reportHtml(name, [`${period}${team ? `, ${team.name}` : ''}`, ...(a ? [`Account: ${a.name}, ${PLATFORMS[a.platform].name}`] : []), ...(c ? [`Campaign: ${c.name}`] : [])], [['Posts', String(kind === 'activity' ? posts.length : page.posts.length)], ...tiles], t)
    downloadBlob(await documentPdf({ content: html, settings: { ...empty.settings, orientation: 'landscape', margins: { top: 14, right: 12, bottom: 14, left: 12 }, footer: 'CANVIO', numbers: 'right' } }, name, o), `${file}.pdf`)
  })
  return (
    <Modal title="Make a report" width={520} onClose={onClose} footer={work ? undefined : <><Button icon={FileSpreadsheet} onClick={() => make('csv')}>Download CSV</Button><Button variant="primary" icon={FileText} onClick={() => make('pdf')}>Download PDF</Button></>}>
      <p className="mb-3 text-[13px] text-soft">For {period}{account || campaign ? ', with the account and campaign chosen on the page' : ''}.</p>
      <div role="radiogroup" aria-label="Kind of report" className="space-y-1.5">{(Object.keys(REPORTS) as ReportKind[]).map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cx('block w-full rounded-xl border p-3 text-left text-[13px]', kind === k ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="block font-medium">{REPORTS[k].name}</span><span className="text-soft">{REPORTS[k].about}</span></button>)}</div>
      {work && <div className="mt-4"><Preparing work={work} onCancel={cancel} /></div>}
    </Modal>
  )
}
