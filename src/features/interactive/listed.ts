import { useEffect, useMemo, useState } from 'react'
import { api } from '@/services/workspace/api'
import { onNews, useWorkspace } from '@/stores/workspace'
import type { Listed } from './page'

/** Which projects have a page, as far as this account can see. */
export function useListed(): Map<string, Listed> {
  const me = useWorkspace((s) => s.me?.id), [list, setList] = useState<Listed[]>([])
  useEffect(() => {
    if (!me) { setList([]); return }
    const load = () => void api<Listed[]>('GET', '/plays').then(setList, () => undefined)
    load()
    return onNews((n) => { if (n.type === 'ready' || (n as { type: string }).type === 'answers') load() })
  }, [me])
  return useMemo(() => new Map(list.map((x) => [x.projectId, x])), [list])
}
