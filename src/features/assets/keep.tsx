import { Toggle } from '@/components/ui'
import { classify, importFile } from '@/services/assets'
import { addAssets, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset } from '@/types'
import { errorMessage } from '@/utils'

const typeOf = (name: string) => classify({ name, size: 1 })
/** Zip files and web pages have no place in the library. */
export const canKeep = (name: string): boolean => 'type' in typeOf(name)

/** Puts a finished export in the media library as well, tied to the project it came from. */
export async function keepExport(blob: Blob, name: string, projectId: string): Promise<Asset | undefined> {
  if (!canKeep(name)) return undefined
  try {
    const a = await importFile(new File([blob], name, { type: blob.type }), { source: 'export', projectId }, { same: (hash: string) => useLibrary.getState().assets.find((x) => x.hash === hash && !x.trashedAt) })
    if (!useLibrary.getState().assets.some((x) => x.id === a.id)) addAssets([a])
    return a
  } catch (e) { toast(`Downloaded, but not kept in the library: ${errorMessage(e)}`, 'error'); return undefined }
}

export const KeepToggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => <Toggle label="Keep a copy in the media library" hint="Ready to use in other projects" checked={on} onChange={onChange} />
