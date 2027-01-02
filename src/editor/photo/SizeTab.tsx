import { useEffect, useState } from 'react'
import { Button, NumberField, Segmented } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { toast } from '@/stores/ui'
import { cx, errorMessage } from '@/utils'
import { LONGEST, NO_ROOM, type Lab, type Room } from './lab'

const SHAPES: [string, number][] = [['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['2:3', 2 / 3], ['9:16', 9 / 16], ['3:2', 3 / 2], ['4:3', 4 / 3], ['16:9', 16 / 9]]
const SIDES: [keyof Room, string][] = [['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']]
type From = 'photo' | 'color' | 'clear'

/** The room a photo needs on its sides to get another shape without losing anything. */
export function roomFor(w: number, h: number, ratio: number): Room {
  const across = Math.max(0, Math.round(h * ratio) - w), down = Math.max(0, Math.round(w / ratio) - h)
  return { left: Math.floor(across / 2), right: Math.ceil(across / 2), top: Math.floor(down / 2), bottom: Math.ceil(down / 2) }
}

/** More room around the photo, fewer or more pixels. */
export function SizeTab({ lab, cell }: { lab: Lab; cell: boolean }) {
  const [from, setFrom] = useState<From>('photo'), [color, setColor] = useState('#ffffff'), busy = !!lab.busy, room = lab.plan ?? NO_ROOM, some = Object.values(room).some((v) => v > 0)
  const small = Math.max(lab.w, lab.h), go = (job: Promise<unknown>) => void job.catch((e) => toast(errorMessage(e), 'error'))
  useEffect(() => () => lab.planned(null), [lab])
  return <div className="space-y-6">
    {!cell && <div className="space-y-2.5">
      <h3 className="text-[13px] font-medium">Add room around the photo</h3>
      <div role="group" aria-label="Shape to reach" className="grid grid-cols-4 gap-1.5">{SHAPES.map(([name, r]) => { const need = roomFor(lab.w, lab.h, r), on = some && SIDES.every(([k]) => need[k] === room[k]), same = !Object.values(need).some((v) => v > 1); return <button key={name} type="button" aria-pressed={on} disabled={busy || same} title={same ? 'The photo has this shape already' : undefined} onClick={() => lab.planned(on ? null : need)} className={cx('h-8 rounded-lg border text-xs disabled:opacity-40', on ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{name}</button> })}</div>
      <div className="grid grid-cols-2 gap-2">{SIDES.map(([k, name]) => <NumberField key={k} label={name} suffix="px" digits={0} min={0} max={LONGEST} disabled={busy} value={room[k]} onCommit={(v) => lab.planned({ ...room, [k]: Math.round(v) })} />)}</div>
      <Segmented label="What goes in the new room" value={from} onChange={setFrom} options={[{ value: 'photo', label: 'Continue it' }, { value: 'color', label: 'Colour' }, { value: 'clear', label: 'Empty' }]} />
      {from === 'color' && <div className="flex items-center justify-between text-[13px] text-soft">Colour of the room<PaintButton solidOnly label="Colour of the new room" value={{ type: 'color', color }} onChange={(p) => p?.type === 'color' && setColor(p.color)} /></div>}
      {from === 'photo' && <p className="text-xs text-soft">The new room is filled with pieces of this photo. It works best for skies, walls, grass and sand.</p>}
      <Button size="sm" variant="primary" className="w-full" disabled={busy || !some} onClick={() => go(lab.extend(room, from === 'color' ? { color } : from))}>Add room</Button>
    </div>}
    <div className="space-y-2.5">
      <h3 className="text-[13px] font-medium">Number of pixels</h3>
      <div className="grid grid-cols-2 gap-2"><NumberField label="Width" suffix="px" digits={0} min={16} max={small === lab.w ? LONGEST : Math.floor((LONGEST * lab.w) / lab.h)} disabled={busy} value={lab.w} onCommit={(v) => lab.scale(v / lab.w)} /><NumberField label="Height" suffix="px" digits={0} min={16} max={small === lab.h ? LONGEST : Math.floor((LONGEST * lab.h) / lab.w)} disabled={busy} value={lab.h} onCommit={(v) => lab.scale(v / lab.h)} /></div>
      <p className="text-xs text-soft">The photo keeps its shape and its place in the design. Fewer pixels make smaller files.</p>
    </div>
    <div className="space-y-2.5">
      <h3 className="text-[13px] font-medium">Enlarge with more detail</h3>
      <div className="grid grid-cols-2 gap-1.5">{([2, 4] as const).map((n) => <Button key={n} size="sm" disabled={busy || small * n > LONGEST} title={small * n > LONGEST ? `The result would be larger than ${LONGEST} pixels` : undefined} onClick={() => go(lab.enlarge(n))}>{n}× larger</Button>)}</div>
      <p className="text-xs text-soft">{small * 2 > LONGEST ? `This photo is large already. Up to ${LONGEST / 2} pixels can be made twice as large.` : 'A model on this computer draws sharper edges than plain scaling. It cannot bring back what was never in the photo. Without a graphics card it takes minutes; you can stop it.'}</p>
    </div>
  </div>
}
