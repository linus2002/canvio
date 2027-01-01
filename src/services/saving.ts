import { toast } from '@/stores/ui'
import { storageErrorMessage } from './storage'
import { report } from './problems'

/* What happens when a save does not work: say so once, keep trying, and hold the tab open until it does. */

const WAITS = [3, 8, 20, 60]
const failing = new Map<string, { turns: number; timer: ReturnType<typeof setTimeout> }>()
const warn = (e: BeforeUnloadEvent) => e.preventDefault()

/** `again` saves whatever is newest by then. */
export function saveFailed(id: string, e: unknown, again: () => void): void {
  const was = failing.get(id), turns = (was?.turns ?? 0) + 1
  clearTimeout(was?.timer)
  failing.set(id, { turns, timer: setTimeout(again, WAITS[Math.min(turns, WAITS.length) - 1] * 1000) })
  addEventListener('beforeunload', warn)
  if (was) return
  report('save', e)
  toast(e instanceof DOMException && e.name === 'QuotaExceededError' ? storageErrorMessage(e) : 'This change could not be saved. Keep the tab open; CANVIO keeps trying.', 'error', { label: 'Try now', run: again })
}
export function saveWorked(id: string): void {
  if (stopTrying(id)) toast('Saved. Everything is up to date again.', 'success')
}
/** For when the project is closed. Its last state is in the draft by then. */
export function stopTrying(id: string): boolean {
  const was = failing.get(id)
  if (!was) return false
  clearTimeout(was.timer)
  failing.delete(id)
  if (!failing.size) removeEventListener('beforeunload', warn)
  return true
}
