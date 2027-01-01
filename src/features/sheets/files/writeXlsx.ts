import { strToU8, zipSync } from 'fflate'
import type { BorderKind, CellCheck, CellStyle, RuleTest, SheetChart } from '@/types'
import { decode, boxName, cellName, colName, quoteName, type Box, type Places } from '../engine/parse'
import { isError, readDate, readInput, type Value } from '../engine/values'
import { COL, FONT, ROW, SIZE, type Model, type SheetView } from '../model'
import { PALETTE, heads } from '../plot'
import { forExcel } from './formulas'
import { INK } from './readStyles'
import { safe } from './xml'

/* Writes a workbook that Excel, Google Sheets and LibreOffice open, with formulas, formats, rules and charts as such. */

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org', OFFICE = `${NS}/officeDocument/2006/relationships`
const argb = (c: string): string => { const m = /^#?([0-9a-f]{6})/i.exec(c); return `FF${(m?.[1] ?? '000000').toUpperCase()}` }
const EDGE: Record<BorderKind, string> = { thin: 'thin', medium: 'medium', thick: 'thick', dashed: 'dashed', dotted: 'dotted', double: 'double' }
class List { private at = new Map<string, number>(); items: string[] = []; add(x: string): number { const i = this.at.get(x); if (i !== undefined) return i; this.at.set(x, this.items.length); this.items.push(x); return this.items.length - 1 } }

class Styles {
  fonts = new List(); fills = new List(); borders = new List(); xfs = new List(); dxfs = new List(); formats = new Map<string, number>(); private known = new Map<string, number>()
  constructor() {
    // Excel measures column widths in digits of the first font, so that one has to be a font every computer has.
    this.fonts.add('<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'); this.fills.add('<fill><patternFill patternType="none"/></fill>'); this.fills.add('<fill><patternFill patternType="gray125"/></fill>')
    this.borders.add('<border><left/><right/><top/><bottom/><diagonal/></border>'); this.xfs.add('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>')
  }
  of(s: CellStyle): number {
    const key = JSON.stringify(s), had = this.known.get(key)
    if (had !== undefined) return had
    const font = this.fonts.add(`<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}${s.strike ? '<strike/>' : ''}${s.underline ? '<u/>' : ''}<sz val="${s.size ?? SIZE}"/><color rgb="${argb(s.color ?? INK)}"/><name val="${safe(s.font ?? FONT)}"/></font>`)
    const fill = s.fill && s.fill !== 'none' ? this.fills.add(`<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0
    const side = (n: string, b: CellStyle['top']) => (b ? `<${n} style="${EDGE[b.kind] ?? 'thin'}"><color rgb="${argb(b.color)}"/></${n}>` : `<${n}/>`)
    const border = this.borders.add(`<border>${side('left', s.left)}${side('right', s.right)}${side('top', s.top)}${side('bottom', s.bottom)}<diagonal/></border>`)
    let nf = 0
    if (s.nf && s.nf !== 'General') { nf = this.formats.get(s.nf) ?? 164 + this.formats.size; this.formats.set(s.nf, nf) }
    const turn = s.angle ? (s.angle < 0 ? 90 - s.angle : s.angle) : 0
    const align = `${s.align ? ` horizontal="${s.align}"` : ''}${s.valign && s.valign !== 'bottom' ? ` vertical="${s.valign === 'middle' ? 'center' : 'top'}"` : ''}${s.wrap ? ' wrapText="1"' : ''}${turn ? ` textRotation="${turn}"` : ''}`
    const i = this.xfs.add(`<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1"${nf ? ' applyNumberFormat="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${align ? ` applyAlignment="1"><alignment${align}/></xf>` : '/>'}`)
    this.known.set(key, i)
    return i
  }
  xml(): string {
    const l = (tag: string, x: List) => `<${tag} count="${x.items.length}">${x.items.join('')}</${tag}>`, f = [...this.formats]
    return `${HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">${f.length ? `<numFmts count="${f.length}">${f.map(([c, i]) => `<numFmt numFmtId="${i}" formatCode="${safe(c)}"/>`).join('')}</numFmts>` : ''}${l('fonts', this.fonts)}${l('fills', this.fills)}${l('borders', this.borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${l('cellXfs', this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${l('dxfs', this.dxfs)}</styleSheet>`
  }
}

/** Names Excel accepts: 31 characters at most, and no two alike. */
export function excelNames(views: { id: string; name: string }[]): Map<string, string> {
  const used = new Set<string>(), out = new Map<string, string>()
  for (const v of views) {
    const base = v.name.replace(/^'+|'+$/g, '').trim() || 'Sheet'
    let n = /^history$/i.test(base) ? 'History sheet' : [...base].slice(0, 31).join('').slice(0, 31).trim()
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 31 - String(i).length - 3).trim()} (${i})`
    used.add(n.toLowerCase()); out.set(v.id, n)
  }
  return out
}
/** A hidden sheet that only holds choices Excel cannot keep in the check itself. The reader puts them back. */
export const CHOICES = 'CANVIO choices'
const OPS: Partial<Record<RuleTest, string>> = { gt: 'greaterThan', gte: 'greaterThanOrEqual', lt: 'lessThan', lte: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual', between: 'between', 'not-between': 'notBetween', before: 'lessThan', after: 'greaterThan' }
// eslint-disable-next-line no-control-regex
const text = (t: string) => safe(t.replace(/_x[0-9A-Fa-f]{4}_/g, (m) => `_x005F${m}`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''))
const spaced = (t: string) => (/^\s|\s$|\n|\s\s/.test(t) ? ' xml:space="preserve"' : '')

export function writeXlsx(m: Model, title: string): { bytes: Uint8Array; notes: string[] } {
  const views = m.order.map((id) => m.views.get(id)!), names = excelNames(views), files: Record<string, Uint8Array> = {}, notes: string[] = [], st = new Styles(), strings = new List(), plain = st.of({})
  let uses = 0, charts = 0, drawings = 0
  const put = (p: string, x: string) => { files[p] = strToU8(x) }
  const book: Places = { sheetId: (n) => m.book.sheetId(n), sheetName: (id) => names.get(id), lineId: (s, a, i) => m.book.lineId(s, a, i), lineAt: (s, a, i, side) => m.book.lineAt(s, a, i, side) }
  const formula = (f: string, v: SheetView) => forExcel(decode(f, v.id, book))
  const lists: string[][] = [], listName = quoteName(CHOICES)
  const defined: string[] = []
  if (views.some((v) => names.get(v.id) !== v.name)) notes.push('Excel allows 31 characters in the name of a sheet, so longer names were shortened.')
  if (views.some((v) => v.locks.size)) notes.push('Protection stays in CANVIO. In the file every cell can be changed.')

  views.forEach((v, n) => {
    const used = v.calc.used(), rows = new Map<number, Map<number, { raw?: string; v: Value }>>()
    const row = (r: number) => { let x = rows.get(r); if (!x) rows.set(r, (x = new Map())); return x }
    for (const [cid, col] of v.calc.columns) { const c = v.calc.cols.pos(cid); if (c >= 0) for (const [rid, cell] of col) { const r = v.calc.rows.pos(rid); if (r >= 0) row(r).set(c, { raw: cell.formula ?? undefined, v: cell.value }) } }
    const rowLooks = new Map<number, CellStyle>()
    for (const [k, s] of v.styles) { const i = k.indexOf('_'); if (i === 0) continue; const r = v.calc.rows.pos(k.slice(0, i)); if (r < 0) continue; if (i === k.length - 1) { rowLooks.set(r, s); row(r); continue } const c = v.calc.cols.pos(k.slice(i + 1)); if (c >= 0 && !row(r).has(c)) row(r).set(c, { v: null }) }
    for (let r = 0; r < v.rowCount; r++) { const id = v.rowId(r); if (v.calc.rows.info[`s${id}`] || v.calc.rows.info[`h${id}`] || v.sifted.has(id)) row(r) }
    for (let r = 0; r <= used.r; r++) if (v.rows.size(r) > ROW) row(r)

    const data = [...rows].sort((a, b) => a[0] - b[0]).map(([r, cells]) => {
      const id = v.rowId(r), info = v.calc.rows.info, own = info[`s${id}`], hide = info[`h${id}`] || v.sifted.has(id), high = own ?? (hide ? 0 : v.rows.size(r)), look = rowLooks.get(r)
      const body = [...cells].sort((a, b) => a[0] - b[0]).map(([c, x]) => {
        const s = st.of(v.styleAt(r, c)), at = `<c r="${cellName(r, c)}"${s ? ` s="${s}"` : ''}`, f = x.raw ? `<f>${text(formula(x.raw, v))}</f>` : ''
        if (x.v === null) return f ? `${at}>${f}</c>` : `${at}/>`
        if (isError(x.v)) { const code = /CIRC|ERROR/.test(x.v.code) ? '#VALUE!' : x.v.code; return `${at} t="e">${f}<v>${code}</v></c>` }
        if (typeof x.v === 'boolean') return `${at} t="b">${f}<v>${x.v ? 1 : 0}</v></c>`
        if (typeof x.v === 'number') return `${at}>${f}<v>${x.v}</v></c>`
        if (f) return `${at} t="str">${f}<v>${text(x.v)}</v></c>`
        uses++
        return `${at} t="s"><v>${strings.add(`<si><t${spaced(x.v)}>${text(x.v)}</t></si>`)}</v></c>`
      }).join('')
      return `<row r="${r + 1}"${look ? ` s="${st.of(look)}" customFormat="1"` : ''}${high && high !== ROW ? ` ht="${Math.min(409, high * 0.75)}"` : ''}${own ? ' customHeight="1"' : ''}${hide ? ' hidden="1"' : ''}>${body}</row>`
    }).join('')

    const cols: string[] = []
    for (let c = 0; c < v.colCount;) {
      const one = (i: number) => { const id = v.colId(i), info = v.calc.cols.info; return `width="${(((info[`s${id}`] ?? 100) - 5) / 7).toFixed(4)}" customWidth="1"${v.styles.has(`_${id}`) ? ` style="${st.of(v.styles.get(`_${id}`)!)}"` : ` style="${plain}"`}${info[`h${id}`] ? ' hidden="1"' : ''}` }, a = one(c)
      let z = c
      while (z + 1 < v.colCount && one(z + 1) === a) z++
      cols.push(`<col min="${c + 1}" max="${z + 1}" ${a}/>`); c = z + 1
    }

    /* Rules, checks and the filter */
    const first = (b: Box) => cellName(b.r1, b.c1), literal = (a: string | undefined): string | null => { if (a === undefined || a === '') return null; if (a[0] === '=') return formula(a, v); const x = readInput(a).v; return typeof x === 'number' ? String(x) : typeof x === 'boolean' ? String(x).toUpperCase() : `"${a.replace(/"/g, '""')}"` }
    let missed = 0
    const rules = v.placed(v.rules).sort((a, b) => a.v.order - b.v.order).map(({ at, v: r }, i) => {
      const open = `<conditionalFormatting sqref="${boxName(at)}"><cfRule`, end = '</cfRule></conditionalFormatting>', cell = first(at), order = `priority="${i + 1}"`
      if (r.kind === 'scale') { const c = r.colors!; return `${open} type="colorScale" ${order}><colorScale><cfvo type="min"/>${c.length > 2 ? '<cfvo type="percentile" val="50"/>' : ''}<cfvo type="max"/>${c.map((x) => `<color rgb="${argb(x)}"/>`).join('')}</colorScale>${end}` }
      if (r.kind === 'bar') return `${open} type="dataBar" ${order}><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${argb(r.colors![0])}"/></dataBar>${end}`
      const s = r.style ?? {}, dxf = st.dxfs.add(`<dxf>${s.bold || s.italic || s.underline || s.strike || s.color ? `<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}${s.strike ? '<strike/>' : ''}${s.underline ? '<u/>' : ''}${s.color ? `<color rgb="${argb(s.color)}"/>` : ''}</font>` : ''}${s.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fill)}"/><bgColor rgb="${argb(s.fill)}"/></patternFill></fill>` : ''}</dxf>`)
      const make = (type: string, extra: string, ...f: string[]) => `${open} type="${type}" dxfId="${dxf}" ${order}${extra}>${f.map((x) => `<formula>${text(x)}</formula>`).join('')}${end}`, q = literal(r.a), q2 = literal(r.b), said = r.a ?? '', str = `"${said.replace(/"/g, '""')}"`
      switch (r.test) {
        case 'formula': return make('expression', '', formula(said[0] === '=' ? said : `=${said}`, v))
        case 'contains': return said[0] === '=' ? make('expression', '', `ISNUMBER(SEARCH(${q},${cell}))`) : make('containsText', ` operator="containsText" text="${text(said)}"`, `NOT(ISERROR(SEARCH(${str},${cell})))`)
        case 'not-contains': return said[0] === '=' ? make('expression', '', `ISERROR(SEARCH(${q},${cell}))`) : make('notContainsText', ` operator="notContains" text="${text(said)}"`, `ISERROR(SEARCH(${str},${cell}))`)
        case 'starts': return said[0] === '=' ? make('expression', '', `LEFT(${cell},LEN(${q}))=${q}`) : make('beginsWith', ` operator="beginsWith" text="${text(said)}"`, `LEFT(${cell},${said.length})=${str}`)
        case 'ends': return said[0] === '=' ? make('expression', '', `RIGHT(${cell},LEN(${q}))=${q}`) : make('endsWith', ` operator="endsWith" text="${text(said)}"`, `RIGHT(${cell},${said.length})=${str}`)
        case 'empty': return make('containsBlanks', '', `LEN(TRIM(${cell}))=0`)
        case 'filled': return make('notContainsBlanks', '', `LEN(TRIM(${cell}))>0`)
        case 'duplicate': return make('duplicateValues', ''); case 'unique': return make('uniqueValues', '')
        case 'top': case 'bottom': return make('top10', `${r.test === 'bottom' ? ' bottom="1"' : ''} rank="${Math.max(1, Math.min(1000, Math.round(Number(said)) || 10))}"`)
        default: { const op = OPS[r.test ?? 'eq'], two = r.test === 'between' || r.test === 'not-between'; if (!op || q === null || (two && q2 === null)) { missed++; return '' } return make('cellIs', ` operator="${op}"`, q, ...(two ? [q2!] : [])) }
      }
    }).join('')
    if (missed) notes.push(missed === 1 ? 'One colour rule could not be put in the file.' : `${missed} colour rules could not be put in the file.`)
    const check = (k: CellCheck): string | null => {
      const help = k.help ? ` showInputMessage="1" prompt="${text(k.help)}"` : '', base = ` allowBlank="1" showErrorMessage="${k.action === 'stop' ? 1 : 0}"${help}`, day = (a: string | undefined) => { const d = a && a[0] !== '=' ? readDate(a) : null; return d ? String(d.v) : literal(a) }
      if (k.kind === 'checkbox') return ` type="list"${base}><formula1>"TRUE,FALSE"</formula1>`
      if (k.kind === 'list') {
        if (k.source) { const [id, ref] = k.source.includes('!') ? k.source.split('!') : [v.id, k.source], on = m.views.get(id), at = on?.place(ref); return on && at ? ` type="list"${base}><formula1>${on === v ? '' : `${text(quoteName(names.get(id)!))}!`}$${colName(at.c1)}$${at.r1 + 1}:$${colName(at.c2)}$${at.r2 + 1}</formula1>` : null }
        const o = k.options ?? [], line = o.join(',')
        if (!o.length) return null
        // Excel splits typed choices at commas and stops at 255 characters. Such lists go on a hidden sheet.
        if (line.length <= 250 && !o.some((x) => /[,"]/.test(x) || x !== x.trim())) return ` type="list"${base}><formula1>"${text(line)}"</formula1>`
        const at = lists.push(o) - 1
        return ` type="list"${base}><formula1>${text(listName)}!$${colName(at)}$1:$${colName(at)}$${o.length}</formula1>`
      }
      if (k.kind === 'formula') return k.a ? ` type="custom"${base}><formula1>${text(formula(k.a, v))}</formula1>` : null
      const op = k.test ? OPS[k.test] : 'greaterThan', a = !k.test ? (k.kind === 'length' ? '-1' : k.kind === 'date' ? '-1' : '-9.9E+307') : k.kind === 'date' ? day(k.a) : literal(k.a), b = k.test === 'between' || k.test === 'not-between' ? (k.kind === 'date' ? day(k.b) : literal(k.b)) : undefined
      return op && a !== null && b !== null ? ` type="${{ number: 'decimal', whole: 'whole', date: 'date', length: 'textLength' }[k.kind]}" operator="${op}"${base}><formula1>${text(a)}</formula1>${b === undefined ? '' : `<formula2>${text(b)}</formula2>`}` : null
    }
    const checks = v.placed(v.checks).flatMap(({ at, v: k }) => { const x = check(k); return x ? [`<dataValidation sqref="${boxName(at)}"${x}</dataValidation>`] : [] })
    let filter = ''
    const fb = v.filter && v.place(v.filter.range)
    if (fb) {
      const one = (t: RuleTest, a = '', b = ''): string[] | null => { const n2 = (x: string) => { const y = readInput(x).v; return typeof y === 'number' ? String(y) : x }, c = (op: string, val: string) => `<customFilter${op === 'equal' ? '' : ` operator="${op}"`} val="${text(val)}"/>`; return t === 'contains' ? [c('equal', `*${a}*`)] : t === 'not-contains' ? [c('notEqual', `*${a}*`)] : t === 'starts' ? [c('equal', `${a}*`)] : t === 'ends' ? [c('equal', `*${a}`)] : t === 'filled' ? [c('notEqual', ' ')] : t === 'between' ? [c('greaterThanOrEqual', n2(a)), c('lessThanOrEqual', n2(b))] : OPS[t] && t !== 'not-between' ? [c(OPS[t]!, n2(a))] : null }
      const parts2 = Object.entries(v.filter!.rules).flatMap(([cid, r]) => {
        const c = v.calc.cols.pos(cid) - fb.c1
        if (c < 0) return []
        if (r.values) return [`<filterColumn colId="${c}"><filters${r.values.includes('') ? ' blank="1"' : ''}>${r.values.filter(Boolean).map((x) => `<filter val="${text(x)}"/>`).join('')}</filters></filterColumn>`]
        if (r.test === 'empty') return [`<filterColumn colId="${c}"><filters blank="1"/></filterColumn>`]
        const a = r.test ? one(r.test, r.a, r.b) : null, b = r.test2 ? one(r.test2, r.a2, r.b2) : []
        return a && b && a.length + b.length <= 2 ? [`<filterColumn colId="${c}"><customFilters${r.join === 'or' || (a.length + b.length < 2) ? '' : ' and="1"'}>${[...a, ...b].join('')}</customFilters></filterColumn>`] : []
      })
      filter = `<autoFilter ref="${boxName(fb)}">${parts2.join('')}</autoFilter>`
      defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${n}" hidden="1">${text(quoteName(names.get(v.id)!))}!$${colName(fb.c1)}$${fb.r1 + 1}:$${colName(fb.c2)}$${fb.r2 + 1}</definedName>`)
    }
    const merges = [...v.merges].flatMap(([a, b]) => { const at = v.place(`${a}:${b}`); return at && (at.r1 !== at.r2 || at.c1 !== at.c2) ? [`<mergeCell ref="${boxName(at)}"/>`] : [] })

    /* Charts */
    const anchors: string[] = [], rel: string[] = []
    for (const c of v.charts.values()) {
      const x = chartXml(v, c, names)
      if (!x) continue
      charts++; put(`xl/charts/chart${charts}.xml`, x)
      // A chart may stand past the last line of the sheet. Excel's own lines go on from there.
      const on = (px: number, l: SheetView['rows'], size: number): [number, number] => { if (px >= l.end) { const n = Math.floor((px - l.end) / size); return [l.length + n, px - l.end - n * size] } const i = Math.min(l.length - 1, l.at(px)); return [i, Math.max(0, px - l.start[i])] }
      const spot = (px: number, py: number) => { const [cc, x] = on(px, v.cols, COL), [r, y] = on(py, v.rows, ROW); return `<xdr:col>${cc}</xdr:col><xdr:colOff>${Math.round(x * 9525)}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${Math.round(y * 9525)}</xdr:rowOff>` }
      rel.push(`<Relationship Id="rId${rel.length + 1}" Type="${OFFICE}/chart" Target="../charts/chart${charts}.xml"/>`)
      anchors.push(`<xdr:twoCellAnchor><xdr:from>${spot(c.x, c.y)}</xdr:from><xdr:to>${spot(c.x + c.w, c.y + c.h)}</xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${rel.length + 1}" name="Chart ${rel.length}"${c.title ? ` descr="${text(c.title)}"` : ''}/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS}/drawingml/2006/chart"><c:chart xmlns:c="${NS}/drawingml/2006/chart" r:id="rId${rel.length}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`)
    }
    let drawing = ''
    if (anchors.length) {
      drawings++
      put(`xl/drawings/drawing${drawings}.xml`, `${HEAD}<xdr:wsDr xmlns:xdr="${NS}/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS}/drawingml/2006/main" xmlns:r="${OFFICE}">${anchors.join('')}</xdr:wsDr>`)
      put(`xl/drawings/_rels/drawing${drawings}.xml.rels`, `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${rel.join('')}</Relationships>`)
      put(`xl/worksheets/_rels/sheet${n + 1}.xml.rels`, `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/drawing" Target="../drawings/drawing${drawings}.xml"/></Relationships>`)
      drawing = '<drawing r:id="rId1"/>'
    }
    const { freezeRows: fr, freezeCols: fc } = v, corner = cellName(fr, fc), side = fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight', wide = v.cols.start[Math.min(v.colCount, Math.max(0, used.c) + 1)] > 800
    const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${corner}" activePane="${side}" state="frozen"/><selection pane="${side}" activeCell="${corner}" sqref="${corner}"/>` : ''
    put(`xl/worksheets/sheet${n + 1}.xml`, `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${OFFICE}"><sheetPr>${v.color ? `<tabColor rgb="${argb(v.color)}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${boxName({ r1: 0, c1: 0, r2: Math.max(0, used.r), c2: Math.max(0, used.c) })}"/><sheetViews><sheetView workbookViewId="0"${v.noGrid ? ' showGridLines="0"' : ''}${pane ? `>${pane}</sheetView>` : '/>'}</sheetViews><sheetFormatPr defaultColWidth="${((COL - 5) / 7).toFixed(4)}" defaultRowHeight="18" customHeight="1"/><cols>${cols.join('')}</cols><sheetData>${data}</sheetData>${filter}${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}${rules}${checks.length ? `<dataValidations count="${checks.length}">${checks.join('')}</dataValidations>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="${wide ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${drawing}</worksheet>`)
  })

  const all = views.map((v) => ({ name: names.get(v.id)!, hidden: v.hidden }))
  if (lists.length) {
    const deep = Math.max(...lists.map((l) => l.length)), name = listName.replace(/^'|'$/g, '')
    put(`xl/worksheets/sheet${all.length + 1}.xml`, `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${Array.from({ length: deep }, (_, r) => `<row r="${r + 1}">${lists.map((l, c) => (l[r] === undefined ? '' : `<c r="${cellName(r, c)}" t="inlineStr"><is><t${spaced(l[r])}>${text(l[r])}</t></is></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`)
    all.push({ name, hidden: true })
  }
  const active = Math.max(0, all.findIndex((s) => !s.hidden)), n = all.length
  put('xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${OFFICE}"><workbookPr/><bookViews><workbookView activeTab="${active}"/></bookViews><sheets>${all.map((s, i) => `<sheet name="${text(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${defined.length ? `<definedNames>${defined.join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  put('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${all.map((_s, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${OFFICE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`)
  put('xl/styles.xml', st.xml())
  put('xl/sharedStrings.xml', `${HEAD}<sst xmlns="${NS}/spreadsheetml/2006/main" count="${uses}" uniqueCount="${strings.items.length}">${strings.items.join('')}</sst>`)
  put('_rels/.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${NS}/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`)
  put('docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="${NS}/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${text(title)}</dc:title><dc:creator>CANVIO</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`)
  const type = 'application/vnd.openxmlformats-officedocument', part = (p: string, t: string) => `<Override PartName="/${p}" ContentType="${t}"/>`
  put('[Content_Types].xml', `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('xl/workbook.xml', `${type}.spreadsheetml.sheet.main+xml`)}${all.map((_s, i) => part(`xl/worksheets/sheet${i + 1}.xml`, `${type}.spreadsheetml.worksheet+xml`)).join('')}${part('xl/styles.xml', `${type}.spreadsheetml.styles+xml`)}${part('xl/sharedStrings.xml', `${type}.spreadsheetml.sharedStrings+xml`)}${Array.from({ length: drawings }, (_, i) => part(`xl/drawings/drawing${i + 1}.xml`, `${type}.drawing+xml`)).join('')}${Array.from({ length: charts }, (_, i) => part(`xl/charts/chart${i + 1}.xml`, `${type}.drawingml.chart+xml`)).join('')}${part('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml')}</Types>`)
  // The list of parts has to come first.
  const { '[Content_Types].xml': types, ...others } = files
  return { bytes: zipSync({ '[Content_Types].xml': types, ...others }, { level: 6 }), notes }
}

/** A chart that Excel draws itself and that follows its cells. */
function chartXml(on: SheetView, c: SheetChart, names: Map<string, string>): string | null {
  const v = (c.sheet && on.model.views.get(c.sheet)) || on, full = v.place(c.range)
  if (!full) return null
  const u = v.calc.used(), at = { ...full, r2: Math.min(full.r2, Math.max(full.r1, u.r)), c2: Math.min(full.c2, Math.max(full.c1, u.c)) }, { headRow, headCol } = heads(v, c), named = c.byRow ? headCol : headRow, scatter = c.kind === 'scatter', labelled = (c.byRow ? headRow : headCol) || scatter
  const [m1, m2, x1, x2] = c.byRow ? [at.c1, at.c2, at.r1, at.r2] : [at.r1, at.r2, at.c1, at.c2], from = m1 + (named ? 1 : 0), cross = x1 + (labelled ? 1 : 0)
  if (from > m2 || cross > x2) return null
  const cell = (i: number, j: number): [number, number] => (c.byRow ? [j, i] : [i, j]), sheet = quoteName(names.get(v.id)!), ref = (i1: number, i2: number, j: number) => { const [r1, k1] = cell(i1, j), [r2, k2] = cell(i2, j), a = `$${colName(k1)}$${r1 + 1}`, b = `$${colName(k2)}$${r2 + 1}`; return text(`${sheet}!${a === b ? a : `${a}:${b}`}`) }
  const nums = (j: number) => { const pts: string[] = []; for (let i = from; i <= m2; i++) { const x = v.value(...cell(i, j)); if (typeof x === 'number') pts.push(`<c:pt idx="${i - from}"><c:v>${x}</c:v></c:pt>`) } const nf = v.styleAt(...cell(from, j)).nf; return `<c:numRef><c:f>${ref(from, m2, j)}</c:f><c:numCache><c:formatCode>${text(nf ?? 'General')}</c:formatCode><c:ptCount val="${m2 - from + 1}"/>${pts.join('')}</c:numCache></c:numRef>` }
  const strs = (i1: number, i2: number, j: number) => { const pts: string[] = []; for (let i = i1; i <= i2; i++) { const t = v.text(...cell(i, j)); if (t) pts.push(`<c:pt idx="${i - i1}"><c:v>${text(t)}</c:v></c:pt>`) } return `<c:strRef><c:f>${ref(i1, i2, j)}</c:f><c:strCache><c:ptCount val="${i2 - i1 + 1}"/>${pts.join('')}</c:strCache></c:strRef>` }
  const color = (i: number) => (c.colors[i] || PALETTE[i % PALETTE.length]).slice(1, 7).toUpperCase(), solid = (h: string) => `<a:solidFill><a:srgbClr val="${h}"/></a:solidFill>`, round = c.kind === 'pie' || c.kind === 'donut'
  const list = Array.from({ length: round ? 1 : x2 - cross + 1 }, (_, i) => cross + i), as = (i: number) => c.as?.[i] ?? (i === list.length - 1 && i > 0 ? 'line' : 'column')
  const labels = c.values ? `<c:dLbls><c:showLegendKey val="0"/><c:showVal val="${round ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${round ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : ''
  const ser = (j: number, i: number, how: 'fill' | 'line' | 'dots' | 'round') => {
    const h = color(i), look = how === 'fill' ? `<c:spPr>${solid(h)}</c:spPr>` : how === 'line' ? `<c:spPr><a:ln w="28575" cap="rnd">${solid(h)}<a:round/></a:ln></c:spPr>` : how === 'dots' ? '<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>' : ''
    const mark = how === 'dots' ? `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${solid(h)}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>` : how === 'line' ? '<c:marker><c:symbol val="none"/></c:marker>' : ''
    const points = how === 'round' ? Array.from({ length: Math.min(200, m2 - from + 1) }, (_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${solid(k < 8 || c.colors[k] ? color(k) : 'A79FB3')}<a:ln w="19050">${solid('FFFFFF')}</a:ln></c:spPr></c:dPt>`).join('') : ''
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${named ? `<c:tx>${strs(m1, m1, j)}</c:tx>` : ''}${look}${how === 'fill' && c.kind !== 'area' ? '<c:invertIfNegative val="0"/>' : ''}${mark}${points}${labels}${scatter ? `<c:xVal>${nums(x1)}</c:xVal><c:yVal>${nums(j)}</c:yVal><c:smooth val="0"/>` : `${labelled ? `<c:cat>${strs(from, m2, x1)}</c:cat>` : ''}<c:val>${nums(j)}</c:val>${how === 'line' && c.kind !== 'radar' ? `<c:smooth val="${c.smooth ? 1 : 0}"/>` : ''}`}</c:ser>`
  }
  const words = (t: string, size: number, bold = false) => `<c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}"/></a:pPr><a:r><a:rPr lang="en" sz="${size}" b="${bold ? 1 : 0}"/><a:t>${text(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`, axes = '<c:axId val="111"/><c:axId val="222"/>'
  const bars = (l: number[], dir: 'col' | 'bar') => `<c:barChart><c:barDir val="${dir}"/><c:grouping val="${c.stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${l.map((i) => ser(list[i], i, 'fill')).join('')}<c:gapWidth val="60"/>${c.stacked ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`
  const lines = (l: number[]) => `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${l.map((i) => ser(list[i], i, 'line')).join('')}<c:marker val="1"/>${axes}</c:lineChart>`, every = list.map((_, i) => i)
  const cols = every.filter((i) => as(i) === 'column'), rest = every.filter((i) => as(i) === 'line')
  const plot = c.kind === 'column' || c.kind === 'bar' ? bars(every, c.kind === 'bar' ? 'bar' : 'col') : c.kind === 'line' ? lines(every) : c.kind === 'combo' ? `${cols.length ? bars(cols, 'col') : ''}${rest.length ? lines(rest) : ''}`
    : c.kind === 'area' ? `<c:areaChart><c:grouping val="${c.stacked ? 'stacked' : 'standard'}"/><c:varyColors val="0"/>${every.map((i) => ser(list[i], i, 'fill')).join('')}${axes}</c:areaChart>`
      : c.kind === 'radar' ? `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${every.map((i) => ser(list[i], i, 'line')).join('')}${axes}</c:radarChart>`
        : scatter ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${every.map((i) => ser(list[i], i, 'dots')).join('')}${axes}</c:scatterChart>`
          : c.kind === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser(list[0], 0, 'round')}<c:firstSliceAng val="0"/></c:pieChart>` : `<c:doughnutChart><c:varyColors val="1"/>${ser(list[0], 0, 'round')}<c:firstSliceAng val="0"/><c:holeSize val="60"/></c:doughnutChart>`
  const thin = `<c:spPr><a:ln w="9525">${solid('E2DCEA')}</a:ln></c:spPr>`, bar = c.kind === 'bar'
  const axis = (kind: 'catAx' | 'valAx', id: number, cross2: number, pos: string, title: string | undefined, value: boolean) => `<c:${kind}><c:axId val="${id}"/><c:scaling><c:orientation val="${bar && !value ? 'maxMin' : 'minMax'}"/>${value && c.max !== undefined ? `<c:max val="${c.max}"/>` : ''}${value && c.min !== undefined ? `<c:min val="${c.min}"/>` : ''}</c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${value ? `<c:majorGridlines>${thin}</c:majorGridlines>` : ''}${title ? `<c:title>${words(title, 1000)}</c:title>` : ''}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="${value ? 'nextTo' : 'low'}"/>${thin}<c:crossAx val="${cross2}"/><c:crosses val="${bar && value ? 'max' : 'autoZero'}"/>${kind === 'catAx' ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>' : `<c:crossBetween val="${scatter || c.kind === 'area' ? 'midCat' : 'between'}"/>`}</c:${kind}>`
  const ax = round ? '' : scatter ? `${axis('valAx', 111, 222, 'b', c.xTitle, false)}${axis('valAx', 222, 111, 'l', c.yTitle, true)}` : `${axis('catAx', 111, 222, bar ? 'l' : 'b', c.xTitle, false)}${axis('valAx', 222, 111, bar ? 'b' : 'l', c.yTitle, true)}`
  const legend = c.legend === 'none' ? '' : `<c:legend><c:legendPos val="${{ top: 't', right: 'r', bottom: 'b' }[c.legend]}"/><c:overlay val="0"/></c:legend>`
  return `${HEAD}<c:chartSpace xmlns:c="${NS}/drawingml/2006/chart" xmlns:a="${NS}/drawingml/2006/main" xmlns:r="${OFFICE}"><c:roundedCorners val="0"/><c:chart>${c.title ? `<c:title>${words(c.title, 1400, true)}</c:title>` : ''}<c:autoTitleDeleted val="${c.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}${ax}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`
}
