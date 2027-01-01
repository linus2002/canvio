import { drawPlot } from '@/features/sheets/plot'
import type { ChartKind, ChartSpec } from '@/types'
import { readableOn } from '@/utils/color'

export const CHART_KINDS: { value: ChartKind; label: string }[] = [
  { value: 'column', label: 'Column' },
  { value: 'bar', label: 'Bar' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Pie' },
  { value: 'donut', label: 'Donut' },
  { value: 'progress', label: 'Progress' },
  { value: 'compare', label: 'Compare' },
]

export const defaultChart = (kind: ChartKind): ChartSpec => ({
  kind,
  rows: kind === 'progress'
    ? [{ label: 'Complete', value: 72 }]
    : [{ label: 'Spring', value: 34, other: 28 }, { label: 'Summer', value: 58, other: 44 }, { label: 'Autumn', value: 46, other: 49 }, { label: 'Winter', value: 71, other: 53 }],
  ...(kind === 'compare' ? { series: ['This year', 'Last year'] as [string, string] } : {}),
  colors: ['#7100D6', '#FF4FCB', '#FFB54D', '#2F9FD6', '#4B00A8', '#C9A6FF'],
  textColor: '#16211D', showValues: true, width: 640, height: kind === 'progress' ? 140 : 420,
})

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const r1 = (v: number) => Math.round(v * 10) / 10

/** A round step that gives about four gridlines. */
export function niceStep(max: number): number {
  const raw = Math.max(max, 1e-6) / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag
}

const fmt = (v: number) => Math.round(v * 100) / 100

/** The size of the writing in a chart from a spreadsheet. It keeps up with the size of the chart. */
export const plotSize = (s: Pick<ChartSpec, 'width' | 'height'>): number => Math.max(9, Math.round(Math.min(s.width, s.height * 1.5) / 34))

export function chartSvg(s: ChartSpec): string {
  const { width: w, height: h } = s
  // The clear box keeps the element the same size, whatever the numbers become.
  if (s.plot) return drawPlot(s.plot, w, h, { text: s.textColor, size: plotSize(s) }).svg.replace('>', `><rect width="${w}" height="${h}" fill="#ffffff" fill-opacity="0"/>`)
  const amount = (v: number | undefined) => (Number.isFinite(v) ? Math.max(0, v!) : 0)
  const rows = s.rows.map((r) => ({ label: r.label, value: amount(r.value), other: amount(r.other) }))
  const color = (i: number) => s.colors[i % s.colors.length]
  const fs = Math.round(Math.min(w, h * 1.5) / 28)
  const text = (x: number, y: number, t: string | number, anchor = 'middle', fill = s.textColor, weight = 500, size = fs) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-family="Poppins" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${esc(String(t))}</text>`
  let body = ''
  const max = Math.max(...rows.map((r) => (s.kind === 'compare' ? Math.max(r.value, r.other) : r.value)), 0)

  if (s.kind === 'progress') {
    const v = Math.min(100, rows[0]?.value ?? 0)
    const bar = h * 0.3
    body = `<rect x="0" y="${h - bar}" width="${w}" height="${bar}" rx="${bar / 2}" fill="${s.textColor}" opacity="0.12"/>${v > 0 ? `<rect x="0" y="${h - bar}" width="${r1(Math.max(bar, (w * v) / 100))}" height="${bar}" rx="${bar / 2}" fill="${color(0)}"/>` : ''}`
    const size = Math.round(h * 0.26)
    body += text(0, h * 0.42, rows[0]?.label ?? '', 'start', s.textColor, 500, size) + (s.showValues ? text(w, h * 0.42, `${fmt(v)}%`, 'end', s.textColor, 600, size) : '')
  } else if (s.kind === 'pie' || s.kind === 'donut') {
    const total = rows.reduce((a, r) => a + r.value, 0) || 1
    const R = Math.min(h / 2, w * 0.32), cx = R, cy = h / 2, inner = s.kind === 'donut' ? R * 0.58 : 0
    let a = -Math.PI / 2
    rows.forEach((r, i) => {
      // A full circle cannot be a single arc, so it stops just short.
      const sweep = Math.min((r.value / total) * Math.PI * 2, Math.PI * 2 - 0.0001)
      if (!sweep) return
      const b = a + sweep, big = sweep > Math.PI ? 1 : 0
      const p = (rad: number, t: number) => `${r1(cx + rad * Math.cos(t))} ${r1(cy + rad * Math.sin(t))}`
      body += inner
        ? `<path d="M${p(R, a)}A${R} ${R} 0 ${big} 1 ${p(R, b)}L${p(inner, b)}A${inner} ${inner} 0 ${big} 0 ${p(inner, a)}Z" fill="${color(i)}"/>`
        : `<path d="M${cx} ${cy}L${p(R, a)}A${R} ${R} 0 ${big} 1 ${p(R, b)}Z" fill="${color(i)}"/>`
      if (s.showValues && r.value / total > 0.06) {
        const m = (a + b) / 2, d = inner ? (R + inner) / 2 : R * 0.66
        body += text(cx + d * Math.cos(m), cy + d * Math.sin(m) + fs * 0.35, `${Math.round((r.value / total) * 100)}%`, 'middle', readableOn(color(i)), 600)
      }
      a = b
    })
    const lh = fs * 2.1, y0 = cy - ((rows.length - 1) * lh) / 2
    rows.forEach((r, i) => {
      body += `<rect x="${r1(R * 2 + fs * 2)}" y="${r1(y0 + i * lh - fs * 0.5)}" width="${fs}" height="${fs}" rx="${r1(fs * 0.25)}" fill="${color(i)}"/>` + text(R * 2 + fs * 3.6, y0 + i * lh + fs * 0.36, r.label, 'start')
    })
  } else if (s.kind === 'bar') {
    const labelW = Math.min(w * 0.3, Math.max(...rows.map((r) => r.label.length), 1) * fs * 0.62 + fs)
    const slot = h / rows.length, th = slot * 0.6, plot = w - labelW - (s.showValues ? fs * 3 : 0)
    rows.forEach((r, i) => {
      const y = i * slot + (slot - th) / 2, len = max ? (r.value / max) * plot : 0
      body += text(labelW - fs * 0.7, y + th / 2 + fs * 0.35, r.label, 'end') + `<rect x="${r1(labelW)}" y="${r1(y)}" width="${r1(Math.max(1, len))}" height="${r1(th)}" rx="${r1(Math.min(6, th / 4))}" fill="${color(0)}"/>`
      if (s.showValues) body += text(labelW + len + fs * 0.6, y + th / 2 + fs * 0.35, fmt(r.value), 'start', s.textColor, 600)
    })
  } else {
    const step = niceStep(max), top = Math.max(step, Math.ceil(max / step) * step)
    const left = String(fmt(top)).length * fs * 0.62 + fs, bottom = h - fs * 2.2, head = fs * (s.kind === 'compare' ? 3.6 : 1.6)
    const y = (v: number) => bottom - (v / top) * (bottom - head)
    for (let v = 0; v <= top + step / 100; v += step) {
      body += `<path d="M${r1(left)} ${r1(y(v))}H${w}" stroke="${s.textColor}" stroke-opacity="${v ? 0.14 : 0.45}" stroke-width="1.500" fill="none"/>` + text(left - fs * 0.6, y(v) + fs * 0.35, fmt(v), 'end', s.textColor, 400)
    }
    const slot = (w - left) / rows.length
    const x = (i: number) => left + slot * (i + 0.5)
    if (s.kind === 'compare') {
      const bw = slot * 0.34
      rows.forEach((r, i) => [r.value, r.other].forEach((v, j) => {
        body += `<rect x="${r1(x(i) + (j ? fs * 0.1 : -bw - fs * 0.1))}" y="${r1(y(v))}" width="${r1(bw)}" height="${r1(Math.max(1, bottom - y(v)))}" rx="${r1(Math.min(6, bw / 4))}" fill="${color(j)}"/>`
        if (s.showValues) body += text(x(i) + (j ? 1 : -1) * (bw / 2 + fs * 0.1), y(v) - fs * 0.5, fmt(v), 'middle', s.textColor, 600, Math.round(fs * 0.86))
      }))
      let at = left
      ;(s.series ?? ['First', 'Second']).forEach((name, j) => { body += `<rect x="${r1(at)}" y="${r1(fs * 0.3)}" width="${fs}" height="${fs}" rx="${r1(fs * 0.25)}" fill="${color(j)}"/>` + text(at + fs * 1.5, fs * 1.15, name, 'start'); at += fs * (3.4 + name.length * 0.62) })
    } else if (s.kind === 'column') {
      const bw = slot * 0.58
      rows.forEach((r, i) => { body += `<path d="M${r1(x(i) - bw / 2)} ${r1(bottom)}V${r1(Math.min(bottom, y(r.value) + 6))}Q${r1(x(i) - bw / 2)} ${r1(y(r.value))} ${r1(x(i) - bw / 2 + 6)} ${r1(y(r.value))}H${r1(x(i) + bw / 2 - 6)}Q${r1(x(i) + bw / 2)} ${r1(y(r.value))} ${r1(x(i) + bw / 2)} ${r1(Math.min(bottom, y(r.value) + 6))}V${r1(bottom)}Z" fill="${color(0)}"/>` })
    } else {
      const pts = rows.map((r, i) => `${r1(x(i))} ${r1(y(r.value))}`)
      if (s.kind === 'area') body += `<path d="M${r1(x(0))} ${r1(bottom)}L${pts.join('L')}L${r1(x(rows.length - 1))} ${r1(bottom)}Z" fill="${color(0)}" opacity="0.22"/>`
      body += `<path d="M${pts.join('L')}" fill="none" stroke="${color(0)}" stroke-width="${r1(fs * 0.24)}" stroke-linejoin="round" stroke-linecap="round"/>`
      rows.forEach((r, i) => { body += `<circle cx="${r1(x(i))}" cy="${r1(y(r.value))}" r="${r1(fs * 0.36)}" fill="${color(0)}"/>` })
    }
    rows.forEach((r, i) => {
      body += text(x(i), h - fs * 0.5, r.label)
      if (s.showValues && s.kind !== 'compare') body += text(x(i), y(r.value) - fs * 0.75, fmt(r.value), 'middle', s.textColor, 600)
    })
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
}
