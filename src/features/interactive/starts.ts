import type { NavigateFunction } from 'react-router'
import { PLAY_DEFAULTS, cleanPlay } from '@shared/play.mjs'
import { blankPage, createDesign } from '@/stores/library'
import type { PageDoc, PlayKind, PlaySpec } from '@/types'
import { formPages, lessonPages, quizPages } from './kits'

/** What can be made, each with a size and manners of its own. */
export interface Start { id: string; kind: PlayKind; name: string; hint: string; width: number; height: number; art: string; play: Partial<PlaySpec>; pages?: (size: { width: number; height: number }) => PageDoc[] }
export const STARTS: Start[] = [
  { id: 'show', kind: 'presentation', name: 'Interactive presentation', hint: 'Buttons, popups and side paths', width: 1920, height: 1080, art: 'presentation', play: {} },
  { id: 'info', kind: 'infographic', name: 'Interactive infographic', hint: 'Facts people open by themselves', width: 1080, height: 1920, art: 'infographic', play: { menu: false, progress: 'none' } },
  { id: 'phone', kind: 'presentation', name: 'Story for phones', hint: 'Tall pages to tap through', width: 1080, height: 1920, art: 'instagram-story', play: { menu: false } },
  { id: 'quiz', kind: 'quiz', name: 'Quiz', hint: 'Questions, points and a result', width: 1080, height: 1350, art: 'custom', play: { menu: false, pass: 60 }, pages: quizPages },
  { id: 'form', kind: 'form', name: 'Form', hint: 'Sign-ups, surveys and feedback', width: 1080, height: 1350, art: 'resume', play: { menu: false, gate: true }, pages: formPages },
  { id: 'lesson', kind: 'lesson', name: 'Lesson', hint: 'Read, practise and check yourself', width: 1080, height: 1350, art: 'document', play: {}, pages: lessonPages },
]
export const specOf = (s: Start): PlaySpec => cleanPlay({ ...PLAY_DEFAULTS, ...s.play, kind: s.kind })!

export async function startInteractive(go: NavigateFunction, s: Start): Promise<void> {
  const d = await createDesign({ title: `Untitled ${s.name.toLowerCase()}`, categoryId: 'interactive', width: s.width, height: s.height, pages: s.pages?.(s) ?? [blankPage(1)], play: specOf(s) })
  if (d) void go(`/design/${d.id}`)
}
