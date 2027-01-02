import { FileUp, FolderOpen, GalleryHorizontalEnd, ImagePlus, Images, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState, Modal, Segmented, Spinner } from '@/components/ui'
import { Shelf } from '@/components/Shelf'
import { droppedAssets, hasAssets, pickAssets } from '@/features/assets/workspace'
import { designPath, openSharedFile } from '@/features/projects/actions'
import { DesignGrid, Thumbnail } from '@/features/projects/DesignCard'
import { studio, studioPicture } from '@/features/studios/studios'
import { TEMPLATES } from '@/features/templates'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { useThumb, useTitle } from '@/hooks'
import { markUsed, mediaIn, readProject } from '@/stores/library'
import { toast } from '@/stores/ui'
import { uploadFiles } from '@/stores/uploads'
import { useRight, useWork } from '@/stores/work'
import type { Asset, DesignMeta } from '@/types'
import { cx, errorMessage } from '@/utils'

const isPhoto = (a: Asset): boolean => ['image', 'svg', 'gif'].includes(a.type) && a.role !== 'cut'

function Tile({ a, onPick, disabled }: { a: Asset; onPick: () => void; disabled?: boolean }) {
  const url = useThumb(a)
  return (
    <button type="button" disabled={disabled} aria-label={`Edit ${a.name}`} onClick={onPick} className="group block w-full text-left">
      <span aria-hidden className="check grid aspect-square place-items-center overflow-hidden rounded-xl border border-line">{url && <img src={url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />}</span>
      <span className="mt-1.5 block truncate text-xs">{a.name}</span>
    </button>
  )
}

/** The photos of a design made earlier. Editing one starts a project of its own, so that design stays as it is. */
function FromDesign({ designs, onPick, onClose }: { designs: DesignMeta[]; onPick: (a: Asset) => void; onClose: () => void }) {
  const { assets } = useWork(), [q, setQ] = useState(''), [open, setOpen] = useState<DesignMeta | null>(null), [photos, setPhotos] = useState<Asset[] | null>(null)
  useEffect(() => {
    if (!open) return
    let live = true
    setPhotos(null)
    void readProject(open.id).then((c) => { if (live) setPhotos(c ? mediaIn(c).flatMap((id) => assets.filter((a) => a.id === id && isPhoto(a))) : []) }, () => live && setPhotos([]))
    return () => { live = false }
  }, [open, assets])
  const list = designs.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Modal title={open ? `Photos in ${open.title}` : 'Photos from a design'} width={720} onClose={onClose} footer={open ? <Button onClick={() => setOpen(null)}>Back to designs</Button> : undefined}>
      {open ? photos === null ? <div className="grid place-items-center py-10"><Spinner /></div>
        : photos.length ? <><p className="mb-4 text-[13px] text-soft">The photo opens as a project of its own. {open.title} stays as it is.</p><ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{photos.map((a) => <li key={a.id}><Tile a={a} onPick={() => onPick(a)} /></li>)}</ul></>
          : <p className="py-10 text-center text-sm text-soft">This design has no photos from your library.</p>
        : <>
          <label className="relative mb-4 block"><span className="sr-only">Search designs</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search designs" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {list.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{list.slice(0, 60).map((d) => <li key={d.id}><button type="button" onClick={() => setOpen(d)} className="block w-full text-left"><span aria-hidden className="grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-ground p-2"><Thumbnail design={d} className="max-h-full max-w-full" /></span><span className="mt-1.5 block truncate text-xs">{d.title}</span></button></li>)}</ul> : <p className="py-10 text-center text-sm text-soft">No design has that name.</p>}
        </>}
    </Modal>
  )
}

const KINDS = TEMPLATES.filter((t) => t.categoryId === 'photo')

