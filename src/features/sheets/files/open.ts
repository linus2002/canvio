import { create } from 'zustand'
import { MAX_CELLS, MAX_SHEETS, cleanSheets, seedSheets } from '@shared/sheets.mjs'
import { createDesign } from '@/stores/library'
import { report } from '@/services/problems'
import type { DesignMeta, SheetDoc } from '@/types'
import { formatBytes, uid } from '@/utils'
import { bringSheets } from '../commands'
import { cellName } from '../engine/parse'
import { isError } from '../engine/values'
import { Model } from '../model'
import type { Session } from '../session'
import type { Answer, Job } from './reader'
import type { Expect, Opened } from './readXlsx'

/* Opens spreadsheets from other programs, and says plainly what could not come along. */

export const SHEET_FILES = /\.(xlsx|xlsm|csv|tsv|txt)$/i
const MOST = 60 * 1024 * 1024, WAIT = 90_000

/** What to tell people about a file, shown once its spreadsheet is on screen. */
export const useNotes = create<{ id: string; file: string; list: string[] } | { id: null; file: ''; list: string[] }>(() => ({ id: null, file: '', list: [] }))
export const clearNotes = () => useNotes.setState({ id: null, file: '', list: [] })

const inWorker = (j: Job): Promise<Opened> => new Promise((ok, no) => {
  const w = new Worker(new URL('./reader.ts', import.meta.url), { type: 'module' })
  const end = (fn: () => void) => { clearTimeout(timer); w.terminate(); fn() }, timer = setTimeout(() => end(() => no(new Error('This file takes too long to read. It may be damaged.'))), WAIT)
  w.onmessage = (e: MessageEvent<Answer>) => { const a = e.data; end(() => (a.ok ? ok(a.opened) : no(new Error(a.why)))) }
  w.onerror = (e) => { e.preventDefault(); end(() => no(new Error('This file could not be read. It may be damaged.'))) }
  w.postMessage(j, [j.bytes.buffer as ArrayBuffer])
})

export async function readSheetFile(file: File): Promise<Opened> {
  if (/\.(xls|xlsb|ods|numbers)$/i.test(file.name)) throw new Error('CANVIO opens .xlsx and .csv files. Save this one as .xlsx first.')
  if (!SHEET_FILES.test(file.name)) throw new Error('Pick an .xlsx, .csv or .tsv file.')
  if (file.size > MOST) throw new Error(`This file is ${formatBytes(file.size)}. CANVIO opens spreadsheets up to ${formatBytes(MOST)}.`)
  if (!file.size) throw new Error('This file is empty.')
  const bytes = new Uint8Array(await file.arrayBuffer()), zip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (/\.xls[xm]$/i.test(file.name) && !zip) throw new Error(bytes[0] === 0xd0 && bytes[1] === 0xcf ? 'This workbook has a password or is in the old Excel format. Save it as a normal .xlsx first.' : 'This file is not an Excel workbook.')
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Sheet 1'
  const opened = await inWorker({ kind: zip ? 'xlsx' : 'csv', bytes, name, id: `s${uid().replace(/[^A-Za-z0-9]/g, '')}` })
  opened.warnings.push(...(await differences(opened)))
  return opened
}

const near = (a: number, b: number) => a === b || Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-9 || Math.abs(a - b) < 1e-12
/** Results that move with the clock or by chance never match a saved one. */
const MOVES = /\b(TODAY|NOW|RAND|RANDBETWEEN)\(/
/** Works every formula out and compares it with what the other program had saved. */
export async function differences(o: Pick<Opened, 'sheets' | 'expect'>): Promise<string[]> {
  if (!o.expect.length) return []
  const m = new Model(seedSheets({ title: '', width: 1, height: 1, sheets: o.sheets }))
  try {
    await m.settled()
    const loose = new Set<unknown>(), off: Expect[] = []
    for (const e of o.expect) {
      const v = m.views.get(e.sheet), cell = v?.calc.cell(e.r, e.c)
      if (!v || !cell) continue
      if (MOVES.test(cell.formula ?? '')) loose.add(cell)
      const x = cell.value, same = isError(x) ? x.code === e.v : typeof x === 'number' && typeof e.v === 'number' ? near(x, e.v) : typeof x === 'number' && typeof e.v === 'boolean' ? x === Number(e.v) : (x ?? '') === e.v || (x === null && e.v === 0)
      if (!same) off.push(e)
    }
    // With the clock in the workbook, a difference anywhere may only mean that time has passed.
    if (!off.length || loose.size) return []
    const at = off.slice(0, 3).map((e) => `${m.views.get(e.sheet)!.name} ${cellName(e.r, e.c)}`).join(', ')
    return [`${off.length === 1 ? 'One formula comes' : `${off.length.toLocaleString('en')} formulas come`} to a different result here than the file had saved: ${at}${off.length > 3 ? ' and others' : ''}. Check these before you rely on them.`]
  } catch (e) { report('upload', e); return [] } finally { m.destroy() }
}

export async function spreadsheetFromFile(file: File): Promise<DesignMeta | undefined> {
  const o = await readSheetFile(file)
  const d = await createDesign({ title: file.name.replace(/\.[^.]+$/, '') || 'Spreadsheet', categoryId: 'sheet', width: 1200, height: 750, kind: 'sheet', sheet: { sheets: o.sheets } })
  if (d && o.warnings.length) useNotes.setState({ id: d.id, file: file.name, list: o.warnings })
  return d
}

/** Adds the sheets of a file behind the ones there are. */
export async function addToWorkbook(s: Session, file: File, id: string): Promise<number> {
  const o = await readSheetFile(file), m = s.model
  if (m.order.length + o.sheets.length > MAX_SHEETS) throw new Error(`A spreadsheet can have up to ${MAX_SHEETS} sheets.`)
  let cells = 0
  for (const x of m.book.sheets.values()) for (const c of x.columns.values()) cells += c.size
  for (const x of o.sheets) cells += Object.keys(x.cells).length
  if (cells > MAX_CELLS) throw new Error('Together that is more cells than one spreadsheet can hold. Open the file as a spreadsheet of its own.')
  const list = cleanSheets(o.sheets) as SheetDoc[]
  s.run(() => bringSheets(m, list))
  if (m.views.has(list[0].id)) s.open(list.find((x) => !x.hidden)?.id ?? list[0].id)
  if (o.warnings.length) useNotes.setState({ id, file: file.name, list: o.warnings })
  return list.length
}
