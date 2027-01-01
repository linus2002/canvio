import { useWork } from '@/stores/work'
import { useState } from 'react'
import { placeAssets } from '@/editor/canvas/placeAssets'
import { dragProps } from '@/editor/elements/insert'
import { LibraryButton } from '@/features/assets/Host'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { MediaTile } from '@/features/uploads/MediaGrid'
import { MEDIA_ACCEPT } from '@/services/assets'
import { useEditor } from '@/stores/editor'
import { editor } from '@/editor/canvas/EditorController'
import { PanelSearch } from './parts'
import type { Asset } from '@/types'

export default function UploadsPanel() {
  const [q, setQ] = useState('')
  const assets = useWork().assets.filter((a) => !a.hidden && !a.trashedAt && !['font', 'audio', 'docx', 'icc'].includes(a.type) && a.name.toLowerCase().includes(q.toLowerCase()))
  const selection = useEditor((s) => s.selection)
  const slot = selection?.kind === 'frame' ? 'frame' : selection?.kind === 'image' ? 'image' : null
  const picture = (a: Asset) => a.type === 'image' || a.type === 'svg' || a.type === 'gif'

  const use = (a: Asset) => {
    const target = slot === 'image' && picture(a) ? editor().canvas.getActiveObject() : undefined
    if (target) void editor().placeInSlot(target, a)
    else void placeAssets([a])
  }
  return (
    <DropZone className="min-h-72">
      <UploadButton accept={`${MEDIA_ACCEPT},.pptx`} className="mb-2 w-full" />
      <LibraryButton className="mb-3 w-full" />
      {assets.length > 6 || q ? <PanelSearch value={q} onChange={setQ} placeholder="Search uploads" /> : null}
      {slot && <p className="mb-3 rounded-lg bg-brand-tint px-3 py-2 text-[13px] text-brand-deep">{slot === 'frame' ? 'Pick a photo to fill the frame.' : 'Pick a photo to replace the selected one.'}</p>}
      {assets.length ? <div className="grid grid-cols-2 gap-3">{assets.map((a) => <MediaTile key={a.id} asset={a} onUse={use} drag={picture(a) ? dragProps({ type: 'asset', id: a.id, name: a.name }) : undefined} />)}</div> : <p className="py-8 text-center text-[13px] text-soft">{q ? 'No uploads match' : 'Drop images, MP4 or PDF files here. PDF pages and PowerPoint slides become editable pages.'}</p>}
    </DropZone>
  )
}
