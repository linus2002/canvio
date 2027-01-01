import { ArrowLeft, ArrowRight, Brush, Check, ExternalLink, FolderOpen, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, EmptyState, IconButton, Modal, Segmented, Spinner } from '@/components/ui'
import { sizeOf } from '@/editor/pages/layout'
import { droppedAssets, hasAssets, pickAssets } from '@/features/assets/workspace'
import { Thumbnail } from '@/features/projects/DesignCard'
import { UploadButton } from '@/features/uploads/DropZone'
import { usePageThumb } from '@/hooks'
import { isPicture } from '@/services/assets'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { uploadFiles } from '@/stores/uploads'
import { useWork } from '@/stores/work'
import type { Asset, DesignContent, DesignMeta, PageDoc } from '@/types'
import { cx, errorMessage } from '@/utils'
import type { Draft } from './draft'
import { canPost, fromAsset, fromDesign, isFilm, moves, readDesign, type Steps } from './media'
import { MediaThumb } from './parts'
import { ago } from './time'
import { useSocial } from './store'
import type { DesignRef, MediaItem } from './types'

export const POST_ACCEPT = '.png,.jpg,.jpeg,.webp,.svg,.gif,.mp4,.webm'
export const postable = (a: Asset): boolean => isPicture(a) || a.type === 'video'

/** Runs one piece of preparing at a time, shows how far it is and can be stopped. */
export function usePreparing() {
  const [work, setWork] = useState<{ label: string; share: number } | null>(null), stop = useRef<AbortController>(undefined)
  useEffect(() => () => stop.current?.abort(), [])
  const run = async (fn: (o: Steps) => Promise<void>): Promise<boolean> => {
    stop.current?.abort()
    const c = (stop.current = new AbortController())
    setWork({ label: 'Preparing', share: 0 })
    try { await fn({ signal: c.signal, onProgress: (share, label) => { if (!c.signal.aborted) setWork({ label, share }) } }); return true } catch (e) { if (!c.signal.aborted) toast(errorMessage(e), 'error'); return false } finally { if (stop.current === c) setWork(null) }
  }
  return { work, run, cancel: () => stop.current?.abort() }
}
export const Preparing = ({ work, onCancel }: { work: { label: string; share: number }; onCancel: () => void }) => (
  <div role="status" className="flex items-center gap-3 rounded-lg bg-ground px-3 py-2 text-[13px]"><span className="min-w-0 flex-1"><span className="block truncate">{work.label}</span><span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-line"><span className="block h-full bg-brand transition-[width]" style={{ width: `${Math.max(4, work.share * 100)}%` }} /></span></span><Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button></div>
)

function PageTile({ page, design, on, n, onToggle }: { page: PageDoc; design: DesignMeta; on: boolean; n: number; onToggle: () => void }) {
  const { width, height } = sizeOf(page, design), url = usePageThumb(page, width, height, 0)
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={`Page ${n}, ${page.name}`} onClick={onToggle} className={cx('relative rounded-lg border-2 p-1.5 text-left', on ? 'border-brand bg-brand-tint' : 'border-transparent bg-ground hover:border-line')}>
      <span className="grid h-28 place-items-center">{url ? <img src={url} alt="" className="max-h-28 max-w-full rounded-[2px] shadow-sm" /> : <span className="rounded-[2px] bg-white shadow-sm" style={{ aspectRatio: `${width}/${height}`, ...(width >= height ? { width: '80%' } : { height: '90%' }) }} />}</span>
      <span className="mt-1 block truncate text-xs">{n}. {page.name}</span>
      {on && <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-brand text-white"><Check size={13} /></span>}
    </button>
  )
}

