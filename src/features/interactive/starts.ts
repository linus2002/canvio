import type { NavigateFunction } from 'react-router'
import { PLAY_DEFAULTS, cleanPlay } from '@shared/play.mjs'
import { blankPage, createDesign } from '@/stores/library'
import type { PlayKind, PlaySpec } from '@/types'

/** What can be made, each with a size and manners of its own. */
export interface Start { id: string; kind: PlayKind; name: string; hint: string; width: number; height: number; art: string; play: Partial<PlaySpec>; pages?: string[] }
export const STARTS: Start[] = [
  { id: 'show', kind: 'presentation', name: 'Interactive presentation', hint: 'Buttons, popups and side paths', width: 1920, height: 1080, art: 'presentation', play: {} },
  { id: 'info', kind: 'infographic', name: 'Interactive infographic', hint: 'Facts people open by themselves', width: 1080, height: 1920, art: 'infographic', play: { menu: false, progress: 'none' } },
  { id: 'phone', kind: 'presentation', name: 'Story for phones', hint: 'Tall pages to tap through', width: 1080, height: 1920, art: 'instagram-story', play: { menu: false } },
]
export const specOf = (s: Start): PlaySpec => cleanPlay({ ...PLAY_DEFAULTS, ...s.play, kind: s.kind })!

export async function startInteractive(go: NavigateFunction, s: Start): Promise<void> {
  const d = await createDesign({ title: `Untitled ${s.name.toLowerCase()}`, categoryId: 'interactive', width: s.width, height: s.height, pages: [blankPage(1)], play: specOf(s) })
  if (d) void go(`/design/${d.id}`)
}
