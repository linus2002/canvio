/**
 * Browsers may drop database writes that are still running when a tab closes. Unsaved document JSON
 * is therefore also written synchronously on the way out, and read back the next time it is opened.
 * Media is never stored here; documents only point to it.
 */
const key = (id: string) => `canvio-draft-${id}`

export function writeDraft(id: string, value: unknown): void {
  try { localStorage.setItem(key(id), JSON.stringify(value)) } catch { /* Too large for local storage. The database write may still finish. */ }
}
export const clearDraft = (id: string): void => localStorage.removeItem(key(id))
export function readDraft<T>(id: string): T | null {
  try { return JSON.parse(localStorage.getItem(key(id)) ?? 'null') as T | null } catch { return null }
}
