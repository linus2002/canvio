import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Modal, Spinner } from '@/components/ui'
import { designPath } from '@/features/projects/actions'
import { category } from '@/features/templates/categories'
import { box, page, text } from '@/features/templates/dsl'
import { thumbnail } from '@/features/transfer/transfer'
import { createDesign, readProject, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWork } from '@/stores/work'
import type { PageDoc } from '@/types'
import { errorMessage } from '@/utils'
import { filled, tableNear } from '../commands'
import { nameOf, readRange } from '../Panels'
import { useSession } from '../session'
import { fillPages, placeholders } from './fill'

const MOST = 200, SIMPLE = [['business-card', 'Name cards'], ['social', 'Square posts'], ['presentation', 'Slides'], ['flyer', 'Flyers']] as const

/** A plain card with every column on it, for when there is no design yet. */
function plainCard(w: number, h: number, columns: string[]): PageDoc {
  const u = Math.min(w, h), pad = u * 0.09, big = u * 0.1, small = Math.min(u * 0.05, (h - pad * 2 - big * 1.9) / Math.max(1, columns.length - 1) / 1.5)
  return page('Card', '#ffffff', [
    box(0, 0, u * 0.035, h, '#7100d6'), text(`{{${columns[0]}}}`, pad, pad, w - pad * 2, big, { wt: 600, c: '#1b1226' }),
    ...columns.slice(1, 9).map((c, i) => text(`${c}: {{${c}}}`, pad, pad + big * 1.7 + i * small * 1.5, w - pad * 2, small, { c: '#4c4159' })),
  ])
}

