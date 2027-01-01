/**
 * A dev server that has seen edits serves changed modules under a new address (`?t=…`). Importing the plain
 * address in a test would then load a second copy with its own empty state, so `__mod` finds the copy the app uses.
 */
export const serveLiveModules = (page) => page.addInitScript(() => {
  performance.setResourceTimingBufferSize(5000)
  window.__mod = (path) => {
    const seen = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => new URL(n).pathname === path)
    return import(seen.at(-1) ?? path)
  }
})
