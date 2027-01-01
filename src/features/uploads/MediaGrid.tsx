import { Ellipsis, FileText, Palette, Info, Music, Pencil, Play, Presentation, Star, StarOff, Trash2, Type } from 'lucide-react'
import type { HTMLAttributes } from 'react'
import { IconButton, Menu, MenuItem } from '@/components/ui'
import { showDetails } from '@/features/assets/opened'
import { useThumb } from '@/hooks'
import { fontFamily } from '@/services/fonts'
import { trashAssets, usageOf } from '@/stores/assets'
import { patchAsset } from '@/stores/library'
import { askConfirm, askText } from '@/stores/ui'
import type { Asset } from '@/types'
import { cx, formatBytes, formatTime } from '@/utils'

/** Says where files are used before they go. Projects keep showing files that are in the trash. */
export async function confirmTrash(list: Asset[]): Promise<boolean> {
  const used = list.map((a) => ({ a, u: usageOf(a.id) })).filter(({ u }) => u.designs.length || u.kits.length)
  if (used.length) {
    const places = [...new Set(used.flatMap(({ u }) => [...u.designs.map((d) => `"${d.title}"`), ...u.kits.map((k) => `the brand kit "${k.name}"`)]))]
    const where = `${places.slice(0, 3).join(', ')}${places.length > 3 ? ` and ${places.length - 3} more` : ''}`
    const what = list.length === 1 ? 'This file is' : used.length === 1 ? `${used[0].a.name} is` : `${used.length} of these files are`
    if (!(await askConfirm({ title: list.length === 1 ? `Move ${list[0].name} to trash?` : `Move ${list.length} files to trash?`, body: `${what} used in ${where}. Nothing changes there while the file is in the trash. Deleting it from the trash would leave an empty space.`, confirmLabel: 'Move to trash', danger: true }))) return false
  }
  await trashAssets(list.map((a) => a.id))
  return true
}
export async function renameAsset(a: Asset): Promise<void> {
  const name = await askText({ title: 'Rename file', label: 'Name', value: a.name, confirmLabel: 'Rename' })
  if (name) await patchAsset(a.id, { name })
}

const KIND = { audio: Music, pdf: FileText, docx: FileText, pptx: Presentation, icc: Palette } as const
const LABEL = { audio: '', pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', icc: 'ICC' } as const

export function AssetFace({ asset: a, className }: { asset: Asset; className?: string }) {
  const url = useThumb(a)
  if (a.type === 'font') return <span className={cx('grid size-full place-items-center text-4xl text-ink', className)} style={{ fontFamily: `"${fontFamily(a)}"` }}>Aa</span>
  if (a.type === 'video') return <span className={cx('relative block size-full bg-shade/80', className)}>{url && <img src={url} alt="" draggable={false} className="size-full object-cover" />}<span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-shade/75 px-1.5 py-0.5 text-[11px] text-white"><Play size={10} fill="currentColor" />{formatTime(a.duration ?? 0)}</span></span>
  if (a.type === 'image' || a.type === 'svg' || a.type === 'gif') return url ? <img src={url} alt="" loading="lazy" draggable={false} className={cx('size-full object-contain', className)} /> : <span className={cx('block size-full', className)} />
  const Icon = KIND[a.type] ?? Type
  const tag = LABEL[a.type] || formatTime(a.duration ?? 0)
  if (url) return <span className={cx('relative block size-full p-2', className)}><img src={url} alt="" loading="lazy" draggable={false} className="size-full object-contain" /><span className="absolute bottom-1.5 left-1.5 rounded bg-shade/75 px-1.5 py-0.5 text-[11px] text-white">{tag}</span></span>
  return <span className={cx('flex size-full flex-col items-center justify-center gap-1.5 text-soft', className)}><Icon size={22} /><span className="text-[11px]">{tag}</span></span>
}

/** A file in a studio's side panel. */
export function MediaTile({ asset: a, onUse, drag, busy }: { asset: Asset; onUse?: (a: Asset) => void; drag?: HTMLAttributes<HTMLElement>; busy?: boolean }) {
  const face = <span className="relative block aspect-square overflow-hidden rounded-lg paper bg-ground ring-1 ring-inset ring-ink/6"><AssetFace asset={a} />{a.starred && <Star size={14} aria-label="Favourite" className="absolute right-1.5 top-1.5 fill-[#ffb800] text-[#8a6100]" />}</span>
  return (
    <div className={cx('group relative min-w-0', busy && 'animate-pulse')} {...drag}>
      {onUse ? <button type="button" aria-label={`Add ${a.name}`} className="block w-full rounded-lg" onClick={() => onUse(a)}>{face}</button> : face}
      <div className="mt-1 flex items-center">
        <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium" title={a.name}>{a.name}</span><span className="block text-[11px] text-soft">{formatBytes(a.size)}</span></span>
        <Menu align="end" width={184} trigger={({ open, toggle }) => <IconButton icon={Ellipsis} size={16} tip="none" label={`More for ${a.name}`} aria-expanded={open} className="size-7" onClick={toggle} />}>
          <MenuItem icon={Info} onSelect={() => showDetails(a.id)}>Preview and details</MenuItem>
          <MenuItem icon={a.starred ? StarOff : Star} onSelect={() => void patchAsset(a.id, { starred: !a.starred })}>{a.starred ? 'Remove favourite' : 'Add to favourites'}</MenuItem>
          <MenuItem icon={Pencil} onSelect={() => void renameAsset(a)}>Rename</MenuItem>
          <MenuItem icon={Trash2} danger onSelect={() => void confirmTrash([a])}>Move to trash</MenuItem>
        </Menu>
      </div>
    </div>
  )
}
