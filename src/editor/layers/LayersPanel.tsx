import {
  ChartColumn, ChevronRight, CopyPlus, CornerLeftDown, Eye, EyeOff, Frame, Group as GroupIcon, Image as ImageIcon, Lock, LockOpen, Minus, Pencil, PenLine, Shapes, Sticker, Trash2, Type, Ungroup,
  MousePointerClick,
} from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { IconButton, type IconType } from '@/components/ui'
import { editor, type Layer } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import type { ObjectKind } from '@/types'
import { cx } from '@/utils'

const KIND_ICONS: Record<ObjectKind, IconType> = { text: Type, shape: Shapes, line: Minus, image: ImageIcon, frame: Frame, chart: ChartColumn, graphic: Sticker, block: MousePointerClick, drawing: PenLine, group: GroupIcon }
type Zone = 'above' | 'below' | 'inside'
interface RowActions {
  pick: (l: Layer, e: MouseEvent) => void
  toggle: (id: string) => void
  rename: (id: string | null) => void
  dragStart: (l: Layer, e: DragEvent) => void
  dragOver: (l: Layer, e: DragEvent<HTMLElement>) => void
  drop: (e: DragEvent) => void
  dragEnd: () => void
}
interface RowProps { layer: Layer; depth: number; selected: boolean; open: boolean; zone: Zone | null; renaming: boolean; act: RowActions }

