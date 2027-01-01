import { create } from 'zustand'

export type Theme = 'light' | 'dark' | 'system'

/** A short script in index.html reads the same key before anything is drawn, so a dark screen never flashes white first. */
const KEY = 'canvio-theme'
const night = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
const isTheme = (v: unknown): v is Theme => v === 'light' || v === 'dark' || v === 'system'
const stored = (): Theme => { try { const v = localStorage.getItem(KEY); return isTheme(v) ? v : 'light' } catch { return 'light' } }
const darkFor = (t: Theme): boolean => t === 'dark' || (t === 'system' && !!night?.matches)

export const useTheme = create<{ theme: Theme; dark: boolean }>()(() => ({ theme: stored(), dark: darkFor(stored()) }))

const show = (theme: Theme): void => {
  const dark = darkFor(theme)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  useTheme.setState({ theme, dark })
}

export function setTheme(theme: Theme): void {
  try { localStorage.setItem(KEY, theme) } catch { /* Private windows may refuse; the choice then lasts until reload. */ }
  show(theme)
}

/** For colours that are drawn on a canvas, where the stylesheet has no say. */
export const inDark = (): boolean => useTheme.getState().dark

/** Shows the kept choice, and follows the device and other open tabs from then on. */
export function watchTheme(): void {
  show(stored())
  night?.addEventListener('change', () => show(useTheme.getState().theme))
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) show(stored()) })
}
