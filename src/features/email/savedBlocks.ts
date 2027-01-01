import { create } from 'zustand'
import { local } from '@/services/storage'
import { askText, toast } from '@/stores/ui'
import type { EmailBlock } from '@/types'
import { uid } from '@/utils'
import { cleanBlock, fresh, nameOf } from './model'

/* Blocks kept for other emails. They stay in this browser; their pictures are files of the library. */

export interface SavedBlock { id: string; name: string; at: number; block: EmailBlock }
const KEY = 'email-blocks'
export const useSavedBlocks = create<{ list: SavedBlock[]; ready: boolean }>(() => ({ list: [], ready: false }))

export async function loadSavedBlocks(): Promise<void> {
  const kept = await local.get<{ id: string; list: SavedBlock[] }>('settings', KEY).catch(() => undefined)
  useSavedBlocks.setState({ ready: true, list: (kept?.list ?? []).flatMap((s) => { const block = cleanBlock(s.block); return block ? [{ id: String(s.id), name: String(s.name).slice(0, 60), at: Number(s.at) || 0, block }] : [] }) })
}
async function keep(list: SavedBlock[]): Promise<void> {
  await local.put('settings', { id: KEY, list })
  useSavedBlocks.setState({ list })
}
export async function saveBlock(b: EmailBlock): Promise<void> {
  const name = (await askText({ title: 'Save this block', label: 'Name', value: nameOf(b), confirmLabel: 'Save' }))?.trim()
  if (!name) return
  await loadSavedBlocks()
  await keep([{ id: uid(), name: name.slice(0, 60), at: Date.now(), block: fresh(b) }, ...useSavedBlocks.getState().list].slice(0, 100))
  toast(`"${name}" is saved. You find it under Blocks in every email.`, 'success')
}
export const dropSaved = (id: string): Promise<void> => keep(useSavedBlocks.getState().list.filter((s) => s.id !== id))
export async function renameSaved(s: SavedBlock): Promise<void> {
  const name = (await askText({ title: 'Rename saved block', label: 'Name', value: s.name, confirmLabel: 'Rename' }))?.trim()
  if (name) await keep(useSavedBlocks.getState().list.map((x) => (x.id === s.id ? { ...x, name: name.slice(0, 60) } : x)))
}
