import type { NavigateFunction } from 'react-router'
import { createDesign } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { favoriteId, type PlayTemplate } from './templates'

export async function startFromPlay(go: NavigateFunction, t: PlayTemplate): Promise<void> {
  const d = await createDesign({ title: t.name, categoryId: 'interactive', width: t.width, height: t.height, pages: t.build(), play: t.play, extra: { templateId: favoriteId(t) } })
  if (!d) return
  useProfile.getState().countUse(favoriteId(t))
  void go(`/design/${d.id}`)
}
