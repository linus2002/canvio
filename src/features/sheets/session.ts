import { createContext, useContext } from 'react'
import * as Y from 'yjs'
import { create, useStore, type StoreApi } from 'zustand'
import { toast } from '@/stores/ui'
import type { SaveStatus } from '@/stores/editor'
import { errorMessage } from '@/utils'
import { Refusal, inside, type Clip } from './commands'
import type { Axis } from './engine/calc'
import type { Box } from './engine/parse'
import type { Model, SheetView } from './model'

/* One open spreadsheet on one screen: what is selected, what is being typed, and how to take it back. */

export interface Cell { r: number; c: number }
export interface Editing {
  sheet: string
  r: number
  c: number
  text: string
  /** Where the cursor is, in the text. */
  at: [number, number]
  /** Typing over a cell lets the arrow keys leave it. After F2 they move the cursor. */
  over: boolean
  in: 'cell' | 'bar'
}
export type Panel = 'chart' | 'rules' | 'checks' | 'locks' | 'find' | 'functions' | 'comments' | 'changes' | 'clean'
export interface SessionState {
  sheet: string
  active: Cell
  /** The last one is the one that grows with Shift. */
  ranges: Box[]
  editing: Editing | null
  zoom: number
  /** Goes up whenever something in the spreadsheet changed. */
  tick: number
  waiting: number
  canUndo: boolean
  canRedo: boolean
  chart: string | null
  panel: Panel | null
  clip: Clip | null
  /** Cells that are marked, such as the hits of a search. */
  found: { sheet: string; r: number; c: number }[]
  status: SaveStatus
  title: string
  /** Which of the suggested functions is picked. -1 hides them. */
  hint: number
  /** Something small that is open over the grid, at a cell or a point. */
  over: { kind: 'list' | 'filter'; r: number; c: number } | { kind: 'menu'; x: number; y: number; on: 'cell' | 'row' | 'col' } | null
}

export class Session {
  readonly store: StoreApi<SessionState>
  readonly undoer: Y.UndoManager
  private offs: (() => void)[] = []
  /** Where the grid shows a cell. Set by the grid. */
  reveal: (r: number, c: number) => void = () => undefined
  /** Puts the keyboard back in the grid. */
  focus: () => void = () => undefined

