import {
  Album, ArrowDownUp, AudioLines, Check, Clapperboard, Copy, Ellipsis, FileText, FolderInput, FolderPlus, Frame, GalleryThumbnails, Heart, History, Image, LayoutGrid, List,
  Plus, RotateCcw, Search, SearchX, Share2, Shapes, SlidersHorizontal, Star, Tag, Trash2, Type, Upload, X, Users } from 'lucide-react'
import { Strip } from '@/components/Strip'
import { useRight, useWork } from '@/stores/work'
import { useWorkspace } from '@/stores/workspace'
import { shareAssets } from '@/features/online/teamLibrary'
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, EmptyState, IconButton, Menu, MenuDivider, MenuItem, Modal, Popover, Segmented, type IconType } from '@/components/ui'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { AssetFace, confirmTrash, renameAsset } from '@/features/uploads/MediaGrid'
import { LIBRARY_ACCEPT } from '@/services/assets'
import {
  COLLECTION_IDEAS, addToCollection, createCollection, deleteCollection, destroyAssetFolder, destroyAssets, duplicateAssets, emptyAssetTrash, folderPath, folderTree, moveAssets, patchCollection,
  removeFromCollection, restoreAssetFolder, restoreAssets, usageOf,
} from '@/stores/assets'
import { patchAssets, useLibrary } from '@/stores/library'
import { askConfirm, askText, toast } from '@/stores/ui'
import type { Asset } from '@/types'
import { cx, formatBytes, timeAgo } from '@/utils'
import { Tags, downloadAsset, formatOf } from './Details'
import { showDetails } from './opened'
import { Crumbs, FolderCard, FolderSelect, newFolder } from './Folders'
import { START, findAssets, searchers, sharedIds, tagsOf, type DateBand, type Query, type SectionId, type SizeBand, type SortKey } from './search'
import { assetDrag } from './workspace'

const SECTIONS: { id: SectionId; name: string; icon: IconType; empty: [string, string] }[] = [
  { id: 'all', name: 'All assets', icon: LayoutGrid, empty: ['Your library is empty', 'Upload pictures, videos, sound, documents and fonts once, then use them in every studio.'] },
  { id: 'images', name: 'Images', icon: Image, empty: ['No images yet', 'PNG, JPG, WebP, GIF and SVG files show up here.'] },
  { id: 'videos', name: 'Videos', icon: Clapperboard, empty: ['No videos yet', 'MP4 and WebM files show up here.'] },
  { id: 'audio', name: 'Audio', icon: AudioLines, empty: ['No audio yet', 'MP3, WAV and M4A files show up here.'] },
  { id: 'documents', name: 'Documents', icon: FileText, empty: ['No documents yet', 'PDF, Word and PowerPoint files show up here.'] },
  { id: 'graphics', name: 'Graphics', icon: Shapes, empty: ['No graphics yet', 'Pictures with see-through parts and GIFs land here. You can also list any picture here from its details.'] },
  { id: 'illustrations', name: 'Illustrations', icon: Frame, empty: ['No illustrations yet', 'Larger SVG drawings land here. You can also list any picture here from its details.'] },
  { id: 'icons', name: 'Icons', icon: Star, empty: ['No icons yet', 'Small, square SVG files land here. You can also list any picture here from its details.'] },
  { id: 'fonts', name: 'Fonts', icon: Type, empty: ['No fonts yet', 'Upload TTF, OTF, WOFF or WOFF2 files you are licensed to use.'] },
  { id: 'uploaded', name: 'Uploaded files', icon: Upload, empty: ['Nothing uploaded yet', 'Files you upload yourself are listed here, without the ones CANVIO made.'] },
  { id: 'recent', name: 'Recently used', icon: History, empty: ['Nothing used yet', 'Files appear here after you open them or put them in a project.'] },
  { id: 'favourites', name: 'Favourites', icon: Heart, empty: ['No favourites yet', 'Select the star on a file to keep it close.'] },
  { id: 'shared', name: 'Shared assets', icon: Share2, empty: ['Nothing shared yet', 'Files in projects you share, and files that came with a project from someone else, are listed here.'] },
  { id: 'trash', name: 'Trash', icon: Trash2, empty: ['The trash is empty', 'Files you remove wait here until you delete them for good.'] },
]
const SORTS: [SortKey, string][] = [['date', 'Upload date'], ['name', 'Name'], ['type', 'File type'], ['size', 'File size'], ['used', 'Last used']]
const TYPES: [Query['type'], string][] = [['', 'Any type'], ['image', 'Pictures'], ['svg', 'SVG'], ['gif', 'GIF'], ['video', 'Video'], ['audio', 'Audio'], ['pdf', 'PDF'], ['docx', 'Word'], ['pptx', 'PowerPoint'], ['font', 'Fonts'], ['icc', 'Colour profiles']]
const DATES: [DateBand, string][] = [['', 'Any date'], ['day', 'Last 24 hours'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['year', 'Last year']]
const SIZES: [SizeBand, string][] = [['', 'Any size'], ['small', 'Under 1 MB'], ['medium', '1 to 10 MB'], ['large', 'Over 10 MB']]

const Side = ({ icon: Icon, on, children, onClick, count }: { icon: IconType; on: boolean; children: ReactNode; onClick: () => void; count?: number }) => (
  <button type="button" aria-current={on ? 'page' : undefined} onClick={onClick} className={cx('flex w-full shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[13px]', on ? 'bg-brand-tint font-medium text-brand-deep' : 'hover:bg-ground')}><Icon size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{children}</span>{!!count && <span className="text-[11px] tabular-nums text-soft">{count}</span>}</button>
)

/** Answers from added search services, such as one that looks at what a picture shows. */
function useMore(text: string, assets: Asset[]): Set<string> | undefined {
  const [found, setFound] = useState<Set<string>>()
  useEffect(() => {
    setFound(undefined)
    if (!text.trim() || !searchers.length) return
    const stop = new AbortController()
    void Promise.allSettled(searchers.map((s) => s.find(text, assets, stop.signal))).then((r) => { if (!stop.signal.aborted) setFound(new Set(r.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])))) })
    return () => stop.abort()
  }, [text, assets])
  return found
}

