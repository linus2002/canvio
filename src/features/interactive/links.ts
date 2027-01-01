import type { BlockSpec, Interaction, PageDoc, SerializedObject } from '@/types'

/* Interactions name the pages and elements they are about. Copies get new names, so these follow along. */

/** The block of an element, also when its page has not been opened since it was made from a template. */
export const blockOf = (o: SerializedObject): BlockSpec | undefined => (o.block ?? (o.type === 'Block' ? o.spec : undefined)) as BlockSpec | undefined
const acts = (o: SerializedObject) => o.act as Interaction[] | undefined

/** The same elements, with their interactions about the copies. Names that were not copied stay as they are. */
export function relinkObjects(list: SerializedObject[], ids: Map<string, string>): SerializedObject[] {
  const to = (id: string) => ids.get(id) ?? id
  return list.map((o) => {
    const act = acts(o)?.map((a) => ({ ...a, ...(a.page ? { page: to(a.page) } : {}), ...(a.ids ? { ids: a.ids.map(to) } : {}) }))
    const b = blockOf(o), block = b?.kind === 'question' && b.when ? { ...b, when: { ...b.when, id: to(b.when.id) } } : undefined
    return act || block || o.objects ? { ...o, ...(act ? { act } : {}), ...(block ? { [o.block ? 'block' : 'spec']: block } : {}), ...(o.objects ? { objects: relinkObjects(o.objects, ids) } : {}) } : o
  })
}

/** Pages with names of their own that still lead to each other. */
export function renamePages(pages: PageDoc[], id: () => string): PageDoc[] {
  const ids = new Map(pages.map((p) => [p.id, id()]))
  return pages.map((p) => ({ ...p, id: ids.get(p.id)!, objects: relinkObjects(p.objects, ids) }))
}
