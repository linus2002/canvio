import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { cleanSheets, readSheets, seedSheets } from '@shared/sheets.mjs'
import type { Peer as Person } from '@/stores/editor'
import type { CommentThread, WorkbookDoc } from '@/types'
import type { CellRef } from '@/features/online/compareSheets'
import { FormulaBar } from './FormulaBar'
import { Grid } from './Grid'
import { StatusBar } from './Tabs'
import { colName } from './engine/parse'
import { ensureSheetFonts } from './fonts'
import { Model } from './model'
import { cellName, marksOf, peersOn, placeOf, visit } from './places'
import { Session, SessionProvider, useSession, useSheet } from './session'

const NOBODY: Person[] = [], NONE: CommentThread[] = []

/** What the screen around the viewer can ask of it. */
export interface SheetHandle { readonly sheets: { id: string; name: string }[]; go(sheet: string, cell?: string): void; placeOf(t: CommentThread): string | undefined }

/** A spreadsheet to look through, search and copy from, but not to change. A shared document goes on changing by itself. */
export default function SheetViewer({ sheet, people = NOBODY, threads = NONE, marked, onOpen, onPlace, bare }: {
  sheet: WorkbookDoc | Y.Doc; people?: Person[]; threads?: CommentThread[]
  /** Cells to point out, by their lasting names. */
  marked?: CellRef[]
  /** Told what is open, and again with null when it closes. */
  onOpen?: (h: SheetHandle | null) => void
  /** Told which cell is selected. */
  onPlace?: (at: { sheet: string; id: string; name: string }) => void
  /** Without the line that shows formulas. */
  bare?: boolean
}) {
  const [session, setSession] = useState<Session | null>(null), tell = useRef({ onOpen, onPlace })
  tell.current = { onOpen, onPlace }
  useEffect(() => {
    const doc = sheet instanceof Y.Doc ? sheet : seedSheets({ sheets: cleanSheets(sheet.sheets), title: '', width: 1200, height: 750 })
    const model = new Model(doc), s = new Session(model, true)
    let left = false
    void ensureSheetFonts(sheet instanceof Y.Doc ? { sheets: readSheets(sheet) } : sheet).then(() => { if (!left) model.views.forEach((v) => v.remeasure()) }).catch(() => undefined)
    setSession(s)
    tell.current.onOpen?.({ get sheets() { return model.shown }, go: (id, cell) => visit(s, id, cell), placeOf: (t) => placeOf(s, t) })
    let last = ''
    const look = () => { const { sheet: on, active: a } = s.get(), at = { sheet: on, id: cellName(s, a.r, a.c), name: `${colName(a.c)}${a.r + 1}` }, key = JSON.stringify(at); if (key !== last) { last = key; tell.current.onPlace?.(at) } }
    look()
    const stop = s.store.subscribe(look)
    return () => { left = true; stop(); tell.current.onOpen?.(null); s.destroy(); model.destroy(); if (doc !== sheet) doc.destroy(); setSession(null) }
  }, [sheet])
  useEffect(() => {
    if (!session) return
    session.set({ found: (marked ?? []).flatMap((x) => { const v = session.model.views.get(x.sheet), r = v?.calc.rows.pos(x.row) ?? -1, c = v?.calc.cols.pos(x.col) ?? -1; return v && r >= 0 && c >= 0 ? [{ sheet: x.sheet, r, c }] : [] }) })
  }, [session, marked])
  if (!session) return null
  return <SessionProvider value={session}><Body people={people} threads={threads} bare={bare} /></SessionProvider>
}

function Body({ people, threads, bare }: { people: Person[]; threads: CommentThread[]; bare?: boolean }) {
  const s = useSession(), tick = useSheet((x) => x.tick)
  const peers = useMemo(() => peersOn(s, people), [s, people, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => marksOf(s, threads), [s, threads, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="sheet-viewer" className="flex size-full min-h-0 flex-col overflow-hidden bg-white">
      {!bare && <FormulaBar />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col"><Grid peers={peers} marks={marks} /><StatusBar peers={peers} /></div>
    </div>
  )
}
