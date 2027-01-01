import type { NavigateFunction } from 'react-router'
import { product } from '@/features/print/products'
import { category } from '@/features/templates/categories'
import type { Template } from '@/features/templates/types'
import { openPackage } from '@/services/packageFile'
import { createDesign, duplicateDesign } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { toast, useUi } from '@/stores/ui'
import type { DesignMeta, ProjectKind } from '@/types'
import { errorMessage } from '@/utils'

export const designPath = (d: Pick<DesignMeta, 'id' | 'kind'>): string => `/${d.kind}/${d.id}`

export async function startBlank(go: NavigateFunction, categoryId: string, size?: { width: number; height: number; name?: string; video?: boolean; kind?: ProjectKind }): Promise<void> {
  const c = category(categoryId)
  const d = await createDesign({
    title: `Untitled ${(size?.name ?? c.singular).toLowerCase()}`, categoryId, width: size?.width ?? c.width, height: size?.height ?? c.height, kind: size?.video ? 'video' : size?.kind ?? c.kind ?? 'design',
  })
  useUi.getState().setCreateOpen(false)
  if (d) void go(designPath(d))
}

export async function startFromTemplate(go: NavigateFunction, t: Template): Promise<void> {
  // Something that is printed also gets its size on paper, its bleed and its folds.
  if (product(t.categoryId)) return (await import('@/features/print/setup')).startPrint(go, t.categoryId, undefined, t)
  const c = category(t.categoryId)
  const d = await createDesign({ title: t.name, categoryId: t.categoryId, width: c.width, height: c.height, pages: t.build(), kind: c.kind, extra: { templateId: t.id } })
  if (!d) return
  useProfile.getState().countUse(t.id)
  void go(designPath(d))
}

/** A new project from one of your own templates. The template itself stays as it is. */
export async function startFromOwn(go: NavigateFunction, d: DesignMeta): Promise<void> {
  const made = await duplicateDesign(d.id, d.title, { folderId: null, starred: false })
  if (made) void go(designPath(made))
}

export async function openSharedFile(go: NavigateFunction, file: File): Promise<void> {
  try {
    const d = await openPackage(file)
    if (d) { toast(`Opened "${d.title}"`, 'success'); void go(designPath(d)) }
  } catch (e) { toast(errorMessage(e), 'error') }
}