/** Choose a design, then its pages. A video or an animated design goes in as a film. */
export function DesignDialog({ start, wantsFilm, onClose, onUse }: { start?: string; wantsFilm: boolean; onClose: () => void; onUse: (id: string, choice: { pages: string[]; film: boolean }) => void }) {
  const { designs } = useWork(), [q, setQ] = useState(''), [id, setId] = useState(start ?? ''), [content, setContent] = useState<DesignContent>(), [error, setError] = useState(''), [pages, setPages] = useState<string[]>([]), [film, setFilm] = useState(false), go = useNavigate()
  const all = useLibrary((s) => s.designs), design = all.find((d) => d.id === id)
  const list = designs.filter((d) => canPost(d) && d.title.toLowerCase().includes(q.trim().toLowerCase()))
  useEffect(() => {
    if (!id) return
    let live = true
    setContent(undefined); setError('')
    void readDesign(id).then(({ design: d, content: c }) => {
      if (!live) return
      setContent(c)
      const seen = c.pages.filter((p) => !p.hidden)
      setPages((seen.length ? seen : c.pages).slice(0, 20).map((p) => p.id))
      setFilm(d.kind === 'video' || d.kind === 'animation' || (d.kind !== 'whiteboard' && (wantsFilm || moves(c.pages))))
    }, (e) => live && setError(errorMessage(e)))
    return () => { live = false }
  }, [id, wantsFilm])
  const only = design?.kind === 'video'
  const footer = design && content ? <><Button onClick={() => setId('')}>Back</Button><Button variant="primary" disabled={!only && !pages.length} onClick={() => { onUse(design.id, { pages: content.pages.filter((p) => pages.includes(p.id)).map((p) => p.id), film }); onClose() }}>{film ? 'Add as video' : pages.length > 1 ? `Add ${pages.length} pictures` : 'Add picture'}</Button></> : undefined
  return (
    <Modal title={design ? design.title || 'Design' : 'Use a CANVIO design'} width={760} onClose={onClose} footer={footer}>
      {!id ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2"><label className="relative min-w-52 flex-1"><span className="sr-only">Search designs</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input autoFocus className="field h-9 pl-9" placeholder="Search your designs" value={q} onChange={(e) => setQ(e.target.value)} /></label><Button icon={Plus} onClick={() => void go('/templates?social=all')}>Start a new design</Button></div>
          {list.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{list.slice(0, 80).map((d) => <li key={d.id}><button type="button" onClick={() => setId(d.id)} className="w-full rounded-xl p-1.5 text-left hover:bg-ground"><Thumbnail design={d} className="h-28" /><span className="mt-1.5 block truncate px-1 text-[13px] font-medium">{d.title}</span><span className="block px-1 text-xs text-soft">{d.kind === 'video' ? 'Video' : `${d.pageCount} ${d.pageCount === 1 ? 'page' : 'pages'}`}, {ago(d.updatedAt)}</span></button></li>)}</ul> : <EmptyState icon={Brush} title={q ? 'No design has that name' : 'No designs yet'} body={q ? 'Try another word.' : 'Start one from a template, then come back to post it.'} />}
        </>
      ) : error ? <p role="alert" className="py-6 text-sm text-danger">{error} <button type="button" className="underline" onClick={() => setId('')}>Choose another</button></p> : !content || !design ? <div className="py-10 text-center"><Spinner label="Opening the design" /></div> : (
        <div className="space-y-4">
          {!only && design.kind !== 'whiteboard' && <div className="max-w-sm"><Segmented label="Add the design as" value={film ? 'film' : 'pictures'} onChange={(v) => setFilm(v === 'film')} options={[{ value: 'pictures', label: 'Pictures' }, { value: 'film', label: 'Video' }]} /></div>}
          <p className="text-[13px] text-soft">{only ? 'The whole video is added as an MP4 file. Longer videos take a while to make.' : film ? 'Pages follow each other with their own times, movement and transitions. A design has no sound, so add that in a video project.' : 'Each page becomes one picture, in this order.'}</p>
          {only ? <Thumbnail design={design} className="mx-auto h-64" /> : <div role="group" aria-label="Pages" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{content.pages.map((p, i) => <PageTile key={p.id} page={p} design={design} n={i + 1} on={pages.includes(p.id)} onToggle={() => setPages((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id]))} />)}</div>}
        </div>
      )}
    </Modal>
  )
}

