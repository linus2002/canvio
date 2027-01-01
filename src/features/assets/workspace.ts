import { create } from 'zustand'
import type { Point } from 'fabric'
import type { Found } from '@/features/discover/types'
import type { Asset } from '@/types'

/* The link between the library and whatever is open. A studio says what it can take; the library offers just that. */

export interface Workspace {
  /** Shown on the button: "Add to design". */
  label: string
  accepts: (a: Asset) => boolean
  insert: (list: Asset[], at?: { x: number; y: number }) => void | Promise<void>
  /** Set where finds can become editable elements instead of files. */
  found?: (f: Found, at?: Point) => void | Promise<void>
}
interface PickRequest { title: string; accepts?: (a: Asset) => boolean; multiple?: boolean; onPick: (list: Asset[]) => void }
interface State { workspace: Workspace | null; open: boolean; pick: PickRequest | null }
export const useWorkspace = create<State>(() => ({ workspace: null, open: false, pick: null }))

export function joinWorkspace(workspace: Workspace): () => void {
  useWorkspace.setState({ workspace })
  return () => { if (useWorkspace.getState().workspace === workspace) useWorkspace.setState({ workspace: null, open: false }) }
}
export const openLibrary = (): void => useWorkspace.setState({ open: true, pick: null })
/** Lets another part of the app ask for files from the library. */
export const pickAssets = (pick: PickRequest): void => useWorkspace.setState({ open: true, pick })
export const closeLibrary = (): void => useWorkspace.setState({ open: false, pick: null })

/* Dragging files out of the library. Every studio and folder reads the same thing. */

const DRAG = 'application/x-canvio-assets'
export const assetDrag = (ids: string[]) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DRAG, JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'copyMove' },
})
export const hasAssets = (e: { dataTransfer: DataTransfer | null }): boolean => !!e.dataTransfer?.types.includes(DRAG)
export function droppedAssets(e: { dataTransfer: DataTransfer | null }, all: Asset[]): Asset[] {
  const raw = e.dataTransfer?.getData(DRAG)
  if (!raw) return []
  try { const ids = JSON.parse(raw) as string[]; return ids.map((id) => all.find((a) => a.id === id)).filter((a): a is Asset => !!a) } catch { return [] }
}
