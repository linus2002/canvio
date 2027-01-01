import type { Interaction, PageDoc, SerializedObject } from '@/types'

/* Interactions name the pages and elements they are about. Copies get new names, so these follow along. */

const acts = (o: SerializedObject) => o.act as Interaction[] | undefined

/** The same elements, with their interactions about the copies. Names that were not copied stay as they are. */
export function relinkObjects(list: SerializedObject[], ids: Map<string, string>): SerializedObject[] {
  const to = (id: string) => ids.get(id) ?? id
  return list.map((o) => {
    const act = acts(o)?.map((a) => ({ ...a, ...(a.page ? { page: to(a.page) } : {}), ...(a.ids ? { ids: a.ids.map(to) } : {}) }))
    return act || o.objects ? { ...o, ...(act ? { act } : {}), ...(o.objects ? { objects: relinkObjects(o.objects, ids) } : {}) } : o
  })
}

/** Pages with names of their own that still lead to each other. */
export function renamePages(pages: PageDoc[], id: () => string): PageDoc[] {
  const ids = new Map(pages.map((p) => [p.id, id()]))
  return pages.map((p) => ({ ...p, id: ids.get(p.id)!, objects: relinkObjects(p.objects, ids) }))
}
