import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Modal, NumberField, Segmented } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { sizeOf } from '@/editor/pages/layout'
import { CATEGORIES, MAX_SIZE, MIN_SIZE, SOCIAL_CATEGORIES, category } from '@/features/templates/categories'
import { fitPages } from '@/features/templates/fit'
import { currentPage, useEditor } from '@/stores/editor'
import { createDesign, patchDesign } from '@/stores/library'
import { toast } from '@/stores/ui'
import { cx } from '@/utils'

export default function ResizeDialog({ onClose, onlyPage = false }: { onClose: () => void; onlyPage?: boolean }) {
  const { base, pages, title, designId } = useEditor(), page = currentPage()!, own = sizeOf(page, base)
  const [one, setOne] = useState(onlyPage && pages.length > 1)
  const [w, setW] = useState(onlyPage ? own.width : base.width)
  const [h, setH] = useState(onlyPage ? own.height : base.height)
  const [cat, setCat] = useState<string | null>(null)
  const go = useNavigate()
  const same = one ? w === own.width && h === own.height : w === base.width && h === base.height && !pages.some((p) => p.size)
  const make = () => Promise.all(pages.map(async (p) => ({ ...(await fitPages([p], sizeOf(p, base), { width: w, height: h }))[0], size: undefined })))
  const apply = async () => {
    if (one) {
      if (page.locked) return toast('Unlock this page before resizing it')
      editor().resizePage((await fitPages([page], own, { width: w, height: h }))[0], { width: w, height: h })
    } else {
      editor().applyPages(await make(), { width: w, height: h })
      if (designId && cat) void patchDesign(designId, { categoryId: cat })
    }
    onClose()
  }
  const copy = async () => {
    const d = await createDesign({ title: `${title}, ${cat ? category(cat).singular.toLowerCase() : `${w} × ${h}`}`, categoryId: cat ?? 'custom', width: w, height: h, pages: structuredClone(await make()) })
    if (!d) return
    onClose()
    toast('Resized copy created', 'success')
    void go(`/design/${d.id}`)
  }
  return (
    <Modal title="Resize" width={600} onClose={onClose} footer={<>{!one && <Button disabled={same} onClick={() => void copy()}>Copy and resize</Button>}<Button variant="primary" disabled={same} onClick={() => void apply()}>{one ? 'Resize this page' : 'Resize this design'}</Button></>}>
      {pages.length > 1 && <div className="mb-4"><Segmented label="What to resize" value={one ? 'page' : 'all'} onChange={(v) => { setOne(v === 'page'); const s = v === 'page' ? own : base; setW(s.width); setH(s.height); setCat(null) }} options={[{ value: 'all', label: 'Whole design' }, { value: 'page', label: `Only page ${pages.indexOf(page) + 1}` }]} /></div>}
      <p className="mb-4 text-sm text-soft">Everything is scaled and centred on the new size. Full-width colour blocks still reach the edges.</p>
      <div className="mb-5 grid max-w-xs grid-cols-2 gap-3"><NumberField label="Width" suffix="px" value={w} min={MIN_SIZE} max={MAX_SIZE} onCommit={(v) => { setW(Math.round(v)); setCat(null) }} /><NumberField label="Height" suffix="px" value={h} min={MIN_SIZE} max={MAX_SIZE} onCommit={(v) => { setH(Math.round(v)); setCat(null) }} /></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[...CATEGORIES.filter((c) => c.id !== 'custom' && c.id !== 'tiktok'), ...SOCIAL_CATEGORIES].map((c) => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setW(c.width); setH(c.height) }} className={cx('rounded-lg border px-3 py-2 text-left', cat === c.id ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}><span className="block text-[13px] font-medium">{c.singular}</span><span className="text-xs text-soft">{c.width} × {c.height}</span></button>)}
      </div>
    </Modal>
  )
}
