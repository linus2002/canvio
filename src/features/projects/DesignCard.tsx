import { CalendarClock, Copy, Ellipsis, FileDown, FilePlus2, FolderInput, LogOut, Palette, Pencil, RotateCcw, Share2, Star, Store, Trash2, Users } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, IconButton, Menu, MenuDivider, MenuItem, Modal } from '@/components/ui'
import { brandArtUrl } from '@/editor/elements/art'
import { category } from '@/features/templates/categories'
import { useObjectUrl } from '@/hooks'
import { downloadPackage } from '@/services/packageFile'
import { createFolder, destroyDesign, duplicateDesign, patchDesign, restoreDesign, trashDesign, useLibrary } from '@/stores/library'
import { askConfirm, askText, toast } from '@/stores/ui'
import type { DesignMeta } from '@/types'
import { cx, errorMessage, timeAgo } from '@/utils'
import { REVIEW } from '@/features/email/reviewState'
import { Avatar, LEVEL_LABEL, TeamLogo } from '@/features/online/parts'
import { leaveProject, moveToTeam } from '@/features/online/projects'
import { atLeast } from '@/services/workspace/api'
import { homeOf, useWorkspace } from '@/stores/workspace'
import { designPath, startFromOwn } from './actions'

const ShareDialog = lazy(() => import('@/features/collaboration/ShareDialog').then((m) => ({ default: m.ShareDialog })))

export const DESIGN_DRAG = 'application/x-canvio-design'

