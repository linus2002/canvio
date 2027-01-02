import { ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { useLibrary } from '@/stores/library'
import type { ChartSpec, PlotSpec } from '@/types'
import { cx } from '@/utils'
import { specOf } from './links'
import { CHARTS, PALETTE } from './plot'

const Head = ({ children }: { children: string }) => <h3 className="mb-2 text-[13px] font-medium">{children}</h3>

/** A chart from a spreadsheet, in a design. Its look can be changed here; its numbers come from the cells until it stops following them. */
export default function PlotEditor({ spec }: { spec: ChartSpec }) {
  const [draft, setDraft] = useState(spec), go = useNavigate(), plot = draft.plot!, link = draft.link, round = plot.kind === 'pie' || plot.kind === 'donut'
  const there = useLibrary((s) => !!link && s.designs.some((d) => d.id === link.id && !d.trashedAt))
  const keep = (next: ChartSpec) => { setDraft(next); void editor().setChart(next) }
  const put = (p: Partial<PlotSpec>) => keep(specOf({ ...plot, ...p }, link && { ...link, own: { ...link.own, ...p } }, draft))
  const line = (i: number, label: string, values: string[]) => put({ labels: plot.labels.map((x, k) => (k === i ? label : x)), series: plot.series.map((s, j) => ({ ...s, values: s.values.map((v, k) => { if (k !== i) return v; const n = Number(values[j].replace(/,/g, '')); return values[j].trim() && Number.isFinite(n) ? n : null }) })) })
  const color = (i: number, c: string) => { const colors = Array.from({ length: Math.max(plot.colors.length, i + 1) }, (_, k) => plot.colors[k] ?? PALETTE[k] ?? '#a79fb3'); colors[i] = c; put({ colors }) }
  const names = round ? plot.labels.slice(0, PALETTE.length) : plot.series.slice(0, PALETTE.length).map((s) => s.name)
  return (
    <div className="space-y-6" data-testid="plot-editor">
      {link && (
        <section className="rounded-xl border border-line p-3">
          <p className="text-[13px]">Follows <span className="font-medium">{link.title}</span></p>
          <p className="mt-1 text-xs text-soft">{there ? 'The numbers are read again every time this design is opened.' : 'That spreadsheet is not in your projects, so the numbers stay as they are.'}</p>
          {there && <div className="mt-2.5 flex flex-wrap gap-1.5"><Button size="sm" icon={RefreshCw} onClick={() => void editor().relink(true)}>Update now</Button><Button size="sm" icon={ExternalLink} onClick={() => void go(`/sheet/${link.id}`)}>Open</Button></div>}
          <button type="button" className="mt-2.5 text-xs text-brand-deep hover:underline" onClick={() => keep({ ...draft, link: undefined })}>Stop following and edit the numbers here</button>
        </section>
      )}
      <section><Head>Type</Head><div className="grid grid-cols-3 gap-2">{CHARTS.map((c) => <button key={c.id} type="button" aria-pressed={plot.kind === c.id} onClick={() => put({ kind: c.id })} className={cx('rounded-lg border py-2 text-[13px]', plot.kind === c.id ? 'border-brand bg-brand-tint font-medium' : 'border-line hover:border-field')}>{c.name}</button>)}</div></section>
      {!link && (
        <section><Head>Numbers</Head>
          <Strip className="flex pb-1"><table className="text-xs"><thead><tr><th><span className="sr-only">Name</span></th>{plot.series.map((s, j) => <th key={j} className="p-0.5"><input aria-label={`Name of series ${j + 1}`} className="field h-8 w-24 px-2 text-xs" value={s.name} onChange={(e) => put({ series: plot.series.map((x, k) => (k === j ? { ...x, name: e.target.value } : x)) })} /></th>)}<th /></tr></thead>
            <tbody>{plot.labels.slice(0, 60).map((l, i) => <Row key={`${i}/${plot.labels.length}`} label={l} n={i + 1} values={plot.series.map((s) => s.values[i])} onSave={(a, b) => line(i, a, b)} onDrop={plot.labels.length > 1 ? () => put({ labels: plot.labels.filter((_, k) => k !== i), xs: plot.xs?.filter((_, k) => k !== i), series: plot.series.map((s) => ({ ...s, values: s.values.filter((_, k) => k !== i) })) }) : undefined} />)}</tbody></table></Strip>
          {plot.labels.length > 60 && <p className="mt-1 text-xs text-soft">The first 60 of {plot.labels.length} rows</p>}
          {plot.labels.length < 60 && <Button size="sm" icon={Plus} className="mt-2" onClick={() => put({ labels: [...plot.labels, `Item ${plot.labels.length + 1}`], ...(plot.xs ? { xs: [...plot.xs, plot.labels.length + 1] } : {}), series: plot.series.map((s) => ({ ...s, values: [...s.values, 0] })) })}>Add row</Button>}
        </section>
      )}
      <section className="space-y-3"><Head>Look</Head>
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Title</span><input className="field" maxLength={200} value={plot.title} onChange={(e) => put({ title: e.target.value })} /></label>
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Legend</span><select className="field" value={plot.legend} onChange={(e) => put({ legend: e.target.value as PlotSpec['legend'] })}><option value="none">None</option><option value="top">Top</option><option value="right">Right</option><option value="bottom">Bottom</option></select></label>
        <Toggle label={round ? 'Show shares' : 'Show values'} checked={!!plot.values} onChange={(values) => put({ values })} />
        {['column', 'bar', 'area', 'combo'].includes(plot.kind) && <Toggle label="Stack the series" checked={!!plot.stacked} onChange={(stacked) => put({ stacked })} />}
        <div className="flex items-center justify-between text-[13px]">Text colour<PaintButton solidOnly label="Chart text colour" value={{ type: 'color', color: draft.textColor }} onChange={(p) => p?.type === 'color' && keep({ ...draft, textColor: p.color })} /></div>
      </section>
      {names.length > 0 && <section><Head>Colours</Head><ul className="space-y-1.5">{names.map((n, i) => <li key={i} className="flex items-center justify-between gap-2 text-[13px]"><span className="min-w-0 truncate">{n || `Item ${i + 1}`}</span><PaintButton solidOnly label={`Colour of ${n || `item ${i + 1}`}`} value={{ type: 'color', color: plot.colors[i] ?? PALETTE[i] }} onChange={(p) => p?.type === 'color' && color(i, p.color)} /></li>)}</ul></section>}
    </div>
  )
}

/** Saves a row when it is left, so a half-typed number is never drawn. */
function Row({ label, values, n, onSave, onDrop }: { label: string; values: (number | null | undefined)[]; n: number; onSave: (label: string, values: string[]) => void; onDrop?: () => void }) {
  const was = values.map((v) => (v === null || v === undefined ? '' : String(v))), [name, setName] = useState(label), [now, setNow] = useState(was)
  const done = () => { if (name !== label || now.join('\n') !== was.join('\n')) onSave(name, now) }
  return (
    <tr onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) done() }} onKeyDown={(e) => { if (e.key === 'Enter') done() }}>
      <td className="p-0.5"><input aria-label={`Label ${n}`} className="field h-8 w-24 px-2 text-xs" value={name} onChange={(e) => setName(e.target.value)} /></td>
      {now.map((v, j) => <td key={j} className="p-0.5"><input aria-label={`Value ${n}, series ${j + 1}`} inputMode="decimal" className="field h-8 w-24 px-2 text-right text-xs tabular-nums" value={v} onChange={(e) => setNow(now.map((x, k) => (k === j ? e.target.value : x)))} /></td>)}
      <td><IconButton icon={Trash2} size={13} tip="none" className="size-7" label={`Remove row ${n}`} disabled={!onDrop} onClick={onDrop} /></td>
    </tr>
  )
}
