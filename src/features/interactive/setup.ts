import { PLAY_DEFAULTS } from '@shared/play.mjs'
import { editor } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import { patchDesign } from '@/stores/library'

/** Lets an ordinary design do things. It keeps its pages, and is found under Interactive from now on. */
export function makeInteractive(): void {
  const { designId, categoryId } = useEditor.getState()
  editor().setPlay({ ...PLAY_DEFAULTS, kind: categoryId === 'infographic' ? 'infographic' : 'presentation' })
  if (designId && categoryId !== 'interactive') { void patchDesign(designId, { categoryId: 'interactive' }); useEditor.setState({ categoryId: 'interactive' }) }
  useEditor.setState({ panel: 'interact', inspector: 'interact' })
}
