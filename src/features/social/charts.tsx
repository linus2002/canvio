import { useId, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '@/utils'
import { big } from './numbers'

/* Small charts drawn by hand: one scale each, thin marks, and the exact number on hover or with the arrow keys. */

/** Checked for colour-blind readers in this order. A post keeps its colour in every chart. */
export const SERIES = ['#7A2BE0', '#C77700', '#1F8FC4', '#D9449A']

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(el); return () => o.disconnect() }, [])
  return [ref, w] as const
}
/** Round steps that reach just past the highest value. */
export function ticks(max: number): number[] {
  if (max <= 0) return [0, 1]
  const rough = max / 3, p = 10 ** Math.floor(Math.log10(rough)), step = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((x) => x >= rough)!), out = [0]
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step)
  return out
}
interface Point { label: string; value: number | null }
const H = 176, TOP = 10, BOTTOM = 24, LEFT = 40

function Frame({ points, name, unit, min = 0, children, height = H }: { points: Point[]; name: string; unit: string; min?: number; height?: number; children: (g: { w: number; x: (i: number) => number; y: (v: number) => number; slot: number; at: number | null }) => React.ReactNode }) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null), id = useId()
  const top = Math.max(...points.map((p) => p.value ?? 0)), steps = ticks(top - min).map((t) => t + min), high = steps[steps.length - 1], inner = Math.max(1, w - LEFT - 6), slot = inner / Math.max(1, points.length)
  const x = (i: number) => LEFT + slot * (i + 0.5), y = (v: number) => TOP + (height - TOP - BOTTOM) * (1 - (v - min) / (high - min || 1)), every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(inner / 76)))), p = at === null ? null : points[at]
  return (
    <div ref={ref} className="relative" role="group" aria-label={name}>
      {w > 0 && (
        <svg width={w} height={height} tabIndex={0} role="img" aria-labelledby={id} className="block rounded outline-offset-2" onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onPointerMove={(e) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot); setAt(i >= 0 && i < points.length ? i : null) }}
          onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt((a) => Math.min(points.length - 1, Math.max(0, a === null ? 0 : a + (e.key === 'ArrowRight' ? 1 : -1)))) } }}>
          <title id={id}>{`${name}. Use the left and right arrow keys to read each value.`}</title>
          {steps.map((t) => <g key={t}><line x1={LEFT} x2={w - 6} y1={y(t)} y2={y(t)} stroke="var(--color-line)" /><text x={LEFT - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-soft)">{big(t)}</text></g>)}
          {points.map((q, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 7} textAnchor="middle" fontSize="11" fill="var(--color-soft)">{q.label}</text>)}
          {children({ w, x, y, slot, at })}
        </svg>
      )}
      {p && <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-shade px-2.5 py-1.5 text-xs text-white" style={{ left: Math.min(w - 60, Math.max(60, x(at!))), top: Math.max(0, y(p.value ?? min) - 44) }}><span className="block opacity-80">{p.label}</span><span className="font-medium">{p.value === null ? 'Not given' : `${p.value.toLocaleString()} ${unit}`}</span></div>}
    </div>
  )
}
const bar = (x: number, w: number, top: number, base: number) => { const r = Math.min(4, w / 2, base - top); return `M${x},${base}V${top + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${base}Z` }
export const Columns = ({ points, name, unit, color = SERIES[0] }: { points: Point[]; name: string; unit: string; color?: string }) => (
  <Frame points={points} name={name} unit={unit}>{({ x, y, slot, at }) => points.map((p, i) => { const w = Math.min(24, Math.max(2, slot - 2)); return p.value ? <path key={i} d={bar(x(i) - w / 2, w, y(p.value), y(0))} fill={color} opacity={at === null || at === i ? 1 : 0.55} /> : null })}</Frame>
)
export function Line({ points, name, unit, color = SERIES[0], height = 132 }: { points: Point[]; name: string; unit: string; color?: string; height?: number }) {
  const known = points.map((p) => p.value).filter((v) => v !== null), low = Math.min(...known), high = Math.max(...known)
  // Followers move little against their total, so this scale may start above zero. Lines allow that, columns do not.
  const min = low > 0 && (high - low) / high < 0.4 ? Math.max(0, Math.floor(low - (high - low || 1))) : 0
  return (
    <Frame points={points} name={name} unit={unit} min={min} height={height}>{({ x, y, at }) => {
      let d = '', pen = false
      points.forEach((p, i) => { if (p.value === null) return; d += `${pen ? 'L' : 'M'}${x(i)},${y(p.value)}`; pen = true })
      const last = points.findLastIndex((p) => p.value !== null), mark = at !== null && points[at].value !== null ? at : last
      return <>{at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={height - BOTTOM} stroke="var(--color-field)" />}<path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />{mark >= 0 && <circle cx={x(mark)} cy={y(points[mark].value!)} r={4.5} fill={color} stroke="white" strokeWidth={2} />}</>
    }}</Frame>
  )
}
/** Bars that lie on their side, for comparing a few named things on one measure. */
export function Bars({ rows, name }: { rows: { label: string; value: number | null; color: string; why?: string }[]; name: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0))
  return <div role="group" aria-label={name}><h3 className="mb-2 text-[13px] font-medium">{name}</h3><ul className="space-y-1.5">{rows.map((r, i) => <li key={i} title={`${r.label}: ${r.value === null ? r.why ?? 'Not given' : r.value.toLocaleString()}`} className="grid grid-cols-[1fr_56px] items-center gap-2 text-xs"><span className="h-3.5"><span className={cx('block h-full rounded-r', r.value === null && 'border border-dashed border-field')} style={{ width: r.value === null ? '100%' : `${Math.max(r.value ? 1 : 0, (r.value / max) * 100)}%`, background: r.value === null ? 'transparent' : r.color }} /></span><span className="text-right tabular-nums">{r.value === null ? <><span aria-hidden>–</span><span className="sr-only">not given</span></> : big(r.value)}</span><span className="sr-only">{r.label}</span></li>)}</ul></div>
}
