import type { ChartSpec } from '@/types'

/** A plain number, with or without a currency sign, percent sign or thousands separators. */
function amount(raw: string): number {
  let t = raw.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(t)) return NaN
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  else if (/^-?\d{1,3}(,\d{3})+$/.test(t)) t = t.replace(/,/g, '')
  else t = t.replace(',', '.')
  return Math.max(0, Number(t))
}

/** Commas separate columns when there are no tabs or semicolons. Quoted cells may hold commas. */
function cells(line: string): string[] {
  const by = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ','
  const out: string[] = []
  let cell = '', quoted = false
  for (const c of line) {
    if (c === '"') quoted = !quoted
    else if (c === by && !quoted) { out.push(cell); cell = '' } else cell += c
  }
  return [...out, cell].map((c) => c.trim())
}

/** Reads rows copied from a spreadsheet or a CSV file. A first row without numbers, or with only years above other figures, names the series. */
export function parseRows(text: string): { rows: ChartSpec['rows']; series?: [string, string] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).map(cells)
  const first = lines[0]
  const years = (row: string[]) => row.slice(1).every((c) => /^(19|20)\d\d$/.test(c))
  const header = !!first && first.length > 1 && (first.slice(1).every((c) => Number.isNaN(amount(c))) || (first.length > 2 && lines.length > 1 && years(first) && !lines.slice(1).some(years)))
  const rows = (header ? lines.slice(1) : lines).map(([label, a = '', b]) => ({ label: label.slice(0, 60), value: amount(a), ...(b !== undefined && !Number.isNaN(amount(b)) ? { other: amount(b) } : {}) }))
    .filter((r) => Number.isFinite(r.value)).slice(0, 12)
  return { rows, ...(header && first.length > 2 ? { series: [first[1], first[2]] as [string, string] } : {}) }
}
