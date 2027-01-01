import { useMemo } from 'react'
import { useLibrary } from './library'
import { homeOf, useTeam, useWorkspace } from './workspace'
import type { TeamRight } from '@/services/workspace/api'

/** The library as the workspace on screen sees it: your own things, or one team's. */
export function useWork() {
  const lib = useLibrary(), active = useWorkspace((s) => s.active), teams = useWorkspace((s) => s.teams)
  return useMemo(() => {
    const here = <T extends Parameters<typeof homeOf>[0]>(l: T[]): T[] => l.filter((x) => homeOf(x, teams) === active)
    return { designs: here(lib.designs), folders: here(lib.folders), assets: here(lib.assets), assetFolders: here(lib.assetFolders), collections: here(lib.collections), brandKits: here(lib.brandKits), activity: active ? [] : lib.activity }
  }, [lib, active, teams])
}

/** Whether this person may do something in the workspace on screen. The server decides in the end. */
export function useRight(right: TeamRight): boolean {
  const team = useTeam()
  return !team || team.can.includes(right)
}
