import { Clapperboard, FileUp, FolderOpen, Images, Search, Video } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { Shelf } from '@/components/Shelf'
import { droppedAssets, hasAssets, pickAssets } from '@/features/assets/workspace'
import { useListed } from '@/features/interactive/listed'
import { designPath, openSharedFile, startBlank } from '@/features/projects/actions'
import { DesignGrid } from '@/features/projects/DesignCard'
import { Starters } from '@/features/studios/StudioPage'
import { studio, studioPicture } from '@/features/studios/studios'
import { useThumb, useTitle } from '@/hooks'
import { markUsed } from '@/stores/library'
import { toast } from '@/stores/ui'
import { uploadFiles } from '@/stores/uploads'
import { useRight, useWork } from '@/stores/work'
import type { Asset } from '@/types'
import { cx, errorMessage, formatTime } from '@/utils'

type Show = '' | 'draft' | 'live' | 'starred' | 'recording'
const usable = (a: Asset): boolean => ['video', 'audio', 'image', 'svg', 'gif'].includes(a.type) && a.role !== 'cut'
const isCanvio = (f: File): boolean => /\.canvio$/i.test(f.name)

function Tile({ a, onPick, disabled }: { a: Asset; onPick: () => void; disabled?: boolean }) {
  const url = useThumb(a)
  return (
    <button type="button" disabled={disabled} aria-label={`Edit ${a.name}`} onClick={onPick} className="group block w-full text-left">
      <span aria-hidden className="relative grid aspect-video place-items-center overflow-hidden rounded-xl border border-line bg-ground">{url ? <img src={url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <Video size={20} className="text-soft" />}
        {!!a.duration && <span className="absolute bottom-1.5 right-1.5 rounded bg-shade px-1.5 py-0.5 text-[11px] tabular-nums text-white">{formatTime(a.duration)}</span>}</span>
      <span className="mt-1.5 block truncate text-xs">{a.name}</span>
    </button>
  )
}

export default function VideosPage() {
  useTitle('Video Studio')
  const go = useNavigate(), s = studio('video')!, { designs, folders, assets } = useWork(), may = useRight('create'), listed = useListed()
  const file = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false)
  const [q, setQ] = useState(''), [folder, setFolder] = useState(''), [show, setShow] = useState<Show>('')
  const films = useMemo(() => assets.filter((a) => a.type === 'video' && !a.hidden && !a.trashedAt).sort((a, b) => b.createdAt - a.createdAt).slice(0, 24), [assets])
  const mine = useMemo(() => designs.filter((d) => d.trashedAt === null && d.kind === 'video').sort((a, b) => b.updatedAt - a.updatedAt), [designs])
  const fits: Record<Show, (d: (typeof mine)[number]) => boolean> = { '': () => true, draft: (d) => !listed.get(d.id)?.live, live: (d) => !!listed.get(d.id)?.live, starred: (d) => d.starred, recording: (d) => d.categoryId === 'recording' }
  const shown = mine.filter((d) => fits[show](d) && (!folder || d.folderId === folder) && d.title.toLowerCase().includes(q.trim().toLowerCase()))

  const work = async (job: () => Promise<void>) => { if (busy) return; setBusy(true); try { await job() } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) } }
  const open = async (list: Asset[]) => {
    const d = await (await import('./starters')).videoFromAssets(list[0].name.replace(/\.[a-z0-9]{2,5}$/i, ''), list)
    if (!d) return
    markUsed(list.map((a) => a.id))
    void go(designPath(d))
  }
  const edit = (list: Asset[]) => work(() => open(list))
  const bring = (files: File[]) => work(async () => {
    const own = files.find(isCanvio)
    if (own) return openSharedFile(go, own)
    const made = (await uploadFiles(files)).filter(usable)
    if (made.length) await open(made)
  })

  return (
    <div
      onDragOver={(e) => { if (may && (e.dataTransfer.types.includes('Files') || hasAssets(e))) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { setOver(false); if (!may) return; const lib = droppedAssets(e, assets).filter(usable), files = [...e.dataTransfer.files]; if (!lib.length && !files.length) return; e.preventDefault(); void (lib.length ? edit(lib) : bring(files)) }}
    >
      <header className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ground"><img src={studioPicture(s)} alt="" width={52} height={52} className="size-13" /></span>
        <div><h1 className="text-xl font-semibold">Video Studio</h1><p className="mt-0.5 text-[13px] text-soft">Cut your footage, put titles and sound to it, and download the finished video</p></div>
      </header>

      {may && <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_340px]">
        <section aria-label="Start blank" className="rounded-2xl bg-ground p-5 sm:p-6">
          <h2 className="mb-4 text-base font-semibold">Start blank</h2>
          <ul className="flex flex-wrap items-end gap-x-6 gap-y-5">
            {s.sizes.map((z) => {
              const k = Math.min(96 / z.height, 150 / z.width)
              return (
                <li key={z.name}><button type="button" onClick={() => void startBlank(go, z.categoryId, { width: z.width, height: z.height, name: s.noun, kind: 'video' })} className="group flex flex-col items-start rounded-lg">
                  <span aria-hidden className="grid place-items-center rounded-[5px] border border-field bg-card text-2xl font-light text-soft transition group-hover:border-brand group-hover:text-brand group-hover:shadow-lift" style={{ width: z.width * k, height: z.height * k }}>+</span>
                  <span className="mt-2 text-[13px] font-medium">{z.name}</span><span className="text-xs text-soft">{z.note ?? `${z.width} × ${z.height}`}</span>
                </button></li>
              )
            })}
          </ul>
        </section>
        <section aria-label="Start with your footage" className={cx('rounded-2xl border border-dashed p-5 transition-colors sm:p-6', over ? 'border-brand bg-brand-tint' : 'border-field')}>
          <h2 className="text-base font-semibold">Start with your footage</h2>
          <p className="mb-4 mt-1 text-[13px] text-soft">Drop videos, pictures and sound here. They go on the timeline one after another.</p>
          <input ref={file} type="file" hidden multiple accept={s.accept} data-testid="studio-import" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void bring(f) }} />
          <div className="grid gap-2">
            <Button variant="primary" icon={FileUp} disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Opening' : 'Import video'}</Button>
            <Button icon={Images} disabled={busy} onClick={() => pickAssets({ title: 'Choose what goes in the video', accepts: usable, multiple: true, onPick: (l) => void edit(l) })}>Choose from your library</Button>
            <Link to="/recordings" className="flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-medium text-brand-deep hover:underline">Record your screen or camera</Link>
          </div>
        </section>
      </div>}

      {may && films.length > 0 && <section aria-label="Your latest footage" className="-mx-4 mt-8 sm:-mx-8"><Shelf title="Your latest footage" what="videos" className="flex">{films.map((a) => <li key={a.id} className="w-40 shrink-0 sm:w-44"><Tile a={a} disabled={busy} onPick={() => void edit([a])} /></li>)}</Shelf></section>}

      <section className="mt-6">
        <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Your videos</h2>
          {folders.length > 0 && <label className="relative"><span className="sr-only">Folder</span><FolderOpen size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><select className="field w-auto max-w-44 pl-9" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          <select aria-label="Show" className="field w-auto" value={show} onChange={(e) => setShow(e.target.value as Show)}><option value="">All videos</option><option value="draft">Drafts</option><option value="live">Published</option><option value="starred">Favourites</option><option value="recording">Recordings</option></select>
          <label className="relative w-full sm:w-52"><span className="sr-only">Search videos</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder="Search videos" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {shown.length ? <DesignGrid designs={shown} /> : <EmptyState icon={Clapperboard} title={mine.length ? 'No videos here' : 'No videos yet'} body={mine.length ? 'Try part of the name, another folder, or all videos.' : 'The videos you make are listed here, ready to open again.'} />}
      </section>

      {may && <Starters s={s} />}
    </div>
  )
}
