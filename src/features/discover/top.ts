import { localItems } from './providers/local'
import { lucideItems } from './providers/lucide'
import { someFrom } from './providers/server'
import { inMemory } from './memory'
import { recall, remember } from './feed'
import type { Found, ProviderId } from './types'

/** Turns ids back into pieces, in the same order. One that is gone, or whose library does not answer, is left out. */
export async function piecesOf(ids: string[]): Promise<Found[]> {
  const got = new Map<string, Found>(), by = new Map<ProviderId, string[]>()
  for (const id of ids) {
    const have = recall(id) ?? inMemory(id), from = id.slice(0, id.indexOf(':')) as ProviderId
    if (have) got.set(id, have); else by.set(from, [...(by.get(from) ?? []), id])
  }
  await Promise.all([...by].map(async ([from, list]) => {
    const found = from === 'canvio' ? localItems().filter((f) => list.includes(f.id)) : from === 'lucide' ? (await lucideItems()).filter((f) => list.includes(f.id)) : await someFrom(from, list.map((i) => i.slice(from.length + 1))).catch(() => [])
    for (const f of found) { got.set(f.id, f); remember(f) }
  }))
  return ids.map((i) => got.get(i)).filter((f): f is Found => !!f)
}
