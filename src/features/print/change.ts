import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import { toast } from '@/stores/ui'
import type { PrintSpec } from '@/types/print'
import { errorMessage } from '@/utils'
import { cleanPrint } from '../../../shared/print.mjs'
import type { Change } from './setup'

type Make = (pages: ReturnType<typeof useEditor.getState>['pages'], size: { width: number; height: number }, print: PrintSpec) => Promise<Change>
let working = false
/** Changes that touch the pages themselves. Somebody else's edit in the meantime is not overwritten: the work is done again. */
export async function change(make: Make): Promise<boolean> {
  if (working) return false
  working = true
  try {
    editor().flush()
    for (let i = 0; i < 4; i++) {
      const { pages, base } = useEditor.getState(), c = await make(pages, { width: base.width, height: base.height }, base.print!)
      const now = useEditor.getState()
      if (now.pages !== pages || now.base !== base) continue
      editor().setPrint(cleanPrint(c.print), { size: c.size, pages: c.pages })
      return true
    }
    toast('The design is being changed by someone else. Try again in a moment.')
  } catch (e) { toast(errorMessage(e), 'error') } finally { working = false }
  return false
}
