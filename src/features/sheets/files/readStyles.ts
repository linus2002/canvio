import type { BorderKind, CellBorder, CellRule, CellStyle } from '@/types'
import { dayOrder } from '../engine/values'
import { FONT, SIZE } from '../model'
import { kid, kids, type El } from './xml'

/* Colours, fonts, borders and number formats of an Excel file. */

const PALETTE = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')
const THEME = 'FFFFFF 000000 E7E6E6 44546A 4472C4 ED7D31 A5A5A5 FFC000 5B9BD5 70AD47 0563C1 954F72'.split(' ')

export function themeColors(theme: El | undefined): string[] {
  const s = kid(theme, 'themeElements', 'clrScheme')
  if (!s) return THEME
  const one = (n: string, or: string) => { const x = kid(s, n)?.kids[0]; return (x?.at.lastClr ?? x?.at.val ?? or).slice(-6) }
  return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map((n, i) => { const c = one(n, THEME[i]); return /^[0-9a-f]{6}$/i.test(c) ? c : THEME[i] })
}
/** Lighter or darker, the way Excel does it: by lightness alone. */
export function tinted(hex: string, tint: number): string {
  if (!tint) return `#${hex.toLowerCase()}`
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo
  let l = (hi + lo) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2, [p, q, t] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x]
  return `#${[p, q, t].map((v) => Math.round(Math.max(0, Math.min(1, v + m)) * 255).toString(16).padStart(2, '0')).join('')}`
}
export type Palette = { theme: string[]; indexed: string[] }
export function colorOf(e: El | undefined, p: Palette): string | undefined {
  if (!e || e.at.auto === '1') return undefined
  const tint = Number(e.at.tint) || 0, hex = e.at.rgb ? e.at.rgb.slice(-6) : e.at.theme !== undefined ? p.theme[Number(e.at.theme)] : e.at.indexed !== undefined ? p.indexed[Number(e.at.indexed)] : undefined
  return hex && /^[0-9a-f]{6}$/i.test(hex) ? tinted(hex, Math.max(-1, Math.min(1, tint))) : undefined
}

const FORMATS: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0;-$#,##0', 6: '$#,##0;[Red]-$#,##0', 7: '$#,##0.00;-$#,##0.00', 8: '$#,##0.00;[Red]-$#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 37: '#,##0;(#,##0)', 38: '#,##0;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 41: '#,##0;(#,##0);"-"', 42: '$#,##0;($#,##0);"-"', 43: '#,##0.00;(#,##0.00);"-"', 44: '$#,##0.00;($#,##0.00);"-"', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' }
const KINDS: Record<string, BorderKind> = { thin: 'thin', medium: 'medium', thick: 'thick', dashed: 'dashed', dotted: 'dotted', double: 'double', hair: 'dotted', mediumDashed: 'dashed', dashDot: 'dashed', mediumDashDot: 'dashed', dashDotDot: 'dashed', mediumDashDotDot: 'dashed', slantDashDot: 'dashed' }
const on = (e: El | undefined) => !!e && e.at.val !== '0' && e.at.val !== 'false' && e.at.val !== 'none'

function fontStyle(f: El | undefined, p: Palette): CellStyle {
  const s: CellStyle = {}, size = Number(kid(f, 'sz')?.at.val), name = (kid(f, 'name') ?? kid(f, 'rFont'))?.at.val, color = colorOf(kid(f, 'color'), p)
  if (on(kid(f, 'b'))) s.bold = true
  if (on(kid(f, 'i'))) s.italic = true
  if (on(kid(f, 'u'))) s.underline = true
  if (on(kid(f, 'strike'))) s.strike = true
  if (size > 0 && size < 410) s.size = size
  if (name) s.font = name.slice(0, 80)
  if (color && color !== '#000000') s.color = color
  return s
}
function fillOf(f: El | undefined, p: Palette, rule = false): string | undefined {
  const x = kid(f, 'patternFill'), g = kid(f, 'gradientFill')
  if (g) return colorOf(kid(kids(g, 'stop')[0], 'color'), p)
  if (!x || x.at.patternType === 'none' || x.at.patternType === 'gray125') return undefined
  // In a colour rule the colour of a plain fill stands in the other place.
  return rule ? colorOf(kid(x, 'bgColor'), p) ?? colorOf(kid(x, 'fgColor'), p) : colorOf(kid(x, 'fgColor'), p)
}