export default function PhotosPage() {
  useTitle('Photo Studio')
  const go = useNavigate(), s = studio('photo')!, { designs, folders, assets } = useWork(), may = useRight('create')
  const file = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false), [from, setFrom] = useState(false)
  const [q, setQ] = useState(''), [folder, setFolder] = useState(''), [show, setShow] = useState<'recent' | 'starred'>('recent')
  const photos = useMemo(() => assets.filter((a) => isPhoto(a) && !a.hidden && !a.trashedAt).sort((a, b) => (b.accessedAt ?? b.createdAt) - (a.accessedAt ?? a.createdAt)).slice(0, 24), [assets])
  const live = useMemo(() => designs.filter((d) => d.trashedAt === null).sort((a, b) => b.updatedAt - a.updatedAt), [designs]), mine = live.filter((d) => d.categoryId === 'photo')
  const shown = mine.filter((d) => (show === 'recent' || d.starred) && (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))

  const work = async (job: () => Promise<void>) => { if (busy) return; setBusy(true); try { await job() } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) } }
  const edit = (list: Asset[]) => work(async () => {
    const d = await (await import('@/features/studios/importFiles')).photoProject(list)
    if (!d) return
    markUsed(list.map((a) => a.id))
    void go(designPath(d))
  })
  const bring = (files: File[]) => work(async () => {
    const own = files.find((f) => /\.canvio$/i.test(f.name))
    if (own) return openSharedFile(go, own)
    const made = (await uploadFiles(files)).filter(isPhoto)
    if (!made.length) return
    const d = await (await import('@/features/studios/importFiles')).photoProject(made)
    if (d) void go(designPath(d))
  })
  const browse = () => pickAssets({ title: 'Choose photos to edit', accepts: isPhoto, multiple: true, onPick: (l) => void edit(l) })

  return (
    <div
      onDragOver={(e) => { if (may && (e.dataTransfer.types.includes('Files') || hasAssets(e))) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { setOver(false); if (!may) return; const lib = droppedAssets(e, assets).filter(isPhoto), files = [...e.dataTransfer.files]; if (!lib.length && !files.length) return; e.preventDefault(); void (lib.length ? edit(lib) : bring(files)) }}
    >
      <header className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ground"><img src={studioPicture(s)} alt="" width={52} height={52} className="size-13" /></span>
        <div><h1 className="text-xl font-semibold">Photo Studio</h1><p className="mt-0.5 text-[13px] text-soft">Correct, retouch and transform your photos. The original always stays in your library.</p></div>
      </header>

      {may && <section aria-label="Start with a photo" className={cx('mt-6 rounded-2xl border border-dashed p-5 transition-colors sm:p-6', over ? 'border-brand bg-brand-tint' : 'border-field')}>
        <h2 className="text-base font-semibold">Start with a photo</h2>
        <p className="mb-4 mt-1 text-[13px] text-soft">Drop photos here, or choose where to take them from. Several photos become the pages of one project.</p>
        <input ref={file} type="file" hidden multiple accept={s.accept} data-testid="studio-import" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void bring(f) }} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening' : 'Upload a photo'}</Button>
          <Button icon={Images} disabled={busy} onClick={browse}>Choose from your library</Button>
          <Button icon={GalleryHorizontalEnd} disabled={busy || !live.length} onClick={() => setFrom(true)}>Take from a design</Button>
        </div>
      </section>}

      {may && photos.length > 0 && <section aria-label="Recently used photos" className="-mx-4 mt-8 sm:-mx-8"><Shelf title="Recently used photos" what="photos" className="flex">{photos.map((a) => <li key={a.id} className="w-28 shrink-0 sm:w-32"><Tile a={a} disabled={busy} onPick={() => void edit([a])} /></li>)}</Shelf></section>}

      <section className="mt-6">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your photo projects</h2>
          <Segmented label="Which projects" value={show} onChange={setShow} options={[{ value: 'recent', label: 'Recent' }, { value: 'starred', label: 'Starred' }]} />
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <label className="relative w-full sm:w-52"><span className="sr-only">Search photo projects</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search photo projects" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={ImagePlus} title={mine.length ? 'No photo projects here' : 'No photos edited yet'} body={mine.length ? 'Try part of the name, another folder, or Recent.' : 'The photos you edit are kept here, ready to change again.'} />}
      </section>

      {may && KINDS.length > 0 && <section className="mt-9"><h2 className="mb-4 text-base font-semibold">Start from a template</h2><TemplateGrid templates={KINDS} /></section>}
      {from && <FromDesign designs={live.filter((d) => ['design', 'whiteboard', 'animation'].includes(d.kind))} onClose={() => setFrom(false)} onPick={(a) => { setFrom(false); void edit([a]) }} />}
    </div>
  )
}
