import { readCsv } from './csv'
import { readXlsx, type Opened } from './readXlsx'

/* Reads a file away from the screen, so a large one does not hold up the page. */

export interface Job { kind: 'xlsx' | 'csv'; bytes: Uint8Array; name: string; id: string }
export type Answer = { ok: true; opened: Opened } | { ok: false; why: string }

export function readFile(j: Job): Opened {
  if (j.kind === 'xlsx') return readXlsx(j.bytes)
  const { sheet, warnings } = readCsv(j.bytes, j.name, j.id)
  return { sheets: [sheet], warnings, expect: [] }
}
if (typeof document === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<Job>) => {
  let a: Answer
  try { a = { ok: true, opened: readFile(e.data) } } catch (x) { a = { ok: false, why: x instanceof Error ? x.message : String(x) } }
  self.postMessage(a)
}