/** Makes one page for every row of a table, from a design with {{Column}} in its texts. */
export default function BulkDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useSession(), v = s.view, go = useNavigate(), { designs } = useWork()
  const [range, setRange] = useState(() => { const b = s.range, one = b.r1 === b.r2 && b.c1 === b.c2; return nameOf(v, filled(v, one ? tableNear(v, b.r1, b.c1) : b) ?? b) })
  const [pick, setPick] = useState<string>('new'), [size, setSize] = useState<string>('business-card'), [pages, setPages] = useState<PageDoc[] | null>(null), [match, setMatch] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false)
  const list = useMemo(() => designs.filter((d) => d.kind === 'design' && !d.trashedAt), [designs])
  const got = useMemo(() => {
    const r = readRange(s, range)
    if (!r) return null
    const { view, box: b } = r, columns: { name: string; c: number }[] = []
    for (let c = b.c1; c <= b.c2; c++) { const name = view.text(b.r1, c).trim(); if (name && !columns.some((x) => x.name.toLowerCase() === name.toLowerCase())) columns.push({ name, c }) }
    // Rows hidden by a filter are left out, so a filter chooses who gets a page.
    const rows: string[][] = []
    for (let i = b.r1 + 1; i <= Math.min(b.r2, view.calc.used().r); i++) if (view.rows.size(i) > 0) { const x = columns.map((k) => view.text(i, k.c)); if (x.some((t) => t.trim())) rows.push(x) }
    return { columns: columns.map((x) => x.name), rows }
  }, [s, range])
  const base = category(size), source = list.find((d) => d.id === pick)
  useEffect(() => {
    let live = true
    setPages(null); setMatch({})
    if (pick === 'new') { if (got?.columns.length) setPages([plainCard(base.width, base.height, got.columns)]) }
    else void readProject(pick).then((c) => { if (live) setPages(c?.pages ?? []) }, () => live && setPages([]))
    return () => { live = false }
  }, [pick, base, got])
  const spots = useMemo(() => (pages ? placeholders(pages) : []), [pages])
  const columnFor = (n: string) => match[n] ?? got?.columns.find((c) => c.toLowerCase() === n.toLowerCase()) ?? ''
  const use = spots.filter(columnFor), rows = got?.rows.slice(0, MOST) ?? [], total = rows.length * (pages?.length ?? 0)
  const why = !got ? 'Type a range, such as A1:D20' : !got.columns.length ? 'The first row needs the names of the columns' : !got.rows.length ? 'There are no filled rows below the names' : total > 400 ? 'That is more than 400 pages. Choose fewer rows or a design with fewer pages.' : pages && !use.length ? `Nothing in this design is filled in yet. Put a column name between double braces in a text, such as {{${got.columns[0]}}}.` : ''
  const make = async () => {
    setBusy(true)
    try {
      const w = source?.width ?? base.width, h = source?.height ?? base.height
      const data = rows.map((r) => Object.fromEntries(use.map((n) => [n.toLowerCase(), r[got!.columns.indexOf(columnFor(n))] ?? '']))), first = use[0].toLowerCase()
      const made = fillPages(pages!, data, pages!.length === 1 ? (r) => r[first] : undefined)
      const d = await createDesign({ title: `${source?.title ?? base.singular} from ${s.get().title}`, categoryId: source?.categoryId ?? size, width: w, height: h, pages: made, extra: { thumbnail: await thumbnail(made[0], { width: w, height: h }, false) } })
      if (!d) throw new Error('The design could not be made')
      toast(`Made ${made.length} ${made.length === 1 ? 'page' : 'pages'}`, 'success', { label: 'Open', run: () => void go(designPath(useLibrary.getState().designs.find((x) => x.id === d.id) ?? d)) })
      onClose()
    } catch (e) { toast(errorMessage(e), 'error'); setBusy(false) }
  }
  return (
    <Modal title="Fill a design from rows" width={520} onClose={onClose}>
      {busy ? <div className="py-12"><Spinner label="Making the pages" /></div> : (
        <form className="space-y-4" data-sheet={id} onSubmit={(e) => { e.preventDefault(); if (!why && pages) void make() }}>
          <p className="text-[13px] text-soft">Makes a new design with a page for every row, such as name cards or invitations. Your design and this spreadsheet stay as they are.</p>
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Rows, with the column names on top</span><input className="field" value={range} onChange={(e) => setRange(e.target.value)} /></label>
          {got && got.columns.length > 0 && <p className="text-xs text-soft">{got.rows.length.toLocaleString()} {got.rows.length === 1 ? 'row' : 'rows'}{got.rows.length > MOST ? `, of which the first ${MOST} are used` : ''}. Columns: {got.columns.join(', ')}</p>}
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Design to fill</span><select className="field" value={pick} onChange={(e) => setPick(e.target.value)}><option value="new">A simple one, made from the columns</option>{list.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
          {pick === 'new' && <label className="block text-[13px]"><span className="mb-1 block text-soft">Size</span><select className="field" value={size} onChange={(e) => setSize(e.target.value)}>{SIMPLE.map(([k, n]) => <option key={k} value={k}>{n}, {category(k).width} × {category(k).height}</option>)}</select></label>}
          {!pages && !why && <Spinner label="Reading the design" />}
          {pick !== 'new' && spots.length > 0 && got && <fieldset className="space-y-1.5"><legend className="mb-1.5 text-[13px] text-soft">What goes where</legend>{spots.map((n) => <label key={n} className="flex items-center gap-3 text-[13px]"><span className="min-w-0 flex-1 truncate">{`{{${n}}}`}</span><select aria-label={`Column for ${n}`} className="field w-52" value={columnFor(n)} onChange={(e) => setMatch({ ...match, [n]: e.target.value })}><option value="">Leave as it is</option>{got.columns.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>)}</fieldset>}
          {why && <p role="status" className="rounded-xl bg-ground p-3 text-[13px]">{why}</p>}
          <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!!why || !pages}>{why || !total ? 'Make pages' : `Make ${total} ${total === 1 ? 'page' : 'pages'}`}</Button></div>
        </form>
      )}
    </Modal>
  )
}
