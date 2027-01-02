/* A download is made on this computer, so closing the page ends it. This remembers what was asked for, to offer it again. */

const KEY = 'canvio-export', LOCK = 'canvio-export'
export type Asked = Record<string, string | number | boolean>
interface Mark { id: string; settings: Asked }

const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }

/** Call when a download starts. The answer ends it, whichever way it went. */
export function beginExport(id: string, settings: Asked): () => void {
  let free = () => {}
  // Held for as long as this page lives, so another tab can tell a download that is still going on from one that was cut off.
  void navigator.locks?.request(LOCK, () => new Promise<void>((ok) => { free = ok })).catch(() => undefined)
  addEventListener('beforeunload', warn)
  try { localStorage.setItem(KEY, JSON.stringify({ id, settings } satisfies Mark)) } catch { /* Private windows may refuse. */ }
  return () => { free(); removeEventListener('beforeunload', warn); forget() }
}
const forget = () => { try { localStorage.removeItem(KEY) } catch { /* Then there was nothing. */ } }

/** What was being made for this project when the page closed. It is only told once. */
export async function cutOff(id: string): Promise<Asked | null> {
  let m: Mark | null = null
  try { m = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Mark | null } catch { forget() }
  if (!m || m.id !== id || !m.settings || typeof m.settings !== 'object') return null
  const locks = await navigator.locks?.query().catch(() => null)
  if (locks?.held?.some((l) => l.name === LOCK)) return null
  forget()
  return m.settings
}
