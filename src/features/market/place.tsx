import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useOnline } from '@/features/online/parts'
import { useWorkspace } from '@/stores/workspace'
import type { MyPlace } from './types'

/* Who somebody is in the marketplace: a visitor, a maker, a reviewer or an administrator. */

const Ctx = createContext<{ place: MyPlace | undefined; reload: () => void }>({ place: undefined, reload: () => undefined })
export const useMyPlace = () => useContext(Ctx)
export function MyPlaceProvider({ children }: { children: ReactNode }) {
  const me = useWorkspace((s) => s.me?.id), { data, reload } = useOnline<MyPlace>(me ? '/market/me' : null)
  const value = useMemo(() => ({ place: data, reload }), [data, reload])
  return <Ctx value={value}>{children}</Ctx>
}
