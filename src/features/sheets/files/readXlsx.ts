import { MAX_CELLS, MAX_COLS, MAX_ROWS, MAX_SHEETS, MAX_TEXT, cleanSheets } from '@shared/sheets.mjs'
import type { CellCheck, CellContent, CellRule, CellStyle, FilterRule, RuleTest, SheetDoc } from '@/types'
import { OFF } from '../commands'
import { showText, isDateFormat } from '../engine/format'
import { mapRefs, readBox, type Places } from '../engine/parse'
import { COL, ROW } from '../model'
import { take, type Names } from './formulas'
import { readCharts } from './readCharts'
import { readStyles } from './readStyles'
import { CHOICES } from './writeXlsx'
import { attrs, each, kid, kids, tree, words, type El } from './xml'
import { resolve, unpack, type Parts } from './zip'

export interface Opened { sheets: SheetDoc[]; warnings: string[]; /** What the file said each formula comes to, to check ours against. */ expect: Expect[] }
export interface Expect { sheet: string; r: number; c: number; v: number | string | boolean }

const ERRORS = /^#(DIV\/0!|N\/A|NAME\?|NUM!|REF!|VALUE!)$/
const unescapeX = (t: string) => (t.includes('_x') ? t.replace(/_x([0-9A-Fa-f]{4})_/g, (_a, h: string) => { const n = parseInt(h, 16); return n === 13 ? '' : String.fromCharCode(n) }) : t)
const id = (i: number) => String(i + 1)
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz012345'[b & 31]).join('')
const yes = (v?: string) => v === '1' || v === 'true'
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`)
const cellAt = (ref: string): [number, number] => { let c = 0, i = 0; for (; i < ref.length; i++) { const k = ref.charCodeAt(i) & 95; if (k < 65 || k > 90) break; c = c * 26 + k - 64 } return [Number(ref.slice(i)) - 1, c - 1] }

function links(parts: Parts, part: string): Map<string, { to: string; type: string }> {
  const cut = part.lastIndexOf('/'), xml = parts.get(`${part.slice(0, cut + 1)}_rels/${part.slice(cut + 1)}.rels`)
  return new Map(xml ? kids(tree(xml()), 'Relationship').filter((r) => r.at.TargetMode !== 'External').map((r) => [r.at.Id, { to: resolve(part, r.at.Target ?? ''), type: (r.at.Type ?? '').split('/').pop()! }]) : [])
}

/** Reads an Excel workbook. Nothing in it is ever run: macros stay behind and formulas are read by CANVIO's own engine. */
export function readXlsx(bytes: Uint8Array): Opened {
  const parts = unpack(bytes), warnings: string[] = [], expect: Expect[] = [], read = (p: string | undefined) => { const x = p ? parts.get(p) : undefined; return x ? tree(x()) : undefined }
  const main = [...links(parts, '').values()].find((l) => l.type === 'officeDocument')?.to ?? 'xl/workbook.xml', book = read(main)
  if (!book || book.name !== 'workbook') throw new Error('This file is not an Excel workbook.')
  const rel = links(parts, main), byType = (t: string) => [...rel.values()].find((l) => l.type === t)?.to
  const styles = readStyles(read(byType('styles')), read(byType('theme'))), late = yes(kid(book, 'workbookPr')?.at.date1904)
  const lost = { rich: 0, tall: 0, wide: 0, formats: 0, why: new Map<string, number>(), pictures: 0, notes: 0, links: 0, pivots: 0, array: 0, rules: 0, checks: 0, filters: 0, charts: 0, locks: false, fonts: new Set<string>() }

  const strings: string[] = []
  const shared = byType('sharedStrings')
  if (shared && parts.has(shared)) {
    let t = '', runs = 0, on = false, odd = false
    each(parts.get(shared)!(), {
      open(n) { if (n === 'si') { t = ''; runs = 0; odd = false } else if (n === 'r') runs++; else if (n === 't') on = !odd; else if (n === 'rPh') odd = true },
      text(x) { if (on) t += x },
      close(n) { if (n === 't') on = false; else if (n === 'rPh') odd = false; else if (n === 'si') { if (runs > 1) lost.rich++; strings.push(unescapeX(t).slice(0, MAX_TEXT)) } },
    })
  }

  const listed = kids(kid(book, 'sheets'), 'sheet').flatMap((s) => { const l = rel.get(s.at.id); return l?.type === 'worksheet' && parts.has(l.to) ? [{ name: s.at.name ?? '', part: l.to, hidden: s.at.state === 'hidden' || s.at.state === 'veryHidden', id: newId() }] : [] })
  if (!listed.length) throw new Error('This workbook has no sheets with cells.')
  if (listed.length > MAX_SHEETS) warnings.push(`Only the first ${MAX_SHEETS} sheets were opened. The file has ${listed.length}.`)
  const files = listed.slice(0, MAX_SHEETS), ids = new Map(files.map((s) => [s.name.toLowerCase(), s.id]))
  const places: Places = { sheetId: (n) => ids.get(n.toLowerCase()), sheetName: (x) => files.find((s) => s.id === x)?.name, lineId: (_s, _a, at) => id(at), lineAt: (_s, _a, x) => Number(x) - 1 }

  /* Names and tables have to be known before the first formula. */
  const names: Names = { defined: new Map(), tables: new Map() }, order = kids(kid(book, 'sheets'), 'sheet').map((s) => s.at.name ?? '')
  for (const d of kids(kid(book, 'definedNames'), 'definedName')) names.defined.set((d.at.localSheetId !== undefined ? `${order[Number(d.at.localSheetId)] ?? ''}|${d.at.name}` : d.at.name ?? '').toLowerCase(), d.text.trim())
  const relOf = new Map(files.map((s) => [s.id, links(parts, s.part)])), tablesOf = new Map<string, El[]>()
  for (const s of files) for (const l of relOf.get(s.id)!.values()) {
    if (l.type === 'pivotTable') lost.pivots++
    if (l.type !== 'table') continue
    const t = read(l.to), b = t && readBox(t.at.ref ?? '')
    if (!t || !b || b.r1 === null || b.c1 === null) continue
    tablesOf.set(s.id, [...(tablesOf.get(s.id) ?? []), t])
    names.tables.set((t.at.displayName ?? t.at.name ?? '').toLowerCase(), { name: t.at.displayName ?? '', sheet: s.name, r1: b.r1, c1: b.c1, r2: b.r2!, c2: b.c2!, head: t.at.headerRowCount === '0' ? 0 : 1, foot: Number(t.at.totalsRowCount) || 0, cols: kids(kid(t, 'tableColumns'), 'tableColumn').map((c) => unescapeX(c.at.name ?? '')) })
  }

  let total = 0
  const sheets = files.map((file): SheetDoc => {
    const xml = parts.get(file.part)!(), open = /<(?:\w+:)?sheetData[\s>/]/.exec(xml), begin = open?.index ?? xml.length, closing = /<\/(?:\w+:)?sheetData\s*>/g
    closing.lastIndex = begin
    const shut = closing.exec(xml), stop = shut ? shut.index + shut[0].length : xml.indexOf('>', begin) + 1 || xml.length, rest = tree(xml.slice(0, begin) + xml.slice(stop))
    const tall: Record<string, number> = {}, cells: Record<string, CellContent> = {}, looks: Record<string, CellStyle> = {}, rowInfo: Record<string, number> = {}, colInfo: Record<string, number> = {}, hiddenRows: string[] = []
    let lastRow = 0, lastCol = 0, formats = 0
    const why = (w: string) => lost.why.set(w, (lost.why.get(w) ?? 0) + 1)
    const learn = (s: CellStyle) => { if (s.font) lost.fonts.add(s.font) }

    const colLook = new Map<string, CellStyle>()
    for (const c of kids(kid(rest, 'cols'), 'col')) {
      const a = Math.max(1, Number(c.at.min) || 1), z = Math.min(MAX_COLS, Number(c.at.max) || a), s = styles.cells[Number(c.at.style ?? 0)], w = Number(c.at.width)
      for (let i = a; i <= z; i++) {
        if (yes(c.at.hidden)) colInfo[`h${i}`] = 1
        if (w > 0 && (yes(c.at.customWidth) || z - a < 60)) { const px = Math.round(w * 7 + 5); if (px !== COL) colInfo[`s${i}`] = px }
        if (s && Object.keys(s).length) { colLook.set(String(i), s); looks[`_${i}`] = s; learn(s) }
        // A width up to the edge of the sheet says nothing about where the content ends.
        if (z - a < 200) lastCol = Math.max(lastCol, i)
      }
    }

    /* The cells */
    const master = new Map<string, { f: string; r: number; c: number }>(), covered: { r1: number; c1: number; r2: number; c2: number }[] = []
    let row = -1, col = -1, rowLook: CellStyle | undefined, at: Record<string, string> = {}, fAt: Record<string, string> | null = null, f = '', v = '', t = '', into: 'f' | 'v' | 't' | null = null, runs = 0, sounds = false
    const cell = () => {
      if (row >= MAX_ROWS) { lost.tall++; return }
      if (col >= MAX_COLS) { lost.wide++; return }
      const s = styles.cells[Number(at.s ?? 0)] ?? {}, key = `${id(row)}_${id(col)}`, under = { ...colLook.get(id(col)), ...rowLook }, type = at.t ?? 'n'
      let val: number | string | boolean | undefined = type === 's' ? strings[Number(v)] : type === 'inlineStr' ? unescapeX(t) : type === 'b' ? (v ? v === '1' || v === 'true' : undefined) : type === 'str' ? unescapeX(v) : type === 'e' ? v : type === 'd' ? (Number.isNaN(Date.parse(v)) ? v : Date.parse(v.length > 10 && !/Z|[+-]\d\d:?\d\d$/.test(v) ? `${v}Z` : v) / 86_400_000 + 25_569) : v === '' ? undefined : Number(v)
      if (typeof val === 'number' && !Number.isFinite(val)) val = undefined
      if (late && typeof val === 'number' && isDateFormat(s.nf)) val += 1462
      if (runs > 1) lost.rich++
      const wrong = type === 'e'
      let content: CellContent | undefined = wrong ? { f: `=${ERRORS.test(v) ? v : '#VALUE!'}` } : typeof val === 'string' ? val.slice(0, MAX_TEXT) || undefined : val
      if (fAt) {
        const kind = fAt.t, wide = kind === 'array' && fAt.ref?.includes(':')
        if (kind === 'dataTable') why('data tables')
        else if (wide) { lost.array++; const b = readBox(fAt.ref); if (b?.r1 != null) covered.push(b as { r1: number; c1: number; r2: number; c2: number }) }
        else {
          let made: { f: string } | { why: string } | null = null
          if (kind === 'shared' && !f) {
            const m = master.get(fAt.si)
            if (m) { const dr = row - m.r, dc = col - m.c; let off = false; const move = (x: { r: string; c: string; rf: boolean; cf: boolean }) => { const r = x.r === '*' || x.rf ? x.r : String(Number(x.r) + dr), c = x.c === '*' || x.cf ? x.c : String(Number(x.c) + dc); if (Number(r) < 1 || Number(c) < 1) off = true; return { ...x, r, c } }; const g = mapRefs(m.f, file.id, (s2, a, b) => ({ s: s2, a: move(a), b: b && move(b) })); made = off ? { why: 'a form CANVIO cannot read' } : { f: g } }
          } else if (f) { made = take(f, file.name, file.id, row, places, names); if (kind === 'shared' && 'f' in made) master.set(fAt.si, { f: made.f, r: row, c: col }) }
          if (made && 'f' in made) { content = { f: made.f }; if (val !== undefined) expect.push({ sheet: file.id, r: row, c: col, v: val }) } else if (made) why(made.why)
        }
      }
      if (content !== undefined) {
        if (++total > MAX_CELLS) throw new Error(`This workbook has more than ${MAX_CELLS.toLocaleString('en')} filled cells, which is more than CANVIO can open.`)
        cells[key] = content; lastRow = Math.max(lastRow, row + 1); lastCol = Math.max(lastCol, col + 1)
      }
      const out: Record<string, unknown> = { ...s }
      for (const [k, x] of Object.entries(under)) if (!(k in s)) out[k] = OFF[k] ?? false; else if (JSON.stringify(x) === JSON.stringify(out[k])) delete out[k]
      if (Object.keys(out).length) {
        const seen = content !== undefined || s.fill || s.top || s.right || s.bottom || s.left
        if (++formats > MAX_CELLS - 1000 || (formats > 200_000 && !seen)) { lost.formats++; return }
        looks[key] = out as CellStyle; learn(s)
        if (seen) { lastRow = Math.max(lastRow, row + 1); lastCol = Math.max(lastCol, col + 1) }
      }
    }
    each(xml.slice(begin, stop), {
      open(n, raw) {
        if (n === 'c') { at = attrs(raw); if (at.r) [row, col] = cellAt(at.r); else col++; fAt = null; f = v = t = ''; runs = 0 }
        else if (n === 'f') { fAt = attrs(raw); into = 'f' } else if (n === 'v') into = 'v'
        else if (n === 't') into = sounds ? null : 't'; else if (n === 'r') runs++; else if (n === 'rPh') sounds = true
        else if (n === 'row') {
          const a = attrs(raw), i = a.r ? Number(a.r) : row + 2, s = yes(a.customFormat) ? styles.cells[Number(a.s ?? 0)] : undefined, h = Number(a.ht)
          row = i - 1; col = -1; rowLook = undefined
          if (i > MAX_ROWS) return
          if (yes(a.hidden)) { hiddenRows.push(id(row)); lastRow = Math.max(lastRow, i) }
          if (h > 0) tall[`s${i}`] = Math.max(ROW, Math.round((h * 4) / 3))
          if (h > 0 && yes(a.customHeight)) { rowInfo[`s${i}`] = Math.round((h * 4) / 3); lastRow = Math.max(lastRow, i) }
          if (s && Object.keys(s).length) { rowLook = s; looks[`${i}_`] = s; learn(s) }
        }
      },
      text(x) { if (into === 'f') f += x; else if (into === 'v') v += x; else if (into === 't') t += x },
      close(n) { if (n === 'c') cell(); else if (n === 'f' || n === 'v' || n === 't') into = null; else if (n === 'rPh') sounds = false },
    })
    if (covered.length) for (const b of covered) lastRow = Math.max(lastRow, b.r2 + 1)

    const merges: Record<string, string> = {}
    for (const m of kids(kid(rest, 'mergeCells'), 'mergeCell')) { const b = readBox(m.at.ref ?? ''); if (b && b.r1 !== null && b.c1 !== null && b.r2! < MAX_ROWS && b.c2! < MAX_COLS) { merges[`${id(b.r1)}_${id(b.c1)}`] = `${id(b.r2!)}_${id(b.c2!)}`; lastRow = Math.max(lastRow, b.r2! + 1); lastCol = Math.max(lastCol, b.c2! + 1) } }

    /* Ranges with something attached */
    const range = (ref: string): string | null => { const b = readBox(ref); if (!b) return null; const r = (x: number | null, end: boolean) => (x === null || (end && x >= 1_048_575) ? '*' : id(x)), c = (x: number | null, end: boolean) => (x === null || (end && x >= 16_383) ? '*' : id(x)); return `${b.r1 === null || (b.r1 === 0 && b.r2! >= 1_048_575) ? '*' : r(b.r1, false)}_${b.c1 === null || (b.c1 === 0 && b.c2! >= 16_383) ? '*' : c(b.c1, false)}:${r(b.r2, true)}_${c(b.c2, true)}` }
    const firstRow = (ref: string) => readBox(ref.split(/\s+/)[0])?.r1 ?? 0
    /** A value in a rule: a plain number or text, or a formula. */
    const value = (x: string | undefined, r: number): string | null => {
      if (x === undefined) return null
      const g = x.trim(), q = /^"((?:[^"]|"")*)"$/.exec(g)
      if (/^[-+]?[\d.]+(e[-+]?\d+)?$/i.test(g)) return g
      if (q) return q[1].replace(/""/g, '"')
      const made = take(g, file.name, file.id, r, places, names)
      return 'f' in made ? made.f : null
    }
    const rules: Record<string, CellRule> = {}, OPS: Record<string, RuleTest> = { greaterThan: 'gt', greaterThanOrEqual: 'gte', lessThan: 'lt', lessThanOrEqual: 'lte', equal: 'eq', notEqual: 'ne', between: 'between', notBetween: 'not-between' }
    for (const g of kids(rest, 'conditionalFormatting')) for (const x of kids(g, 'cfRule')) {
      const refs = (g.at.sqref ?? '').split(/\s+/).filter(Boolean), fs = kids(x, 'formula').map(words), r = firstRow(g.at.sqref ?? ''), style = styles.rules[Number(x.at.dxfId ?? -1)] ?? {}, type = x.at.type
      let made: Omit<CellRule, 'range' | 'order'> | null = null
      const test = (k: RuleTest | undefined, a?: string | null, b?: string | null) => { if (k && a !== null && b !== null) made = { kind: 'test', test: k, style, ...(a !== undefined ? { a } : {}), ...(b !== undefined ? { b } : {}) } }
      const palette = (e: El | undefined) => kids(e, 'color').map((c) => styles.color(c))
      if (type === 'cellIs') { const k = OPS[x.at.operator ?? 'equal'], two = k === 'between' || k === 'not-between'; test(k, value(fs[0], r), two ? value(fs[1], r) : undefined) }
      else if (type === 'expression') { const a = value(fs[0], r); test('formula', a === null ? null : a[0] === '=' ? a : `=${a}`) }
      else if (type === 'containsText' || type === 'notContainsText' || type === 'beginsWith' || type === 'endsWith') test(({ containsText: 'contains', notContainsText: 'not-contains', beginsWith: 'starts', endsWith: 'ends' } as const)[type], x.at.text ?? null)
      else if (type === 'containsBlanks') test('empty'); else if (type === 'notContainsBlanks') test('filled'); else if (type === 'duplicateValues') test('duplicate'); else if (type === 'uniqueValues') test('unique')
      else if (type === 'top10' && !yes(x.at.percent)) test(yes(x.at.bottom) ? 'bottom' : 'top', x.at.rank ?? '10')
      else if (type === 'colorScale') { const c = palette(kid(x, 'colorScale')); if (c.length > 1 && c.every(Boolean)) made = { kind: 'scale', colors: c as string[] } }
      else if (type === 'dataBar') { const c = palette(kid(x, 'dataBar')); if (c[0]) made = { kind: 'bar', colors: [c[0]] } }
      if (!made) { lost.rules++; continue }
      for (const ref of refs) { const w = range(ref); if (w) rules[newId()] = { ...(made as Omit<CellRule, 'range' | 'order'>), range: w, order: Number(x.at.priority) || 1 } }
    }
    const checks: Record<string, CellCheck> = {}
    for (const d of kids(kid(rest, 'dataValidations'), 'dataValidation')) {
      const refs = (d.at.sqref ?? '').split(/\s+/).filter(Boolean), r = firstRow(d.at.sqref ?? ''), one = words(kid(d, 'formula1')).trim(), two = words(kid(d, 'formula2')).trim(), kind = ({ whole: 'whole', decimal: 'number', date: 'date', textLength: 'length', custom: 'formula', list: 'list' } as Record<string, CellCheck['kind']>)[d.at.type ?? '']
      if (!kind) { if (d.at.type && d.at.type !== 'none') lost.checks++; continue }
      const help = (d.at.prompt || d.at.error || '').slice(0, 200), c: Omit<CellCheck, 'range'> = { kind, action: yes(d.at.showErrorMessage) && (d.at.errorStyle ?? 'stop') === 'stop' ? 'stop' : 'warn', ...(help ? { help } : {}) }
      let fine = true
      if (kind === 'list') {
        const q = /^"((?:[^"]|"")*)"$/.exec(one)
        if (q) { const o = q[1].replace(/""/g, '"').split(',').map((x) => x.trim()).filter(Boolean); if (o.length === 2 && /^true$/i.test(o[0]) && /^false$/i.test(o[1])) { c.kind = 'checkbox' } else c.options = o }
        else { const x = take(one, file.name, file.id, r, places, names), m = 'f' in x ? /^=\(?@(?:(\w+)!)?\$?([\w-]+|\*),\$?([\w-]+|\*)(?::\$?([\w-]+|\*),\$?([\w-]+|\*))?@\)?$/.exec(x.f) : null; if (m) c.source = `${m[1] && m[1] !== file.id ? `${m[1]}!` : ''}${m[2]}_${m[3]}:${m[4] ?? m[2]}_${m[5] ?? m[3]}`; else fine = false }
      } else if (kind === 'formula') { const a = value(one, r); if (a === null) fine = false; else c.a = a[0] === '=' ? a : `=${a}` }
      else { const k = OPS[d.at.operator ?? 'between'], days = (x: string | null) => (x !== null && kind === 'date' && /^[\d.]+$/.test(x) ? showText(Number(x) + (late ? 1462 : 0), 'yyyy-mm-dd') : x), a = days(value(one, r)), b = k === 'between' || k === 'not-between' ? days(value(two, r)) : undefined; if (a === null || b === null) fine = false; else { c.test = k; c.a = a; if (b !== undefined) c.b = b } }
      if (!fine) { lost.checks++; continue }
      for (const ref of refs) { const w = range(ref); if (w) checks[newId()] = { ...c, range: w } }
    }

    /* Filter. Rows it hides are worked out again here, so they come back when the filter is cleared. */
    const own = kid(rest, 'autoFilter') ?? (tablesOf.get(file.id) ?? []).map((x) => kid(x, 'autoFilter')).find(Boolean), fb = own && readBox(own.at.ref ?? '')
    let filter: SheetDoc['filter'], sifts = false
    if (own && fb && fb.r1 !== null && fb.c1 !== null) {
      const by: Record<string, FilterRule> = {}
      let whole = true
      for (const x of kids(own, 'filterColumn')) {
        const c = id(fb.c1 + Number(x.at.colId ?? 0)), list = kid(x, 'filters'), custom = kids(kid(x, 'customFilters'), 'customFilter')
        if (list && !kid(list, 'dateGroupItem')) by[c] = { values: [...kids(list, 'filter').map((y) => y.at.val ?? ''), ...(yes(list.at.blank) ? [''] : [])] }
        else if (custom.length) {
          const read1 = (y: El): { test: RuleTest; a: string } => { const val = y.at.val ?? '', op = y.at.operator, inner = val.replace(/^\*|\*$/g, ''); return (!op || op === 'equal' || op === 'notEqual') && /[*]/.test(val) ? { test: op === 'notEqual' ? 'not-contains' : val[0] === '*' && val.endsWith('*') ? 'contains' : val[0] === '*' ? 'ends' : 'starts', a: inner } : op === 'notEqual' && val.trim() === '' ? { test: 'filled', a: '' } : { test: OPS[op ?? 'equal'] ?? 'eq', a: val } }
          const a = read1(custom[0]), b = custom[1] && read1(custom[1])
          by[c] = { ...a, ...(b ? { join: yes(kid(x, 'customFilters')!.at.and) ? 'and' : 'or', test2: b.test, a2: b.a } : {}) }
        } else { whole = false; lost.filters++ }
      }
      sifts = whole && Object.keys(by).length > 0
      filter = { range: `${id(fb.r1)}_${id(fb.c1)}:${id(fb.r2!)}_${id(fb.c2!)}`, rules: whole ? by : {} }
    }
    for (const r of hiddenRows) if (!(sifts && fb && Number(r) - 1 > fb.r1! && Number(r) - 1 <= fb.r2!)) rowInfo[`h${r}`] = 1

    /* What stands on the sheet */
    const rels = relOf.get(file.id)!, charts: SheetDoc['charts'] = {}
    for (const l of rels.values()) {
      if (l.type === 'comments' || l.type === 'threadedComment') lost.notes++
      if (l.type !== 'drawing') continue
      const d = read(l.to)
      if (!d) continue
      const got = readCharts(d, links(parts, l.to), read, { sheet: file.id, places, rows: { ...tall, ...rowInfo }, cols: colInfo })
      for (const c of got.charts) charts[newId()] = c
      lost.charts += got.lost; lost.pictures += got.pictures
    }
    lost.links += kids(kid(rest, 'hyperlinks'), 'hyperlink').length
    if (kid(rest, 'sheetProtection')) lost.locks = true

    const view = kids(kid(rest, 'sheetViews'), 'sheetView')[0], pane = kid(view, 'pane'), frozen = pane?.at.state === 'frozen' || pane?.at.state === 'frozenSplit', tab = kid(rest, 'sheetPr', 'tabColor')
    return {
      id: file.id, name: file.name, rows: Math.min(MAX_ROWS, Math.max(1000, lastRow + 50)), cols: Math.min(MAX_COLS, Math.max(26, lastCol + 3)),
      ...(tab && styles.color(tab) ? { color: styles.color(tab) } : {}), ...(file.hidden ? { hidden: true } : {}), ...(view?.at.showGridLines === '0' ? { noGrid: true } : {}),
      ...(frozen ? { freezeRows: Math.min(50, Math.floor(Number(pane!.at.ySplit) || 0)), freezeCols: Math.min(20, Math.floor(Number(pane!.at.xSplit) || 0)) } : {}), ...(filter ? { filter } : {}),
      cells, styles: looks, rowInfo, colInfo, merges, rules, checks, locks: {}, charts,
    }
  })
  /* Choices CANVIO had to put on a sheet of their own go back to where they belong. */
  const extra = sheets.findIndex((s) => s.hidden && s.name === CHOICES)
  if (extra >= 0) {
    const [x] = sheets.splice(extra, 1)
    for (const s of sheets) for (const c of Object.values(s.checks)) {
      const m = c.source?.startsWith(`${x.id}!`) ? /!1_(\d+):(\d+)_/.exec(c.source) : null
      if (m) { delete c.source; c.options = Array.from({ length: Number(m[2]) }, (_, i) => x.cells[`${i + 1}_${m[1]}`]).filter((y) => typeof y === 'string') }
    }
  }
  if (sheets.every((s) => s.hidden)) sheets[0].hidden = false

  /* What did not come along, in words */
  if (lost.why.size) { const n = [...lost.why.values()].reduce((a, b) => a + b, 0), l = [...lost.why.keys()]; warnings.push(`${count(n, 'formula uses', 'formulas use')} something CANVIO does not have (${l.slice(0, 5).join(', ')}${l.length > 5 ? ` and ${l.length - 5} more` : ''}). ${n === 1 ? 'It keeps its' : 'They keep their'} last value and will not update.`) }
  if (lost.array) warnings.push(`${count(lost.array, 'formula fills', 'formulas fill')} several cells at once. Those cells keep their last values and will not update.`)
  if (lost.pictures) warnings.push(`${count(lost.pictures, 'picture or shape was', 'pictures or shapes were')} left out.`)
  if (lost.charts) warnings.push(`${count(lost.charts, 'chart was', 'charts were')} left out, because CANVIO cannot draw ${lost.charts === 1 ? 'it' : 'them'} from one block of cells.`)
  if (lost.pivots) warnings.push(`${count(lost.pivots, 'pivot table keeps', 'pivot tables keep')} the numbers it had, but will not update.`.replace('tables keep the numbers it', 'tables keep the numbers they'))
  if (lost.rules) warnings.push(`${count(lost.rules, 'colour rule was', 'colour rules were')} left out.`)
  if (lost.checks) warnings.push(`${count(lost.checks, 'data rule was', 'data rules were')} left out.`)
  if (lost.filters) warnings.push('A filter was cleared, because CANVIO does not have its kind. All its rows can be seen.')
  if (lost.rich) warnings.push(`${count(lost.rich, 'cell has', 'cells have')} several formats in one text. The text is complete, in one format.`)
  if (lost.links) warnings.push(`${count(lost.links, 'link was', 'links were')} turned into plain text.`)
  if (lost.notes) warnings.push('Comments and notes in the file were left out.')
  if (lost.locks) warnings.push('Sheet protection was left out. You can protect cells again under Protected cells.')
  if (lost.tall) warnings.push(`Cells below row ${MAX_ROWS.toLocaleString('en')} were left out (${lost.tall.toLocaleString('en')} of them).`)
  if (lost.wide) warnings.push(`Cells to the right of column ZZ were left out (${lost.wide.toLocaleString('en')} of them).`)
  if (lost.formats) warnings.push('Some formats of empty cells were left out, because there are very many.')
  if (styles.notes.angle) warnings.push('Text that was stacked letter by letter is shown on one line.')
  if ([...parts.keys()].some((p) => /vbaproject|macrosheets/.test(p))) warnings.push('Macros were left out.')
  return { sheets: cleanSheets(sheets), warnings, expect }
}