  constructor(readonly model: Model, readonly readOnly: boolean, title = model.title) {
    const sheet = model.shown[0]?.id ?? model.order[0]
    this.store = create<SessionState>(() => ({ sheet, active: { r: 0, c: 0 }, ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], editing: null, zoom: 1, tick: 0, waiting: model.waiting, canUndo: false, canRedo: false, chart: null, panel: null, clip: null, found: [], status: 'saved', title, hint: 0, over: null }))
    this.undoer = new Y.UndoManager([model.doc.getMap('sheets'), model.doc.getMap('meta')], { trackedOrigins: new Set(['local']), captureTimeout: 0 })
    // Taking something back also goes back to where it happened.
    this.undoer.on('stack-item-added', ({ stackItem }: { stackItem: { meta: Map<unknown, unknown> } }) => { const s = this.get(); if (!stackItem.meta.has('at')) stackItem.meta.set('at', { sheet: s.sheet, active: s.active, ranges: s.ranges }); this.steps() })
    this.undoer.on('stack-item-popped', ({ stackItem }: { stackItem: { meta: Map<unknown, unknown> } }) => {
      const at = stackItem.meta.get('at') as Pick<SessionState, 'sheet' | 'active' | 'ranges'> | undefined
      if (at && model.views.has(at.sheet)) { this.store.setState({ ...at, ranges: at.ranges.map((b) => this.fit(b, at.sheet)), active: this.cell(at.active, at.sheet), chart: null }); this.reveal(at.active.r, at.active.c) }
      this.steps()
    })
    this.offs.push(
      model.on(() => {
        const s = this.get()
        if (!model.views.has(s.sheet) || model.views.get(s.sheet)!.hidden) this.open(model.shown[0]?.id ?? model.order[0])
        if (s.editing && !model.views.has(s.editing.sheet)) this.store.setState({ editing: null })
        const { chart, sheet: now } = this.get(), t = model.title
        this.store.setState({ tick: model.version, waiting: model.waiting, ...(chart && !model.views.get(now)?.charts.has(chart) ? { chart: null } : {}), ...(t ? { title: t } : {}) })
      }),
      model.onMove((id, axis, was, now) => this.moved(id, axis, was, now)),
    )
  }
  destroy(): void { this.offs.forEach((f) => f()); this.undoer.destroy() }
  get = (): SessionState => this.store.getState()
  set = (p: Partial<SessionState>): void => this.store.setState(p)
  get view(): SheetView { return this.model.views.get(this.get().sheet) ?? this.model.shown[0] }
  private steps(): void { this.store.setState({ canUndo: this.undoer.undoStack.length > 0, canRedo: this.undoer.redoStack.length > 0 }) }

  /** Runs something that changes the spreadsheet. Tells people when it cannot be done, and why. */
  run<T>(fn: () => T): T | undefined {
    try { const out = fn(); this.steps(); return out } catch (e) {
      if (!(e instanceof Refusal)) console.error(e)
      toast(e instanceof Refusal ? e.message : errorMessage(e), 'error')
      return undefined
    }
  }
  undo(): void { if (!this.readOnly) this.undoer.undo() }
  redo(): void { if (!this.readOnly) this.undoer.redo() }

  /* Selecting */

  private cell(a: Cell, sheet = this.get().sheet): Cell { const v = this.model.views.get(sheet)!; return { r: Math.max(0, Math.min(v.rowCount - 1, a.r)), c: Math.max(0, Math.min(v.colCount - 1, a.c)) } }
  private fit(b: Box, sheet = this.get().sheet): Box { const a = this.cell({ r: b.r1, c: b.c1 }, sheet), z = this.cell({ r: b.r2, c: b.c2 }, sheet); return { r1: a.r, c1: a.c, r2: Math.max(a.r, z.r), c2: Math.max(a.c, z.c) } }
  open(sheet: string): void {
    if (this.get().sheet === sheet || !this.model.views.has(sheet)) return
    this.spots.set(this.get().sheet, { active: this.get().active, ranges: this.get().ranges })
    const was = this.spots.get(sheet) ?? { active: { r: 0, c: 0 }, ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }] }
    this.set({ sheet, active: this.cell(was.active, sheet), ranges: was.ranges.map((b) => this.fit(b, sheet)), chart: null })
  }
  private spots = new Map<string, Pick<SessionState, 'active' | 'ranges'>>()
  /** Selects one block. `add` keeps the ones there are. */
  select(box: Box, active: Cell = { r: box.r1, c: box.c1 }, add = false): void {
    const whole = this.view.whole(this.fit(box)), a = this.cell(active)
    this.set({ active: a, ranges: add ? [...this.get().ranges, whole] : [whole], chart: null })
  }
  go(r: number, c: number, show = true): void { const a = this.cell({ r, c }), m = this.view.mergeAt(a.r, a.c), at = m ? { r: m.r1, c: m.c1 } : a; this.select({ r1: at.r, c1: at.c, r2: at.r, c2: at.c }, at); if (show) this.reveal(at.r, at.c) }
  /** The current block, which commands for one range work on. */
  get range(): Box { return this.get().ranges.at(-1)! }
  isSelected(r: number, c: number): boolean { return this.get().ranges.some((b) => inside(b, r, c)) }

  private moved(id: string, axis: 'row' | 'col', was: Axis, now: Axis): void {
    const to = (i: number, side: 'next' | 'previous') => { if (i < 0 || i >= was.length) return i; const p = now.pos(was.id(i), side); return p < 0 ? 0 : p }
    const cell = (a: Cell): Cell => (axis === 'row' ? { r: to(a.r, 'next'), c: a.c } : { r: a.r, c: to(a.c, 'next') })
    const box = (b: Box): Box => {
      const n = was.length - 1
      if (axis === 'row') { const r1 = to(b.r1, 'next'); return { ...b, r1, r2: b.r1 === 0 && b.r2 === n ? now.length - 1 : Math.max(r1, to(b.r2, 'previous')) } }
      const c1 = to(b.c1, 'next'); return { ...b, c1, c2: b.c1 === 0 && b.c2 === n ? now.length - 1 : Math.max(c1, to(b.c2, 'previous')) }
    }
    const s = this.get(), p: Partial<SessionState> = {}
    if (s.sheet === id) { p.active = this.cell(cell(s.active), id); p.ranges = s.ranges.map((b) => this.fit(box(b), id)) }
    else { const spot = this.spots.get(id); if (spot) this.spots.set(id, { active: cell(spot.active), ranges: spot.ranges.map(box) }) }
    if (s.editing?.sheet === id) { const at = axis === 'row' ? now.pos(was.id(s.editing.r)) : now.pos(was.id(s.editing.c)); p.editing = at < 0 ? null : { ...s.editing, ...(axis === 'row' ? { r: at } : { c: at }) } }
    if (s.clip?.cut?.sheet === id) p.clip = { ...s.clip, cut: { ...s.clip.cut, box: box(s.clip.cut.box) } }
    else if (s.clip?.shown?.sheet === id) p.clip = { ...s.clip, shown: undefined }
    if (s.found.length) p.found = s.found.filter((h) => h.sheet !== id || (axis === 'row' ? now.pos(was.id(h.r)) : now.pos(was.id(h.c))) >= 0).map((h) => (h.sheet === id ? { ...h, ...cell(h) } : h))
    this.set(p)
  }
}

const Here = createContext<Session | null>(null)
export const SessionProvider = Here.Provider
export const useSession = (): Session => useContext(Here)!
export function useSheet<T>(pick: (s: SessionState) => T): T { return useStore(useSession().store, pick) }