function MoveDialog({ design, onClose }: { design: DesignMeta; onClose: () => void }) {
  const all = useLibrary((s) => s.folders), home = homeOf(design), folders = all.filter((f) => homeOf(f) === home)
  const move = async (folderId: string | null) => { await patchDesign(design.id, { folderId }); onClose(); toast('Moved', 'success') }
  const add = async () => {
    const name = await askText({ title: 'New folder', label: 'Folder name', value: '', confirmLabel: 'Create folder' })
    const f = name && (await createFolder(name))
    if (f) await move(f.id)
  }
  return (
    <Modal title={`Move "${design.title}"`} width={400} onClose={onClose}>
      <div className="space-y-1">
        {[{ id: null, name: home ? 'Team projects' : 'Your projects', color: '#E2E8E5' }, ...folders].map((f) => (
          <button key={f.id ?? 'root'} type="button" disabled={design.folderId === f.id} onClick={() => void move(f.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-ground disabled:opacity-50">
            <span className="size-6 rounded-md" style={{ background: f.color }} />{f.name}{design.folderId === f.id && <span className="ml-auto text-xs text-soft">Here now</span>}
          </button>
        ))}
        <Button className="mt-3 w-full" onClick={() => void add()}>New folder</Button>
      </div>
    </Modal>
  )
}

export function Thumbnail({ design, className }: { design: DesignMeta; className?: string }) {
  const url = useObjectUrl(design.thumbnail)
  const c = category(design.categoryId)
  return (
    <span className={cx('grid grid-cols-1 grid-rows-1 place-items-center overflow-hidden rounded-xl bg-ground', className)}>
      {url
        ? <img src={url} alt="" className="max-h-full max-w-full rounded-[2px] shadow-sm" />
        : <span className="grid place-items-center rounded-[2px] bg-card shadow-sm" style={{ aspectRatio: `${design.width}/${design.height}`, ...(design.width >= design.height ? { width: '72%' } : { height: '80%' }) }}><img src={brandArtUrl(design.kind === 'video' ? 'camera' : c.art)} alt="" className="max-h-8 opacity-40" /></span>}
    </span>
  )
}

export function DesignCard({ design: d, asTemplate = false }: { design: DesignMeta; asTemplate?: boolean }) {
  const go = useNavigate()
  const [moving, setMoving] = useState(false)
  const deleted = d.trashedAt !== null, [sharing, setSharing] = useState(false), [toTeam, setToTeam] = useState(false)
  const { me, teams } = useWorkspace(), home = homeOf(d), on = d.online
  const may = (l: 'edit' | 'manage') => !on || atLeast(on.level, l), givable = teams.filter((t) => t.id !== home && t.can.includes('create'))
  const rename = async () => {
    const title = await askText({ title: 'Rename design', label: 'Name', value: d.title, confirmLabel: 'Rename' })
    if (title) await patchDesign(d.id, { title })
  }
  const destroy = async () => {
    if (await askConfirm({ title: 'Delete forever?', body: `"${d.title}" will be removed ${on ? 'for everyone who uses it' : 'from this browser'}. This cannot be undone.`, confirmLabel: 'Delete forever', danger: true })) await destroyDesign(d.id)
  }
  const face = <Thumbnail design={d} className="h-40 p-3 transition-colors group-hover:bg-stage" />

  return (
    <article className="group relative min-w-0" draggable={!deleted} onDragStart={(e) => { e.dataTransfer.setData(DESIGN_DRAG, d.id); e.dataTransfer.effectAllowed = 'move' }}>
      {deleted ? face : asTemplate ? <button type="button" aria-label={`Use ${d.title}`} onClick={() => void startFromOwn(go, d)} className="block w-full rounded-xl">{face}</button> : <Link to={designPath(d)} aria-label={`Open ${d.title}`} className="block rounded-xl" draggable={false}>{face}</Link>}
      <div className="absolute right-2 top-2 flex gap-1">
        {!deleted && (
          <IconButton
            icon={({ size }) => <Star size={size} className={d.starred ? 'fill-lemon text-ink' : ''} />} size={16} tip="none" label={d.starred ? 'Remove star' : 'Star this design'}
            className={cx('size-8 bg-card shadow-sm', !d.starred && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}
            onClick={() => void patchDesign(d.id, { starred: !d.starred })}
          />
        )}
      </div>
      {on && !deleted && on.here.length > 0 && <div className="pointer-events-none absolute left-2 top-2 flex -space-x-1.5" title={`${on.here.map((p) => p.name).join(', ')} here now`}>{on.here.slice(0, 4).map((p) => <Avatar key={p.userId} person={{ id: p.userId, ...p }} color={p.color} size={24} className="rounded-full ring-2 ring-white" />)}</div>}
      <div className="mt-2 flex items-start gap-1 px-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium" title={d.title}>{d.title}</h3>
          <p className="truncate text-xs text-soft">
            {deleted ? `Deleted ${timeAgo(d.trashedAt!).toLowerCase()}` : d.origin === 'shared' ? `From ${d.sharedBy}${on ? `, ${LEVEL_LABEL[on.level].toLowerCase()}` : ''}` : `${d.kind === 'video' ? 'Video' : category(d.categoryId).singular}${d.pageCount > 1 ? `, ${d.pageCount} ${d.kind === 'sheet' ? 'sheets' : 'pages'}` : ''}`}
            {!deleted && ` · ${timeAgo(d.updatedAt)}`}{!deleted && on && !home && d.origin === 'own' && ' · Online'}
          </p>
          {!deleted && on?.review && on.review !== 'none' && <p className={cx('mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium', REVIEW[on.review].tone)}>{REVIEW[on.review].name}</p>}
        </div>
        <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label={`More for ${d.title}`} tip="none" aria-haspopup="menu" aria-expanded={open} className="size-8" onClick={toggle} />}>
          {deleted ? (
            <>
              <MenuItem icon={RotateCcw} disabled={!may('manage')} onSelect={() => void restoreDesign(d.id)}>Restore</MenuItem>
              <MenuItem icon={Trash2} danger disabled={!may('manage')} onSelect={() => void destroy()}>Delete forever</MenuItem>
            </>
          ) : (
            <>
              <MenuItem icon={Share2} onSelect={() => setSharing(true)}>Share</MenuItem>
              {d.kind !== 'document' && d.kind !== 'sheet' && d.kind !== 'email' && <MenuItem icon={CalendarClock} onSelect={() => void go(`/social/new?design=${d.id}`)}>Post to social media</MenuItem>}
              {may('manage') && <MenuItem icon={Store} onSelect={() => void go(`/market/publish?project=${d.id}`)}>Publish to marketplace</MenuItem>}
              {may('edit') && <MenuItem icon={Pencil} onSelect={() => void rename()}>Rename</MenuItem>}
              {d.isBrandTemplate && <MenuItem icon={FilePlus2} onSelect={() => void startFromOwn(go, d)}>Use this template</MenuItem>}
              <MenuItem icon={Copy} onSelect={() => void duplicateDesign(d.id).then((x) => x && toast('Copy created', 'success'))}>Duplicate</MenuItem>
              {(!home || may('edit')) && <MenuItem icon={FolderInput} onSelect={() => setMoving(true)}>Move to folder</MenuItem>}
              {me && may('manage') && (givable.length > 0 || home) && <MenuItem icon={Users} onSelect={() => setToTeam(true)}>Move to another workspace</MenuItem>}
              <MenuItem icon={FileDown} onSelect={() => void downloadPackage(d).catch((e) => toast(errorMessage(e), 'error'))}>Download .canvio file</MenuItem>
              {may('manage') && <MenuItem icon={Palette} onSelect={() => void patchDesign(d.id, { isBrandTemplate: !d.isBrandTemplate }).then(() => toast(d.isBrandTemplate ? 'Removed from brand templates' : 'Added to brand templates', 'success'))}>{d.isBrandTemplate ? 'Remove from brand kit' : 'Use as brand template'}</MenuItem>}
              <MenuDivider />
              {may('manage') ? <MenuItem icon={Trash2} danger onSelect={() => void trashDesign(d.id)}>Delete</MenuItem> : !home && <MenuItem icon={LogOut} danger onSelect={() => void leaveProject(d.id).then(() => toast('Taken off your list'), (e) => toast(errorMessage(e), 'error'))}>Leave this project</MenuItem>}
            </>
          )}
        </Menu>
      </div>
      {moving && <MoveDialog design={d} onClose={() => setMoving(false)} />}
      {sharing && <Suspense><ShareDialog designId={d.id} onClose={() => setSharing(false)} /></Suspense>}
      {toTeam && <Modal title={`Move "${d.title}"`} width={420} onClose={() => setToTeam(false)}>
        <p className="mb-3 text-[13px] text-soft">In a team, everyone there can open the project as far as their role allows.</p>
        <ul className="space-y-1">{[...(home ? [{ id: null, name: 'Personal' }] : []), ...givable].map((t) => <li key={t.id ?? 'me'}><button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-ground" onClick={() => { setToTeam(false); void moveToTeam(d.id, t.id).then(() => toast(`Moved to ${t.name}`, 'success'), (e) => toast(errorMessage(e), 'error')) }}>{t.id ? <TeamLogo team={{ ...t, id: t.id }} size={26} /> : me && <Avatar person={me} size={26} />}{t.name}</button></li>)}</ul>
      </Modal>}
    </article>
  )
}

export const DesignGrid = ({ designs, asTemplates }: { designs: DesignMeta[]; asTemplates?: boolean }) => (
  <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
    {designs.map((d) => <DesignCard key={d.id} design={d} asTemplate={asTemplates} />)}
  </div>
)
