import { useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { editor } from '@/editor/canvas/EditorController'
import { EMPTY_QUERY, searchTemplates } from '@/features/templates'
import { category } from '@/features/templates/categories'
import { fitPages } from '@/features/templates/fit'
import type { Template } from '@/features/templates/types'
import { useTemplatePreview } from '@/hooks'
import { useEditor } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { askConfirm } from '@/stores/ui'
import { Segmented } from '@/components/ui'
import { PanelSearch } from './parts'

function Tile({ t, onUse }: { t: Template; onUse: () => void }) {
  const c = category(t.categoryId)
  const { ref, url } = useTemplatePreview(t)
  return (
    <button type="button" aria-label={`Apply ${t.name}`} title={t.name} onClick={onUse} className="mb-2.5 block w-full break-inside-avoid overflow-hidden rounded-lg ring-1 ring-ink/10 transition-shadow hover:shadow-lift">
      <div ref={ref} style={{ aspectRatio: `${c.width}/${c.height}`, background: url ? undefined : `${t.colors[0]}55` }}>{url && <img src={url} alt="" className="size-full" />}</div>
    </button>
  )
}

export default function DesignPanel() {
  const { designId, width, height } = useEditor(useShallow((s) => ({ designId: s.designId, width: s.base.width, height: s.base.height })))
  const design = useLibrary((s) => s.designs.find((d) => d.id === designId))
  const uses = useProfile((s) => s.templateUses)
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<'fit' | 'all'>('fit')
  const list = useMemo(() => {
    const all = searchTemplates({ ...EMPTY_QUERY, text: q }, uses, design ? [design.categoryId] : [])
    if (scope === 'all') return all
    const ratio = width / height
    const near = all.filter((t) => { const c = category(t.categoryId); return t.categoryId === design?.categoryId || Math.abs(Math.log(c.width / c.height / ratio)) < 0.12 })
    return near.length ? near : all
  }, [q, scope, uses, design, width, height])

  const use = async (t: Template) => {
    const { pages } = useEditor.getState()
    const hasWork = pages.some((p) => p.objects.length)
    if (hasWork && !(await askConfirm({ title: `Apply "${t.name}"?`, body: 'It replaces every page of this design. You can undo this.', confirmLabel: 'Apply template' }))) return
    const c = category(t.categoryId)
    editor().applyPages(await fitPages(t.build(), c, { width, height }))
    useProfile.getState().countUse(t.id)
  }
  return (
    <>
      <PanelSearch value={q} onChange={setQ} placeholder="Search templates" />
      <div className="mb-4"><Segmented label="Templates to show" value={scope} onChange={setScope} options={[{ value: 'fit', label: 'This size' }, { value: 'all', label: 'All sizes' }]} /></div>
      {list.length ? <div className="columns-2 gap-2.5">{list.map((t) => <Tile key={t.id} t={t} onUse={() => void use(t)} />)}</div> : <p className="py-8 text-center text-[13px] text-soft">No templates match that search</p>}
    </>
  )
}