const Row = memo(function Row({ layer: l, depth, selected, open, zone, renaming, act }: RowProps) {
  const Icon = KIND_ICONS[l.kind]
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => { if (selected) ref.current?.scrollIntoView({ block: 'nearest' }) }, [selected])
  const quiet = 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100'
  return (
    <li
      ref={ref} data-layer={l.id} draggable={!renaming} aria-current={selected || undefined}
      onDragStart={(e) => act.dragStart(l, e)} onDragOver={(e) => act.dragOver(l, e)} onDrop={act.drop} onDragEnd={act.dragEnd}
      style={{ paddingLeft: depth * 16, contentVisibility: 'auto', containIntrinsicSize: 'auto 36px' }}
      className={cx('group relative flex items-center rounded-lg pr-1', selected ? 'bg-brand-tint' : 'hover:bg-ground', zone === 'inside' && 'outline-2 -outline-offset-2 outline-dashed outline-brand', !l.visible && 'opacity-55')}
    >
      {(zone === 'above' || zone === 'below') && <span aria-hidden className={cx('pointer-events-none absolute right-0 h-0.5 rounded bg-brand', zone === 'above' ? 'top-0' : 'bottom-0')} style={{ left: depth * 16 + 4 }} />}
      {l.children
        ? <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${l.name}`} onClick={() => act.toggle(l.id)} className="grid size-7 shrink-0 place-items-center rounded-md text-soft hover:text-ink"><ChevronRight size={14} className={cx('transition-transform', open && 'rotate-90')} /></button>
        : <span className="w-3 shrink-0" />}
      {renaming ? (
        <input autoFocus aria-label="Layer name" defaultValue={l.name} className="field my-1 h-8 text-[13px]" onFocus={(e) => e.target.select()}
          onBlur={(e) => { const name = e.target.value.trim(); act.rename(null); if (name && name !== l.name) editor().patchLayer(l.id, { name }) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = l.name; e.currentTarget.blur() } }} />
      ) : (
        <button type="button" aria-pressed={selected} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pl-1 text-left text-[13px]" onClick={(e) => act.pick(l, e)} onDoubleClick={() => act.rename(l.id)}>{l.clipped && <CornerLeftDown size={12} aria-label="Clipped to the layer below" className="shrink-0 text-brand-deep" />}<Icon size={15} className="shrink-0 text-soft" /><span className="truncate">{l.name}</span></button>
      )}
      <IconButton icon={Pencil} size={13} tip="none" label={`Rename ${l.name}`} className={cx('size-7', quiet)} onClick={() => act.rename(l.id)} />
      <IconButton icon={l.locked ? Lock : LockOpen} size={14} tip="none" label={`${l.locked ? 'Unlock' : 'Lock'} ${l.name}`} className={cx('size-7', !l.locked && quiet)} onClick={() => editor().patchLayer(l.id, { locked: !l.locked })} />
      <IconButton icon={l.visible ? Eye : EyeOff} size={14} tip="none" label={`${l.visible ? 'Hide' : 'Show'} ${l.name}`} className="size-7" onClick={() => editor().patchLayer(l.id, { visible: !l.visible })} />
    </li>
  )
}, (a, b) => a.depth === b.depth && a.selected === b.selected && a.open === b.open && a.zone === b.zone && a.renaming === b.renaming && a.act === b.act
  && a.layer.id === b.layer.id && a.layer.name === b.layer.name && a.layer.kind === b.layer.kind && a.layer.locked === b.layer.locked && a.layer.visible === b.layer.visible && a.layer.clipped === b.layer.clipped && a.layer.parent === b.layer.parent && !a.layer.children === !b.layer.children)

export function LayersPanel() {
  const selection = useEditor((s) => s.selection)
  // Pages change on every commit, which is exactly when this list can change.
  const pages = useEditor((s) => s.pages)
  const loading = useEditor((s) => s.loading)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const [over, setOver] = useState<{ id: string; zone: Zone } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const drag = useRef<string[]>([])
  const selected = useMemo(() => new Set(selection?.ids), [selection])
  const tree = useMemo(() => editor().listObjects(), [pages, loading])

  const byId = useMemo(() => {
    const map = new Map<string, Layer>()
    const add = (list: Layer[]) => list.forEach((l) => { map.set(l.id, l); if (l.children) add(l.children) })
    add(tree)
    return map
  }, [tree])

  // Whatever is picked on the canvas is visible here, even deep inside a group.
  useEffect(() => {
    if (!selection?.nested) return
    const parents: string[] = []
    for (const id of selected) for (let p = byId.get(id)?.parent; p; p = byId.get(p)?.parent) parents.push(p)
    if (parents.some((p) => !opened.has(p))) setOpened((o) => new Set([...o, ...parents]))
  }, [selected, byId])

  const rows: { layer: Layer; depth: number }[] = []
  const flatten = (list: Layer[], depth: number) => list.forEach((layer) => { rows.push({ layer, depth }); if (layer.children && opened.has(layer.id)) flatten(layer.children, depth + 1) })
  flatten(tree, 0)

  // Handlers read the latest state from here, so rows only render when their own layer changes.
  const live = useRef({ selected, tree, over })
  live.current = { selected, tree, over }
  const act = useMemo<RowActions>(() => ({
    pick: (l, e) => {
      const { selected: ids, tree: top } = live.current
      const now = [...ids].filter((id) => top.some((t) => t.id === id))
      if (l.parent || !(e.shiftKey || e.ctrlKey || e.metaKey)) return editor().select([l.id])
      if (!e.shiftKey || !now.length) return editor().select(now.includes(l.id) ? now.filter((x) => x !== l.id) : [...now, l.id])
      const at = top.findIndex((t) => t.id === l.id), from = top.findIndex((t) => t.id === now[0]), to = top.findLastIndex((t) => now.includes(t.id))
      editor().select(top.slice(Math.min(at, from), Math.max(at, at < from ? to : from) + 1).map((t) => t.id))
    },
    toggle: (id) => setOpened((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n }),
    rename: setRenaming,
    dragStart: (l, e) => {
      e.stopPropagation()
      drag.current = live.current.selected.has(l.id) ? [...live.current.selected] : [l.id]
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', l.name)
    },
    dragOver: (l, e) => {
      if (!drag.current.length || drag.current.includes(l.id)) return
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect(), y = (e.clientY - r.top) / r.height
      const zone: Zone = l.children ? (y < 0.28 ? 'above' : y > 0.72 ? 'below' : 'inside') : y < 0.5 ? 'above' : 'below'
      if (live.current.over?.id !== l.id || live.current.over.zone !== zone) setOver({ id: l.id, zone })
    },
    drop: (e) => {
      e.preventDefault()
      const to = live.current.over
      if (to && drag.current.length) editor().moveLayers(drag.current, to.id, to.zone)
      if (to?.zone === 'inside') setOpened((o) => new Set([...o, to.id]))
      drag.current = []
      setOver(null)
    },
    dragEnd: () => { drag.current = []; setOver(null) },
  }), [])

  if (!rows.length) return <p className="py-6 text-center text-[13px] text-soft">This page has no elements yet</p>
  const none = !selection, locked = !!selection?.locked
  return (
    <>
      <div role="toolbar" aria-label="Layer actions" className="mb-2 flex items-center gap-0.5 border-b border-line pb-2">
        <IconButton icon={GroupIcon} size={16} label="Group layers" className="size-8" disabled={!selection?.canGroup || locked} onClick={() => editor().group()} />
        <IconButton icon={Ungroup} size={16} label="Ungroup layers" className="size-8" disabled={!selection?.canUngroup || locked} onClick={() => editor().ungroup()} />
        <IconButton icon={CopyPlus} size={16} label="Duplicate layers" className="size-8" disabled={none} onClick={() => void editor().duplicate()} />
        <IconButton icon={Trash2} size={16} label="Delete layers" className="size-8" disabled={none || locked} onClick={() => editor().remove()} />
        <span className="ml-auto text-xs tabular-nums text-soft">{selection && selection.ids.length > 1 ? `${selection.ids.length} selected` : `${byId.size} ${byId.size === 1 ? 'layer' : 'layers'}`}</span>
      </div>
      <ul aria-label="Layers, front to back" className="space-y-0.5">
        {rows.map(({ layer, depth }) => <Row key={layer.id} layer={layer} depth={depth} selected={selected.has(layer.id)} open={opened.has(layer.id)} zone={over?.id === layer.id ? over.zone : null} renaming={renaming === layer.id} act={act} />)}
      </ul>
    </>
  )
}
