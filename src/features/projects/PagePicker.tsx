import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { sizeOf } from '@/editor/pages/layout'
import { PanelSearch } from '@/editor/sidebar/parts'
import { useObjectUrl, usePageThumb } from '@/hooks'
import { createImageAsset } from '@/services/assets'
import { addAssets, readProject } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWork } from '@/stores/work'
import type { Asset, DesignMeta, PageDoc } from '@/types'
import { canvasToBlob, errorMessage, safeFileName } from '@/utils'

const Card = ({ url, name, note, onClick, busy }: { url?: string; name: string; note?: string; onClick: () => void; busy?: boolean }) => (
  <button type="button" disabled={busy} onClick={onClick} className="min-w-0 rounded-lg text-left disabled:opacity-60">
    <span className="grid h-28 place-items-center overflow-hidden rounded-lg bg-ground p-2 hover:bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full shadow-sm" />}</span>
    <span className="mt-1 block truncate text-xs font-medium">{name}</span>{note && <span className="block text-[11px] text-soft">{note}</span>}
  </button>
)
function DesignCard({ d, onClick }: { d: DesignMeta; onClick: () => void }) { return <Card url={useObjectUrl(d.thumbnail)} name={d.title} note={`${d.pageCount} ${d.pageCount === 1 ? 'page' : 'pages'}`} onClick={onClick} /> }
function PageCard({ page, d, busy, onClick }: { page: PageDoc; d: DesignMeta; busy: boolean; onClick: () => void }) {
  const s = sizeOf(page, d)
  return <Card url={usePageThumb(page, s.width, s.height, 0)} name={page.name} busy={busy} onClick={onClick} />
}

/** Pages from the design studios, to use as pictures in something else. `where` is what they go in, such as "a document". */
export function PagePicker({ where, onUse }: { where: string; onUse: (a: Asset[]) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ d: DesignMeta; pages: PageDoc[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const all = useWork().designs.filter((d) => (d.kind === 'design' || d.kind === 'animation') && !d.trashedAt)
  const shown = all.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase()))
  const pick = async (d: DesignMeta) => {
    const c = await readProject(d.id).catch(() => undefined)
    if (c?.pages.length) setOpen({ d, pages: c.pages })
    else toast(`${d.title} could not be opened`, 'error')
  }
  const use = async (d: DesignMeta, p: PageDoc) => {
    setBusy(true)
    try {
      const { renderPage } = await import('@/editor/canvas/render'), s = sizeOf(p, d)
      const c = await renderPage(p, s.width, s.height, Math.min(2, 1800 / Math.max(s.width, s.height)))
      const a = await createImageAsset(await canvasToBlob(c), `${safeFileName(`${d.title} ${p.name}`)}.png`, c.width, c.height, { hidden: true })
      addAssets([a])
      onUse([a])
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  if (open) return (
    <>
      <Button size="sm" icon={ArrowLeft} className="mb-3" onClick={() => setOpen(null)}>All designs</Button>
      <p className="mb-3 text-[13px] font-medium">{open.d.title}</p>
      <div className="grid grid-cols-2 gap-3">{open.pages.map((p) => <PageCard key={p.id} page={p} d={open.d} busy={busy} onClick={() => void use(open.d, p)} />)}</div>
      {busy && <div className="mt-3"><Spinner label="Adding the page" /></div>}
    </>
  )
  if (!all.length) return <EmptyState title="No designs yet" body={`Pages of designs and presentations you make in CANVIO can go in ${where} as pictures.`} />
  return <>{all.length > 8 && <PanelSearch value={q} onChange={setQ} placeholder="Search designs" />}<div className="grid grid-cols-2 gap-3">{shown.map((d) => <DesignCard key={d.id} d={d} onClick={() => void pick(d)} />)}</div></>
}