/** The colour CANVIO writes ordinary text in. */
export const INK = '#1b1226'
export interface Styles { cells: CellStyle[]; rules: NonNullable<CellRule['style']>[]; notes: { angle: boolean }; color: (e: El) => string | undefined }
export function readStyles(e: El | undefined, theme: El | undefined): Styles {
  const own = kids(kid(e, 'colors', 'indexedColors'), 'rgbColor').map((x) => (x.at.rgb ?? '').slice(-6)), p: Palette = { theme: themeColors(theme), indexed: PALETTE.map((c, i) => own[i] || c) }, notes = { angle: false }
  const formats = new Map(kids(kid(e, 'numFmts'), 'numFmt').map((x) => [Number(x.at.numFmtId), x.at.formatCode]))
  const fonts = kids(kid(e, 'fonts'), 'font').map((f) => fontStyle(f, p)), fills = kids(kid(e, 'fills'), 'fill').map((f) => fillOf(f, p))
  const borders = kids(kid(e, 'borders'), 'border').map((b) => {
    const out: CellStyle = {}
    for (const side of ['top', 'right', 'bottom', 'left'] as const) { const x = kid(b, side) ?? kid(b, side === 'left' ? 'start' : side === 'right' ? 'end' : side), kind = KINDS[x?.at.style ?? '']; if (kind) out[side] = { kind, color: colorOf(kid(x, 'color'), p) ?? '#000000' } as CellBorder }
    return out
  })
  // Whatever the workbook uses for ordinary text becomes CANVIO's ordinary text.
  const ours = fonts[1]?.font === FONT && fonts[1].size === SIZE && fonts[1].color === INK
  const normal: CellStyle = ours ? {} : fonts[Number(kids(kid(e, 'cellStyleXfs'), 'xf')[0]?.at.fontId ?? 0)] ?? fonts[0] ?? {}
  const cells = kids(kid(e, 'cellXfs'), 'xf').map((x): CellStyle => {
    const f = { ...fonts[Number(x.at.fontId ?? 0)] }, a = kid(x, 'alignment')?.at ?? {}, id = Number(x.at.numFmtId ?? 0), s: CellStyle = { ...f, ...borders[Number(x.at.borderId ?? 0)] }
    if ((f.font === normal.font && !ours) || f.font === FONT) delete s.font
    if ((f.size === normal.size && (f.font === normal.font || !f.font)) || f.size === SIZE) delete s.size
    if (s.color === INK) delete s.color
    const fill = fills[Number(x.at.fillId ?? 0)], nf = formats.get(id) ?? (id === 14 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? (dayOrder() === 'dmy' ? 'dd/mm/yyyy' : 'm/d/yyyy') : id === 22 ? (dayOrder() === 'dmy' ? 'dd/mm/yyyy h:mm' : 'm/d/yyyy h:mm') : FORMATS[id])
    if (fill) s.fill = fill
    if (nf && nf.toLowerCase() !== 'general') s.nf = nf.slice(0, 255)
    const h = a.horizontal
    if (h === 'left' || h === 'justify' || h === 'fill') s.align = 'left'; else if (h === 'center' || h === 'centerContinuous' || h === 'distributed') s.align = 'center'; else if (h === 'right') s.align = 'right'
    if (a.vertical === 'top') s.valign = 'top'; else if (a.vertical === 'center' || a.vertical === 'distributed' || a.vertical === 'justify') s.valign = 'middle'
    if (a.wrapText === '1' || a.wrapText === 'true' || h === 'justify') s.wrap = true
    const turn = Number(a.textRotation) || 0
    if (turn === 255) notes.angle = true; else if (turn) s.angle = turn > 90 ? 90 - turn : turn
    return s
  })
  const rules = kids(kid(e, 'dxfs'), 'dxf').map((d) => { const f = fontStyle(kid(d, 'font'), p), fill = fillOf(kid(d, 'fill'), p, true); return { ...(f.bold ? { bold: true } : {}), ...(f.italic ? { italic: true } : {}), ...(f.underline ? { underline: true } : {}), ...(f.strike ? { strike: true } : {}), ...(f.color ? { color: f.color } : {}), ...(fill ? { fill } : {}) } })
  return { cells, rules, notes, color: (c) => colorOf(c, p) }
}
