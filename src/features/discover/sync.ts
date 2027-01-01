import { ApiError, api } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { loadSaved, savedNow, useMemory } from './memory'
import { merge, readSaved, type Saved } from './saved'

/* Keeps favourites, lists, recent pieces and searches with the account, so they are there on another computer. */

let running = false, again = false, later: ReturnType<typeof setTimeout> | undefined, sent = ''
/** Somebody else's favourites on a shared computer must not end up in the wrong account. */
const OWNER = 'canvio-discover-account'

async function round(): Promise<void> {
  const me = useWorkspace.getState().me
  if (!me) return
  if (running) { again = true; return }
  running = true
  try {
    await loadSaved
    for (let turn = 0; turn < 3; turn++) {
      const there = await api<{ data: unknown; at: number }>('GET', '/me/library'), mine = localStorage.getItem(OWNER)
      // What was here before belongs to the first account that signs in. A second account starts with its own.
      const both = mine && mine !== me.id ? readSaved(there.data) : merge(savedNow(), readSaved(there.data)), text = JSON.stringify(both)
      if (useWorkspace.getState().me?.id !== me.id) return
      useMemory.setState(both)
      localStorage.setItem(OWNER, me.id)
      sent = text
      if (there.data && JSON.stringify(readSaved(there.data)) === text) return
      try { await api('PUT', '/me/library', { data: both, at: there.at }); return } catch (e) { if (!(e instanceof ApiError && e.code === 'newer')) return }
    }
  } catch { /* Without a connection everything is still saved here. The next change tries again. */ } finally { running = false; if (again) { again = false; soon() } }
}
const soon = (wait = 2500) => { clearTimeout(later); later = setTimeout(() => void round(), wait) }

let on = false
export function keepInSync(): void {
  if (on) return
  on = true
  useWorkspace.subscribe((s, was) => { if (s.me?.id !== was.me?.id && s.me) soon(0) })
  const parts = (s: Saved) => [s.searches, s.favourites, s.lists, s.recent] as const
  useMemory.subscribe((s, was) => { if (parts(s).some((p, i) => p !== parts(was)[i]) && JSON.stringify(savedNow()) !== sent) soon() })
  soon(0)
}
