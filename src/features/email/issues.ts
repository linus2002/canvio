import { useEffect, useMemo, useState } from 'react'
import { useLibrary } from '@/stores/library'
import type { EmailDoc } from '@/types'
import { checkEmail, type Issue } from './checks'
import { SAFE } from './html'
import { readLists } from './people'
import { isArt } from './pictures'

/** What is worth knowing about the email, a moment after the last change, so typing stays quick. */
export function useIssues(doc: EmailDoc): Issue[] {
  const [still, setStill] = useState(doc), assets = useLibrary((s) => s.assets), [columns, setColumns] = useState<string[] | null>(null), { id, sheet } = doc.people ?? {}
  useEffect(() => { const t = setTimeout(() => setStill(doc), 350); return () => clearTimeout(t) }, [doc])
  useEffect(() => {
    let live = true
    setColumns(null)
    if (id) void readLists(id).then((l) => { if (live) setColumns(l?.find((x) => x.sheet === sheet)?.columns ?? null) }, () => undefined)
    return () => { live = false }
  }, [id, sheet])
  return useMemo(() => { const ids = new Set(assets.map((a) => a.id)); return checkEmail(still, { has: (x) => isArt(x) || ids.has(x), columns, web: (f) => !(f in SAFE) }) }, [still, assets, columns])
}