export function MediaField({ draft, change, disabled, openDesign, wantsFilm }: { draft: Draft; change: (p: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void; disabled: boolean; openDesign?: string; wantsFilm: boolean }) {
  const { teamId } = useSocial(), { work, run, cancel } = usePreparing(), [choosing, setChoosing] = useState(!!openDesign && !disabled), [over, setOver] = useState(false), [held, setHeld] = useState<string | null>(null), go = useNavigate(), designs = useLibrary((s) => s.designs)
  const { media, design } = draft
  const add = (list: Asset[]) => void run(async (o) => { for (const [i, a] of list.filter(postable).entries()) { o.signal.throwIfAborted(); const m = await fromAsset(a, { teamId }, { ...o, onProgress: (f, l) => o.onProgress((i + f) / list.length, l) }); change((d) => ({ media: [...d.media, m] })) } })
  const files = (list: Iterable<File>) => void uploadFiles(list).then((a) => { if (a.length) add(a) })
  const use = (id: string, choice: { pages: string[]; film: boolean }, instead?: DesignRef) => void run(async (o) => {
    const { media: made, ref } = await fromDesign(id, choice, { teamId }, o)
    change((d) => {
      const at = instead ? d.media.findIndex((m) => instead.media.includes(m.id)) : -1, rest = instead ? d.media.filter((m) => !instead.media.includes(m.id)) : d.media, to = at < 0 ? rest.length : at
      return { media: [...rest.slice(0, to), ...made, ...rest.slice(to)], design: ref }
    })
  })
  const move = (from: number, to: number) => change((d) => { const l = [...d.media], [m] = l.splice(from, 1); l.splice(to, 0, m); return { media: l } })
  const remove = (m: MediaItem) => change((d) => ({ media: d.media.filter((x) => x.id !== m.id), ...(d.design && d.design.media.every((x) => x === m.id || !d.media.some((y) => y.id === x)) ? { design: null } : {}) }))
  const original = design && designs.find((d) => d.id === design.id), newer = !!original && original.updatedAt > design.at + 2000
  return (
    <div
      className={cx('space-y-3 rounded-xl', over && 'outline-2 outline-dashed outline-offset-4 outline-brand')}
      onDragOver={(e) => { if (!disabled && (hasAssets(e) || e.dataTransfer.types.includes('Files'))) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { if (disabled) return; setOver(false); if (hasAssets(e)) { e.preventDefault(); add(droppedAssets(e, useLibrary.getState().assets)) } else if (e.dataTransfer.files.length) { e.preventDefault(); files(e.dataTransfer.files) } }}
    >
      {media.length > 0 && (
        <ul aria-label="Files in this post" className="flex flex-wrap gap-2.5">
          {media.map((m, i) => (
            <li key={m.id} draggable={!disabled} onDragStart={(e) => { setHeld(m.id); e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setHeld(null)} onDragOver={(e) => { if (held && held !== m.id) e.preventDefault() }} onDrop={(e) => { if (held) { e.preventDefault(); e.stopPropagation(); move(media.findIndex((x) => x.id === held), i); setHeld(null) } }} className={cx('w-32', held === m.id && 'opacity-40')}>
              <MediaThumb media={m} label={`${isFilm(m) ? 'Video' : 'Picture'} ${i + 1}`} className="h-28 w-32 rounded-lg border border-line" />
              {!disabled && <div className="mt-1 flex justify-between"><IconButton icon={ArrowLeft} label={`Move file ${i + 1} left`} size={15} className="size-7" disabled={!i} onClick={() => move(i, i - 1)} /><IconButton icon={ArrowRight} label={`Move file ${i + 1} right`} size={15} className="size-7" disabled={i === media.length - 1} onClick={() => move(i, i + 1)} /><IconButton icon={Trash2} label={`Remove file ${i + 1}`} size={15} className="size-7" onClick={() => remove(m)} /></div>}
            </li>
          ))}
        </ul>
      )}
      {!disabled && !work && <div className="flex flex-wrap gap-2"><Button size="sm" className="h-9" icon={Brush} onClick={() => setChoosing(true)}>Use a design</Button><UploadButton size="sm" variant="outline" className="h-9" label="Upload" accept={POST_ACCEPT} onDone={add} /><Button size="sm" className="h-9" icon={FolderOpen} onClick={() => pickAssets({ title: 'Add to your post', accepts: postable, multiple: true, onPick: add })}>Media library</Button></div>}
      {work && <Preparing work={work} onCancel={cancel} />}
      {!disabled && !media.length && !work && <p className="text-xs text-soft">Or drop pictures and videos here. They are turned into JPG and MP4, which every platform takes.</p>}
      {design && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ground px-3 py-2 text-[13px]"><Brush size={15} className="text-soft" /><span className="min-w-0 flex-1 truncate">Made from "{design.title}"{newer ? ', which changed since' : ''}</span>
          {!disabled && original && <Button size="sm" variant={newer ? 'soft' : 'ghost'} icon={RefreshCw} disabled={!!work} onClick={() => use(design.id, { pages: design.pages, film: design.film }, design)}>Update from design</Button>}
          {original ? <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => void go(`/${design.kind}/${design.id}`)}>Open design</Button> : <span className="text-soft">Not in this browser</span>}
        </div>
      )}
      {choosing && <DesignDialog start={openDesign} wantsFilm={wantsFilm} onClose={() => setChoosing(false)} onUse={(id, c) => use(id, c)} />}
    </div>
  )
}
