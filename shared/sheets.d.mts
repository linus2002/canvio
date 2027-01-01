import type { PrintSpec } from '../src/types/print'
import type * as Y from 'yjs'
import type { CellContent, SheetDoc } from '../src/types'
import type { SharedMeta } from './pages.mjs'

export const MAX_ROWS: number, MAX_COLS: number, MAX_SHEETS: number, MAX_CELLS: number, MAX_TEXT: number, MAX_FORMULA: number
export type SheetPart = 'cells' | 'styles' | 'rowInfo' | 'colInfo' | 'merges' | 'rules' | 'checks' | 'locks' | 'charts'
export const PARTS: SheetPart[]
export function compareIds(a: string, b: string): number
export function isLineId(v: unknown): boolean
export function isCellKey(k: string): boolean
export function idsBetween(before: string | null, after: string | null, count: number): string[]
export function lineIds(count: number, info?: Record<string, number>): string[]
export interface RangeIds { r1: string; c1: string; r2: string; c2: string }
export function rangeIds(ref: unknown): RangeIds | null
export function meets(range: RangeIds, r: string, c: string): boolean
export function spans(a: RangeIds | null, b: RangeIds | null): boolean
export function cleanCell(v: unknown): CellContent | undefined
export function cleanSheet(s: unknown, i?: number): SheetDoc
export function cleanSheets(list: unknown): SheetDoc[]
export function addSheet(doc: Y.Doc, sheet: SheetDoc, z: string): Y.Map<unknown>
export function sheetOrder(doc: Y.Doc): [string, Y.Map<unknown>][]
export function seedSheets(c: SharedMeta & { sheets: SheetDoc[] }): Y.Doc
export function readSheet(id: string, m: Y.Map<unknown>): SheetDoc
export function readSheets(doc: Y.Doc): SheetDoc[]
export function isSheetDoc(doc: Y.Doc): boolean
export function writeSheets(doc: Y.Doc, next: SheetDoc[], origin?: unknown): void
export function readMeta(doc: Y.Doc): SharedMeta & { print?: PrintSpec }
export function writeMeta(doc: Y.Doc, patch: Partial<SharedMeta>, origin?: unknown): void
