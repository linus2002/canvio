import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import { compile } from './compile'
import { sendShow, stampOf, type PlayCard, type Wishes } from './page'

export * from './page'

/* Publishing what is in the design editor. */

export const stampNow = (): string => { const { title, base, pages } = useEditor.getState(); return stampOf({ title, width: base.width, height: base.height, play: base.play, pages }) }

/** Sends the project as it is in the editor. Only pictures and sounds that are new are sent again. */
export async function publish(id: string, settings: Wishes, say: (text: string) => void, signal: AbortSignal): Promise<{ play: PlayCard; missing: string[] }> {
  editor().flush()
  const { pages, title, base } = useEditor.getState(), stamp = stampNow()
  say('Preparing the pages')
  const c = await compile(pages, { title, width: base.width, height: base.height, play: base.play, signal, onProgress: (f) => say(`Preparing the pages, ${Math.round(f * 100)}%`) })
  return { play: await sendShow(id, { show: c.show, files: c.files, settings, stamp, say, signal }), missing: c.missing }
}
