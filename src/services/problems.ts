/**
 * Tells the workspace server that something went wrong in this browser, so whoever runs CANVIO hears
 * of it. Only the kind of page, the message and the place in the code go along: no designs, no names
 * and no addresses of pages. Without a server this does nothing.
 */
type Kind = 'error' | 'screen' | 'save' | 'export' | 'upload' | 'live' | 'slow' | 'recording'
const told = new Map<string, number>()
let on = true, count = 0

/** Texts in quotes can be titles or file names, and addresses can hold keys. */
export const plain = (s: string): string => s.replace(/"[^"\n]{1,200}"/g, '"…"').replace(/\b(?:https?|blob|data):[^\s)]+/g, (u) => /\/(?:assets|src)\/[\w./-]+(?::\d+)*/.exec(u)?.[0] ?? '[address]')

export function report(kind: Kind, e: unknown): void {
  // A browser that lacks something is told so on the screen. That is not a fault of the app.
  if (!on || (e instanceof DOMException && e.name === 'AbortError') || (e instanceof Error && e.message.startsWith('This browser cannot'))) return
  const message = plain(e instanceof Error ? `${e.name}: ${e.message}` : String(e)), last = told.get(kind + message) ?? 0
  // The same thing once a minute at most, and never a flood.
  if (Date.now() - last < 60_000 || count >= 30) return
  told.set(kind + message, Date.now())
  count++
  void fetch('/api/workspace/problems', {
    method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-canvio': '1' },
    body: JSON.stringify({ kind, message: message.slice(0, 500), stack: e instanceof Error ? plain(e.stack ?? '').slice(0, 1500) : '', place: location.pathname }),
  }).then((r) => { if (r.status === 404 || r.status === 405) on = false }, () => undefined)
}

export function watchForProblems(): void {
  addEventListener('error', (e) => { if (e.error) report('error', e.error) })
  addEventListener('unhandledrejection', (e) => report('error', e.reason))
  // A page that stands still for three seconds is something people notice.
  try { new PerformanceObserver((l) => { for (const x of l.getEntries()) if (x.duration > 3000) report('slow', `The page stood still for ${Math.round(x.duration / 1000)} s`) }).observe({ entryTypes: ['longtask'] }) } catch { /* Only Chrome and Edge measure this. */ }
}
