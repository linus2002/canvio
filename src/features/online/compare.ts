import { equal } from '@shared/pages.mjs'
import type { PageDoc } from '@/types'

const some = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** What changed from one state of the pages to the next, in words. */
export function compare(was: PageDoc[], now: PageDoc[]): string[] {
  const out: string[] = [], before = new Map(was.map((p) => [p.id, p])), after = new Map(now.map((p) => [p.id, p]))
  const added = now.filter((p) => !before.has(p.id)).length, gone = was.filter((p) => !after.has(p.id)).length
  if (added) out.push(`${some(added, 'page')} added`)
  if (gone) out.push(`${some(gone, 'page')} deleted`)
  for (const [n, p] of now.entries()) {
    const old = before.get(p.id)
    if (!old) continue
    const a = new Map(old.objects.map((o) => [o.id, o])), b = new Map(p.objects.map((o) => [o.id, o]))
    const fresh = p.objects.filter((o) => !a.has(o.id)).length, left = old.objects.filter((o) => !b.has(o.id)).length, changed = p.objects.filter((o) => { const x = a.get(o.id); return x && !equal(x, o) }).length
    const { objects: _a, ...oldRest } = old, { objects: _b, ...rest } = p
    const parts = [fresh && `${some(fresh, 'element')} added`, left && `${some(left, 'element')} deleted`, changed && `${some(changed, 'element')} changed`, !equal(oldRest, rest) && 'page settings changed'].filter(Boolean)
    // Only the order is different.
    if (!fresh && !left && old.objects.some((o, i) => o.id !== p.objects[i]?.id)) parts.push('layers reordered')
    if (parts.length) out.push(`Page ${n + 1}: ${parts.join(', ')}`)
  }
  const kept = (l: PageDoc[], o: Map<string, PageDoc>) => l.filter((p) => o.has(p.id)).map((p) => p.id).join()
  if (kept(was, after) !== kept(now, before)) out.push('Pages reordered')
  return out
}
