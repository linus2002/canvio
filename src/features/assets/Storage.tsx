import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button, Spinner } from '@/components/ui'
import { AssetFace, confirmTrash } from '@/features/uploads/MediaGrid'
import { emptyAssetTrash, usageOf } from '@/stores/assets'
import { useCloud } from '@/stores/cloud'
import { useLibrary } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import { isActive, useUploads } from '@/stores/uploads'
import type { Asset } from '@/types'
import { formatBytes, timeAgo } from '@/utils'
import { kitFiles } from '@/features/brand-kit/kit'
import { formatOf } from './Details'
import { showDetails } from './opened'
import { clearLight, clearStray, repeatedAssets, storageReport, unusedAssets, type Pile, type StorageReport } from './storageUse'

const PILES: { id: Pile | 'projects'; name: string; color: string }[] = [
  { id: 'images', name: 'Images', color: '#7100d6' }, { id: 'videos', name: 'Videos', color: '#d000d9' }, { id: 'audio', name: 'Audio', color: '#ff8fdc' },
  { id: 'documents', name: 'Documents', color: '#4b00a8' }, { id: 'other', name: 'Fonts and previews', color: '#b48be0' }, { id: 'projects', name: 'Projects', color: '#5f5570' },
]

const Line = ({ a, note, size }: { a: Asset; note: string; size: number }) => (
  <li><button type="button" onClick={() => showDetails(a.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-ground">
    <span className="size-10 shrink-0 overflow-hidden rounded-md paper bg-ground [&_span]:!text-[0px]"><AssetFace asset={a} /></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{a.name}</span><span className="block text-xs text-soft">{note}</span></span>
    <span className="text-[13px] tabular-nums">{formatBytes(size)}</span>
  </button></li>
)

export function Storage() {
  const { assets, designs, brandKits, collections } = useLibrary()
  const linked = useCloud((s) => s.linked)
  const uploading = useUploads((s) => s.items.some(isActive))
  const [r, setR] = useState<StorageReport | null>(null), [error, setError] = useState(false)
  const read = useCallback(() => { setError(false); void storageReport().then(setR, () => setError(true)) }, [])
  useEffect(read, [read, assets, designs])
  if (error) return <div className="py-10 text-center"><p className="mb-3 text-sm text-soft">The stored files could not be measured.</p><Button onClick={read}>Try again</Button></div>
  if (!r) return <div className="py-10"><Spinner label="Measuring stored files" /></div>

  const shown = assets.filter((a) => !a.hidden && !a.trashedAt), trash = assets.filter((a) => a.trashedAt)
  const size = (l: Asset[]) => { const seen = new Set<string>(); return l.reduce((n, a) => { const k = a.fileRef ?? a.id; if (seen.has(k)) return n; seen.add(k); return n + (r.sizeOf.get(a.id) ?? 0) }, 0) }
  const largest = [...shown].sort((a, b) => (r.sizeOf.get(b.id) ?? 0) - (r.sizeOf.get(a.id) ?? 0)).slice(0, 6)
  const recent = shown.filter((a) => (a.source ?? 'upload') === 'upload').sort((a, b) => b.createdAt - a.createdAt).slice(0, 6)
  const unused = unusedAssets(shown, designs, new Set([...brandKits.flatMap(kitFiles), ...collections.flatMap((c) => c.assetIds)]))
  const extra = repeatedAssets(shown).flatMap((l) => l.slice(1)).filter((a) => !usageOf(a.id).designs.length && !usageOf(a.id).kits.length)
  const amount = (id: Pile | 'projects') => (id === 'projects' ? r.projects : r.piles[id].bytes)
  const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

  const clean = [
    { name: 'Trash', note: trash.length ? `${files(trash.length)}, gone for good once emptied` : 'Empty', bytes: size(trash), label: 'Empty trash', off: !trash.length, run: async () => {
      const used = trash.filter((a) => usageOf(a.id).designs.length).length
      if (await askConfirm({ title: 'Empty the trash?', body: `${files(trash.length)} will be deleted for good.${used ? ` ${files(used)} still used in projects will leave an empty space there.` : ''} This cannot be undone.`, confirmLabel: 'Empty trash', danger: true })) await emptyAssetTrash()
    } },
    { name: 'Files not used anywhere', note: unused.length ? `${files(unused.length)} outside every project, brand kit, collection and favourite` : 'Every file is in use, saved or new', bytes: size(unused), label: 'Move to trash', off: !unused.length, run: () => confirmTrash(unused) },
    { name: 'Repeated files', note: extra.length ? `${files(extra.length)} with the same content as another file` : 'No file is stored twice', bytes: size(extra), label: 'Move to trash', off: !extra.length, run: () => confirmTrash(extra) },
    ...(r.light.refs.length ? [{ name: 'Light copies of videos', note: `${files(r.light.refs.length)} that only make the video preview smoother. Your videos stay.`, bytes: r.light.bytes, label: 'Delete', off: false, run: async () => { await clearLight(r.light.refs); const { forgetLight } = await import('@/features/video/light'); forgetLight(); read(); toast('Light copies deleted', 'success') } }] : []),
    { name: 'Leftover data', note: r.stray.refs.length ? 'Pieces that belong to no file, for example after an interrupted upload' : 'Nothing left over', bytes: r.stray.bytes, label: 'Clear', off: !r.stray.refs.length || uploading, run: async () => { const n = await clearStray(r.stray.refs); toast(n ? `${formatBytes(r.stray.bytes)} cleared` : 'Nothing to clear', 'success'); read() } },
  ]
  return (
    <div className="space-y-9">
      <section aria-label="Storage used">
        <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
          <p><span data-testid="storage-total" className="block text-3xl font-semibold tabular-nums">{formatBytes(r.total)}</span><span className="text-[13px] text-soft">stored by CANVIO</span></p>
          <p><span className="block text-3xl font-semibold tabular-nums">{shown.length}</span><span className="text-[13px] text-soft">{shown.length === 1 ? 'asset' : 'assets'}{trash.length ? `, and ${trash.length} in the trash` : ''}</span></p>
          <Button size="sm" variant="ghost" icon={RefreshCw} className="ml-auto" onClick={read}>Measure again</Button>
        </div>
        <div className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-line" aria-hidden>{PILES.filter((p) => amount(p.id) > 0).map((p) => <span key={p.id} style={{ background: p.color, flexGrow: amount(p.id), minWidth: 3 }} />)}</div>
        <ul className="mt-4 grid gap-x-8 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">{PILES.map((p) => <li key={p.id} data-pile={p.id} className="flex items-center gap-2.5 text-[13px]"><span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} /><span className="flex-1">{p.name}</span><span className="tabular-nums text-soft">{p.id === 'projects' ? designs.length : r.piles[p.id].count}</span><span className="w-20 text-right font-medium tabular-nums">{formatBytes(amount(p.id))}</span></li>)}</ul>
        <p className="mt-4 max-w-2xl text-[13px] text-soft">{r.room ? `Your browser says about ${formatBytes(r.room.free)} is free for this site. That is an estimate, and it shrinks when your disk fills up.` : 'This browser does not say how much room is left.'} CANVIO never deletes files on its own.</p>
        {r.unfinished > 0 && <p data-testid="unfinished" className="mt-2 max-w-2xl text-[13px] text-soft">{formatBytes(r.unfinished)} belongs to recordings that are not finished. You can save or delete them on the <Link to="/recordings" className="text-brand-deep underline underline-offset-2">Recordings</Link> page.</p>}
        {r.away.length > 0 && <p data-testid="away" className="mt-2 max-w-2xl text-[13px] text-soft">{files(r.away.length)} {linked ? 'only in the cloud so far, and not counted here. Each one is stored in this browser once you open or use it.' : 'cannot be found in this browser. Connect the cloud library to get what was copied there.'}</p>}
      </section>
      <section><h2 className="mb-3 text-lg font-semibold">Free up space</h2>
        <ul className="divide-y divide-line rounded-xl border border-line">{clean.map((c) => <li key={c.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"><span className="min-w-0 flex-1 basis-56"><span className="block text-sm font-medium">{c.name}</span><span className="block text-[13px] text-soft">{c.note}</span></span><span className="w-20 text-right text-[13px] tabular-nums">{formatBytes(c.bytes)}</span><Button size="sm" disabled={c.off} aria-label={`${c.label}: ${c.name}`} onClick={() => void c.run()}>{c.label}</Button></li>)}</ul>
      </section>
      <div className="grid gap-9 lg:grid-cols-2">
        <section><h2 className="mb-2 text-lg font-semibold">Largest files</h2>{largest.length ? <ul>{largest.map((a) => <Line key={a.id} a={a} note={formatOf(a)} size={r.sizeOf.get(a.id) ?? 0} />)}</ul> : <p className="text-[13px] text-soft">No files yet.</p>}</section>
        <section><h2 className="mb-2 text-lg font-semibold">Recently uploaded</h2>{recent.length ? <ul>{recent.map((a) => <Line key={a.id} a={a} note={timeAgo(a.createdAt)} size={r.sizeOf.get(a.id) ?? 0} />)}</ul> : <p className="text-[13px] text-soft">No uploads yet.</p>}</section>
      </div>
    </div>
  )
}