async function deleteForever(list: Asset[]): Promise<void> {
  const used = [...new Set(list.flatMap((a) => usageOf(a.id).designs.map((d) => d.title)))]
  const body = `${used.length ? `${used.slice(0, 3).map((t) => `"${t}"`).join(', ')}${used.length > 3 ? ` and ${used.length - 3} more` : ''} will show an empty space instead. ` : ''}This cannot be undone.`
  if (await askConfirm({ title: list.length === 1 ? `Delete ${list[0].name} forever?` : `Delete ${list.length} files forever?`, body, confirmLabel: 'Delete forever', danger: true })) await destroyAssets(list.map((a) => a.id))
}

interface Props {
  /** On its own page a click opens a file. In a window a click picks it. */
  picking?: boolean
  accepts?: (a: Asset) => boolean
  multiple?: boolean
  onPicked?: (list: Asset[]) => void
  /** Two clicks on a file, while picking. */
  onDone?: (list: Asset[]) => void
  start?: Partial<Query>
}

export function Browser({ picking, accepts = () => true, multiple = true, onPicked, onDone, start }: Props) {
  const { assets, assetFolders: folders, collections, designs } = useWork(), may = useRight('upload'), me = useWorkspace((s) => s.me), teams = useWorkspace((s) => s.teams), active = useWorkspace((s) => s.active)
  const givable = active ? [] : teams.filter((t) => t.can.includes('upload'))
  const give = (list: Asset[], t: { id: string; name: string }) => { toast('Copying to the team'); void shareAssets(list.map((a) => a.id), t.id).then((m) => toast(`${m.size} ${m.size === 1 ? 'file' : 'files'} copied to ${t.name}. Yours stay private.`, 'success'), (e: Error) => toast(e.message, 'error')) }
  const mine = (a: Asset) => may && (!a.online || a.online.editableBy === 'editors' || a.ownerId === me?.id || !!teams.find((t) => t.id === active)?.can.includes('assets'))
  const [q, setQ] = useState<Query>({ ...START, ...start })
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem('canvio-library-view') === 'list' ? 'list' : 'grid'))
  const [chosen, setChosen] = useState<string[]>([])
  const [moving, setMoving] = useState(false), [tagging, setTagging] = useState(false), [filters, setFilters] = useState(false), [shown, setShown] = useState(120)
  const put = (p: Partial<Query>) => { setQ((x) => ({ ...x, ...p })); setShown(120) }
  const go = (p: Partial<Query>) => { put({ folderId: undefined, collectionId: undefined, tag: '', ...p }); setChosen([]) }

  const shared = useMemo(() => sharedIds(designs), [designs])
  const collection = collections.find((c) => c.id === q.collectionId)
  const text = useDeferredValue(q.text), more = useMore(text, assets)
  // "All assets" is the place with folders: files in one are found there, or by searching.
  const browse = q.section === 'all' && !collection && !q.type && !q.date && !q.size && !q.tag
  const query: Query = { ...q, text, folderId: browse ? q.folderId ?? (text ? undefined : null) : undefined }
  const found = useMemo(() => findAssets(assets, query, { folders, shared, collection: collection?.assetIds, also: more }).filter((a) => !picking || accepts(a)), [assets, folders, shared, collection, more, JSON.stringify(query), picking, accepts])
  const live = assets.filter((a) => !a.trashedAt && !a.hidden)
  const trash = q.section === 'trash'
  const inside = browse && !text ? folders.filter((f) => !f.trashedAt && f.parentId === (q.folderId ?? null)) : trash && !text ? folders.filter((f) => f.trashedAt && !folders.some((p) => p.id === f.parentId && p.trashedAt)) : []
  const section = SECTIONS.find((s) => s.id === q.section)!
  const picked = chosen.map((id) => assets.find((a) => a.id === id)).filter((a): a is Asset => !!a)
  const tags = useMemo(() => tagsOf(assets), [assets])
  const filtered = !!(q.type || q.date || q.size || q.tag)

  // Files that have gone out of sight are no longer part of a selection.
  useEffect(() => { setChosen((c) => { const next = c.filter((id) => assets.some((a) => a.id === id && !!a.trashedAt === trash)); return next.length === c.length ? c : next }) }, [assets, trash])
  useEffect(() => { onPicked?.(picked) }, [chosen.join()])
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : multiple ? [...c, id] : [id]))
  const show = (v: 'grid' | 'list') => { setView(v); localStorage.setItem('canvio-library-view', v) }
  const target = { folderId: browse ? q.folderId ?? null : null, collectionId: collection?.id }

  const addCollection = async () => {
    const name = await askText({ title: 'New collection', label: 'Name, for example Product photography', value: '', confirmLabel: 'Create' })
    const c = name && await createCollection(name, trash ? [] : chosen)
    if (c) { go({ section: 'all', collectionId: c.id }); setChosen([]) }
  }
  const open = (a: Asset) => (picking ? toggle(a.id) : showDetails(a.id))

  const actions = (a: Asset) => trash
    ? <><MenuItem icon={RotateCcw} onSelect={() => void restoreAssets([a.id])}>Restore</MenuItem><MenuItem icon={Trash2} danger onSelect={() => void deleteForever([a])}>Delete forever</MenuItem></>
    : <>
      <MenuItem icon={Search} onSelect={() => showDetails(a.id)}>Preview and details</MenuItem>
      <MenuItem icon={Star} onSelect={() => void patchAssets([a.id], { starred: !a.starred })}>{a.starred ? 'Remove favourite' : 'Add to favourites'}</MenuItem>
      {mine(a) && <MenuItem icon={Type} onSelect={() => void renameAsset(a)}>Rename</MenuItem>}
      {mine(a) && <MenuItem icon={FolderInput} onSelect={() => { setChosen([a.id]); setMoving(true) }}>Move to folder</MenuItem>}
      {givable.map((t) => <MenuItem key={t.id} icon={Users} onSelect={() => give([a], t)}>{`Copy to ${t.name}`}</MenuItem>)}
      <MenuItem icon={Copy} onSelect={() => void duplicateAssets([a.id]).then((l) => l.length && toast(`${l[0].name} added`, 'success'))}>Duplicate</MenuItem>
      <MenuItem icon={Upload} onSelect={() => void downloadAsset(a)}>Download</MenuItem>
      {collection && <MenuItem icon={X} onSelect={() => void removeFromCollection(collection.id, [a.id])}>Take out of collection</MenuItem>}
      {mine(a) && <><MenuDivider /><MenuItem icon={Trash2} danger onSelect={() => void confirmTrash([a])}>Move to trash</MenuItem></>}
    </>
  const more_ = (a: Asset) => <Menu align="end" width={204} trigger={({ open: on, toggle: t }) => <IconButton icon={Ellipsis} size={16} tip="none" label={`More for ${a.name}`} aria-expanded={on} className="size-7" onClick={t} />}>{actions(a)}</Menu>
  const tick = (a: Asset, on: boolean) => <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${a.name}`} onClick={() => toggle(a.id)} className={cx('grid size-6 place-items-center rounded-md border', on ? 'border-brand bg-brand text-white' : 'border-field bg-card/95 text-transparent hover:border-brand')}><Check size={14} strokeWidth={3} /></button>

  const list = found.slice(0, shown)
  return (
    <DropZone extra={target} className={cx('flex min-h-0 flex-col gap-5 md:flex-row', picking ? 'h-full p-4' : 'min-h-[70dvh]')}>
      <Strip as="nav" aria-label="Library sections" className={cx('flex shrink-0 gap-1 md:w-48 md:flex-col md:gap-0.5 md:overflow-y-auto', picking && 'md:pr-1')}>
        {SECTIONS.filter((s) => !picking || s.id !== 'trash').map((s) => <span key={s.id} className="md:w-full"><Side icon={s.icon} on={!collection && q.section === s.id} onClick={() => go({ section: s.id, sort: s.id === 'recent' ? 'used' : q.sort === 'used' ? 'date' : q.sort })} count={s.id === 'trash' ? assets.filter((a) => a.trashedAt).length : s.id === 'all' ? live.length : undefined}>{s.name}</Side></span>)}
        <div className="hidden items-center justify-between pb-1 pl-2.5 pt-4 md:flex"><h2 className="text-xs font-medium text-soft">Collections</h2>{may && <IconButton icon={Plus} size={15} tip="none" label="New collection" className="size-7" onClick={() => void addCollection()} />}</div>
        {collections.map((c) => <span key={c.id} className="md:w-full"><Side icon={Album} on={collection?.id === c.id} onClick={() => go({ section: 'all', collectionId: c.id })} count={c.assetIds.filter((id) => live.some((a) => a.id === id)).length}>{c.name}</Side></span>)}
        {!collections.length && !picking && may && <div className="hidden px-2.5 text-xs text-soft md:block"><p className="mb-1.5">Gather files for a purpose. A file can be in several.</p>{COLLECTION_IDEAS.slice(0, 3).map((n) => <button key={n} type="button" className="block rounded py-1 text-left text-brand-deep underline-offset-2 hover:underline" onClick={() => void createCollection(n).then((c) => c && go({ section: 'all', collectionId: c.id }))}>+ {n}</button>)}</div>}
      </Strip>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-48 flex-1"><span className="sr-only">Search the library</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" type="search" placeholder="Search names, tags and folders" value={q.text} onChange={(e) => put({ text: e.target.value })} /></label>
          <IconButton icon={SlidersHorizontal} label="Filters" active={filters || filtered} className="size-10 border border-field" onClick={() => setFilters(!filters)} />
          <Menu align="end" width={190} trigger={({ open: on, toggle: t }) => <Button icon={ArrowDownUp} aria-expanded={on} onClick={t}><span className="max-sm:sr-only">{SORTS.find((s) => s[0] === q.sort)![1]}</span></Button>}>
            {SORTS.map(([k, l]) => <MenuItem key={k} hint={q.sort === k ? '✓' : ''} onSelect={() => put({ sort: k, down: k !== 'name' && k !== 'type' })}>{l}</MenuItem>)}
            <MenuDivider />
            <MenuItem onSelect={() => put({ down: !q.down })}>{{ name: ['A to Z', 'Z to A'], type: ['A to Z', 'Z to A'], size: ['Smallest first', 'Largest first'], date: ['Oldest first', 'Newest first'], used: ['Oldest first', 'Newest first'] }[q.sort][q.down ? 0 : 1]}</MenuItem>
          </Menu>
          <div className="w-20"><Segmented label="View" value={view} onChange={show} options={[{ value: 'grid', label: 'Grid', icon: GalleryThumbnails }, { value: 'list', label: 'List', icon: List }]} /></div>
          {!trash && may && <UploadButton accept={LIBRARY_ACCEPT} label="Upload" extra={target} onDone={(l) => picking && multiple && setChosen((c) => [...new Set([...c, ...l.filter(accepts).map((a) => a.id)])])} />}
        </div>
        {(filters || filtered) && (
          <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
            {([['File type', 'type', TYPES], ['Date added', 'date', DATES], ['File size', 'size', SIZES], ['Tag', 'tag', [['', 'Any tag'], ...tags.map((t) => [t, t])]]] as [string, 'type' | 'date' | 'size' | 'tag', [string, string][]][]).map(([label, key, options]) => <label key={key}><span className="sr-only">{label}</span><select value={q[key]} onChange={(e) => put({ [key]: e.target.value })} className={cx('h-9 rounded-lg border bg-card px-2.5 text-[13px]', q[key] ? 'border-brand text-brand-deep' : 'border-field')}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>)}
            {filtered && <Button size="sm" variant="ghost" icon={X} className="h-9" onClick={() => put({ type: '', date: '', size: '', tag: '' })}>Clear</Button>}
          </div>
        )}

        <div className="mb-3 mt-4 flex min-h-9 flex-wrap items-center gap-2">
          {collection ? <><h2 className="font-semibold">{collection.name}</h2><Menu width={180} trigger={({ open: on, toggle: t }) => <IconButton icon={Ellipsis} size={16} tip="none" label={`More for collection ${collection.name}`} aria-expanded={on} className="size-8" onClick={t} />}><MenuItem onSelect={() => void askText({ title: 'Rename collection', label: 'Name', value: collection.name, confirmLabel: 'Rename' }).then((name) => { if (name) void patchCollection(collection.id, { name }) })}>Rename</MenuItem><MenuItem danger onSelect={() => void askConfirm({ title: `Delete the collection "${collection.name}"?`, body: 'The files stay in your library.', confirmLabel: 'Delete collection', danger: true }).then((ok) => { if (ok) { go({ section: 'all' }); void deleteCollection(collection.id) } })}>Delete collection</MenuItem></Menu></>
            : browse ? <Crumbs path={folderPath(q.folderId, folders)} onOpen={(id) => go({ section: 'all', folderId: id })} /> : <h2 className="font-semibold">{section.name}</h2>}
          <span role="status" className="text-[13px] text-soft">{found.length} {found.length === 1 ? 'file' : 'files'}</span>
          <span className="ml-auto flex gap-2">
            {browse && may && <Button size="sm" icon={FolderPlus} onClick={() => void newFolder(q.folderId ?? null)}>New folder</Button>}
            {trash && may && (found.length > 0 || inside.length > 0) && <Button size="sm" icon={Trash2} onClick={() => void askConfirm({ title: 'Empty the trash?', body: `${assets.filter((a) => a.trashedAt).length} files are deleted for good${assets.some((a) => a.trashedAt && usageOf(a.id).designs.length) ? ', and projects that still use them will show an empty space' : ''}. This cannot be undone.`, confirmLabel: 'Empty trash', danger: true }).then((ok) => { if (ok) void emptyAssetTrash() })}>Empty trash</Button>}
          </span>
        </div>

        <div className={cx('min-h-0 flex-1', picking && 'thin-scroll -mx-1 overflow-y-auto px-1 pb-2')}>
          {inside.length > 0 && <div className="mb-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">{inside.map((f) => trash
            ? <div key={f.id} className="flex items-center gap-2 rounded-xl border border-line py-2.5 pl-3.5 pr-2"><span className="min-w-0 flex-1 truncate text-sm font-medium">{f.name}</span><Button size="sm" onClick={() => void restoreAssetFolder(f.id)}>Restore</Button><IconButton icon={Trash2} size={16} tip="none" label={`Delete folder ${f.name} forever`} onClick={() => void askConfirm({ title: `Delete "${f.name}" forever?`, body: 'The files that went to the trash with it are deleted too. This cannot be undone.', confirmLabel: 'Delete forever', danger: true }).then((ok) => { if (ok) void destroyAssetFolder(f.id) })} /></div>
            : <FolderCard key={f.id} folder={f} count={live.filter((a) => a.folderId && folderTree(f.id, folders).includes(a.folderId)).length} onOpen={() => go({ section: 'all', folderId: f.id })} />)}</div>}

          {!list.length ? (inside.length ? null : (text || filtered || collection || (q.folderId && browse)
            ? <EmptyState icon={SearchX} title={text || filtered ? 'Nothing matches' : collection ? 'This collection is empty' : 'This folder is empty'} body={text || filtered ? 'Try another word, or remove a filter.' : 'Upload files here, or move some in from the rest of your library.'} />
            : <EmptyState icon={section.icon} title={section.empty[0]} body={section.empty[1]} />))
            : view === 'grid' ? (
              <ul className={cx('grid gap-4', picking ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5')}>{list.map((a) => { const on = chosen.includes(a.id); return (
                <li key={a.id} data-asset={a.id} className="group min-w-0" {...assetDrag(on ? chosen : [a.id])}>
                  <div className="relative">
                    <button type="button" aria-label={picking ? `Pick ${a.name}` : `Open ${a.name}`} onClick={() => open(a)} onDoubleClick={() => picking && onDone?.([a])} className={cx('block aspect-square w-full overflow-hidden rounded-xl paper bg-ground ring-1 ring-inset ring-ink/6', on && 'outline-3 outline-offset-2 outline-brand')}><AssetFace asset={a} /></button>
                    <span className={cx('absolute left-2 top-2', !on && !chosen.length && 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}>{tick(a, on)}</span>
                    {a.starred && <Star size={16} aria-label="Favourite" className="absolute right-2 top-2 fill-[#ffb800] text-[#8a6100]" />}
                  </div>
                  <div className="mt-1.5 flex items-start"><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium" title={a.name}>{a.name}</span><span className="block truncate text-xs text-soft">{formatBytes(a.size)}{a.online?.owner && a.ownerId !== me?.id ? `, ${a.online.owner.name}` : ''}{a.folderId && !browse ? `, in ${folderPath(a.folderId, folders).at(-1)?.name ?? ''}` : ''}</span></span>{more_(a)}</div>
                </li>
              ) })}</ul>
            ) : (
              <Strip className="flex"><table className="w-full min-w-[560px] text-left text-[13px]">
                <thead><tr className="border-b border-line text-xs text-soft"><th className="w-9 py-2"><span className="sr-only">Selected</span></th><th className="py-2 font-medium">Name</th><th className="font-medium">Type</th><th className="font-medium">Size</th><th className="font-medium">Added</th><th className="font-medium">Tags</th><th className="w-9"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{list.map((a) => { const on = chosen.includes(a.id); return (
                  <tr key={a.id} data-asset={a.id} className={cx('border-b border-line', on ? 'bg-brand-tint' : 'hover:bg-ground')} {...assetDrag(on ? chosen : [a.id])}>
                    <td className="py-1.5 pl-1">{tick(a, on)}</td>
                    <td className="max-w-72 py-1.5 pr-3"><button type="button" aria-label={picking ? `Pick ${a.name}` : `Open ${a.name}`} onClick={() => open(a)} onDoubleClick={() => picking && onDone?.([a])} className="flex w-full min-w-0 items-center gap-3 rounded-lg text-left"><span className="size-10 shrink-0 overflow-hidden rounded-md bg-ground [&_span]:!text-[0px]"><AssetFace asset={a} /></span><span className="truncate font-medium">{a.name}</span>{a.starred && <Star size={13} aria-label="Favourite" className="shrink-0 fill-[#ffb800] text-[#8a6100]" />}</button></td>
                    <td className="pr-3">{formatOf(a)}</td><td className="pr-3 tabular-nums">{formatBytes(a.size)}</td><td className="whitespace-nowrap pr-3">{timeAgo(a.createdAt)}</td><td className="max-w-40 truncate pr-2 text-soft">{a.tags?.join(', ')}</td><td>{more_(a)}</td>
                  </tr>
                ) })}</tbody>
              </table></Strip>
            )}
          {found.length > shown && <div className="mt-5 text-center"><Button onClick={() => setShown(shown + 120)}>Show more</Button></div>}
        </div>

        {picked.length > 0 && !picking && (
          <div role="toolbar" aria-label="Selected files" className="sticky bottom-4 z-20 mx-auto mt-4 flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line bg-card p-1.5 shadow-pop">
            <span className="px-2 text-[13px] font-medium">{picked.length} selected</span>
            {trash ? <>
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => void restoreAssets(chosen).then(() => setChosen([]))}>Restore</Button>
              <Button size="sm" variant="ghost" icon={Trash2} className="text-danger" onClick={() => void deleteForever(picked)}>Delete forever</Button>
            </> : <>
              <Button size="sm" variant="ghost" icon={FolderInput} onClick={() => setMoving(true)}>Move</Button>
              <Popover width={240} panelClass="p-1.5" trigger={({ toggle: t, open: on }) => <Button size="sm" variant="ghost" icon={Album} aria-expanded={on} onClick={t}>Collect</Button>}>{(done) => <ul>{collections.map((c) => <li key={c.id}><button type="button" className="w-full truncate rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-ground" onClick={() => { done(); void addToCollection(c.id, chosen).then(() => toast(`Added to ${c.name}`, 'success')) }}>{c.name}</button></li>)}<li><button type="button" className="w-full rounded-lg px-2.5 py-2 text-left text-[13px] text-brand-deep hover:bg-ground" onClick={() => { done(); void addCollection() }}>New collection</button></li></ul>}</Popover>
              <Button size="sm" variant="ghost" icon={Tag} onClick={() => setTagging(true)}>Tag</Button>
              <Button size="sm" variant="ghost" icon={Star} onClick={() => void patchAssets(chosen, { starred: !picked.every((a) => a.starred) })}>{picked.every((a) => a.starred) ? 'Remove star' : 'Star'}</Button>
              {givable.length > 0 && <Menu width={200} trigger={({ toggle: t, open: on }) => <Button size="sm" variant="ghost" icon={Users} aria-expanded={on} onClick={t}>Copy to team</Button>}>{givable.map((t) => <MenuItem key={t.id} onSelect={() => give(picked, t)}>{t.name}</MenuItem>)}</Menu>}
              <Button size="sm" variant="ghost" icon={Copy} onClick={() => void duplicateAssets(chosen).then((l) => { toast(`${l.length} ${l.length === 1 ? 'copy' : 'copies'} added`, 'success'); setChosen(l.map((a) => a.id)) })}>Duplicate</Button>
              <Button size="sm" variant="ghost" icon={Trash2} className="text-danger" onClick={() => void confirmTrash(picked)}>Trash</Button>
            </>}
            <Button size="sm" variant="ghost" onClick={() => setChosen(found.map((a) => a.id))}>Select all</Button>
            <IconButton icon={X} size={16} tip="none" label="Clear selection" className="size-8" onClick={() => setChosen([])} />
          </div>
        )}
        {moving && <Modal title={picked.length === 1 ? `Move ${picked[0].name}` : `Move ${picked.length} files`} width={360} onClose={() => setMoving(false)}>
          <FolderSelect onPick={(id) => { setMoving(false); void moveAssets(chosen, id).then(() => { toast(`Moved to ${folders.find((f) => f.id === id)?.name ?? useLibrary.getState().assetFolders.find((f) => f.id === id)?.name ?? 'the top level'}`, 'success'); setChosen([]) }) }} />
          <Button size="sm" className="mt-3" icon={Copy} onClick={() => { setMoving(false); void newFolder(null).then(async (f) => { if (f) { await duplicateAssets(chosen, { folderId: f.id }); toast(`Copied to ${f.name}`, 'success'); setChosen([]) } }) }}>Copy to a new folder</Button>
        </Modal>}
        {tagging && <Modal title={`Tag ${picked.length} ${picked.length === 1 ? 'file' : 'files'}`} width={400} onClose={() => setTagging(false)} footer={<Button variant="primary" onClick={() => setTagging(false)}>Done</Button>}>
          <Tags known={tags} value={picked.reduce<string[]>((a, x, i) => (i ? a.filter((t) => x.tags?.includes(t)) : x.tags ?? []), [])} onChange={(next) => { const was = picked.reduce<string[]>((a, x, i) => (i ? a.filter((t) => x.tags?.includes(t)) : x.tags ?? []), []); void patchAssets(chosen, (a) => ({ tags: [...new Set([...(a.tags ?? []).filter((t) => !was.includes(t) || next.includes(t)), ...next])] })) }} />
          <p className="mt-3 text-[13px] text-soft">Shows the tags all of them have. Each file keeps its other tags.</p>
        </Modal>}
      </div>
    </DropZone>
  )
}
