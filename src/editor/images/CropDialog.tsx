import { FabricImage } from 'fabric'
import { useEffect, useRef, useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { clamp, cx } from '@/utils'

interface Box { x: number; y: number; width: number; height: number }
const RATIOS: [string, number | null][] = [['Free', null], ['Original', 0], ['1:1', 1], ['4:5', 0.8], ['3:2', 1.5], ['16:9', 16 / 9], ['9:16', 9 / 16]]

/** Resizes from a corner or side while keeping the opposite edge still. */
export function dragBox(b: Box, handle: string, dx: number, dy: number, W: number, H: number, ratio: number | null): Box {
  if (handle === 'move') return { ...b, x: clamp(b.x + dx, 0, W - b.width), y: clamp(b.y + dy, 0, H - b.height) }
  const min = Math.min(20, W, H)
  let l = b.x, t = b.y, r = b.x + b.width, m = b.y + b.height
  if (handle.includes('w')) l = clamp(l + dx, 0, r - min)
  if (handle.includes('e')) r = clamp(r + dx, l + min, W)
  if (handle.includes('n')) t = clamp(t + dy, 0, m - min)
  if (handle.includes('s')) m = clamp(m + dy, t + min, H)
  if (ratio) {
    const roomX = handle.includes('w') ? r : W - l, roomY = handle.includes('n') ? m : H - t
    let w = handle === 'n' || handle === 's' ? (m - t) * ratio : r - l
    w = Math.min(w, roomX, roomY * ratio)
    const h = w / ratio
    if (handle.includes('w')) l = r - w; else r = l + w
    if (handle.includes('n')) t = m - h; else m = t + h
  }
  return { x: l, y: t, width: r - l, height: m - t }
}

export default function CropDialog({ onClose }: { onClose: () => void }) {
  const [img] = useState(() => { const o = editor().canvas.getActiveObject(); return o instanceof FabricImage ? o : null })
  const { width: W, height: H } = img?.getOriginalSize() ?? { width: 1, height: 1 }
  const [box, setBox] = useState<Box>(() => (img ? { x: img.cropX, y: img.cropY, width: Math.min(img.width, W), height: Math.min(img.height, H) } : { x: 0, y: 0, width: 1, height: 1 }))
  const [ratio, setRatio] = useState<number | null>(null)
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!img) onClose() }, [img, onClose])
  if (!img) return null

  const choose = (r: number | null) => {
    const v = r === 0 ? W / H : r
    setRatio(v)
    if (!v) return
    const width = Math.min(W, H * v), height = width / v
    setBox({ x: clamp(box.x + box.width / 2 - width / 2, 0, W - width), y: clamp(box.y + box.height / 2 - height / 2, 0, H - height), width, height })
  }
  const start = (handle: string) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const k = W / area.current!.clientWidth
    const from = { x: e.clientX, y: e.clientY, box }
    const move = (m: PointerEvent) => setBox(dragBox(from.box, handle, (m.clientX - from.x) * k, (m.clientY - from.y) * k, W, H, ratio))
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }
  const pct = (v: number, of: number) => `${(v / of) * 100}%`
  return (
    <Modal title="Crop photo" width={720} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { editor().crop(box); onClose() }}>Apply crop</Button></>}>
      <div className="mb-4 flex flex-wrap gap-1.5">{RATIOS.map(([l, r]) => { const v = r === 0 ? W / H : r; return <button key={l} type="button" aria-pressed={ratio === v} onClick={() => choose(r)} className={cx('h-8 rounded-lg border px-3 text-[13px]', ratio === v ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line hover:bg-ground')}>{l}</button> })}</div>
      <div className="grid place-items-center rounded-xl bg-shade p-5">
        <div ref={area} className="relative touch-none select-none overflow-hidden" style={{ width: `min(100%, calc(56dvh * ${W / H}))`, aspectRatio: `${W}/${H}` }}>
          <img src={img.getSrc()} alt="" className="size-full" draggable={false} />
          <div role="group" aria-label="Crop area. Use arrow keys to move it." tabIndex={0} onPointerDown={start('move')}
            onKeyDown={(e) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); const s = W / 100; setBox(dragBox(box, e.shiftKey ? 'se' : 'move', d[0] * s, d[1] * s, W, H, ratio)) } }}
            className="absolute cursor-move outline-2 outline-white" style={{ left: pct(box.x, W), top: pct(box.y, H), width: pct(box.width, W), height: pct(box.height, H), boxShadow: '0 0 0 9999px rgba(22,33,29,.62)' }}>
            {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => <span key={h} onPointerDown={start(h)} className="absolute grid size-6 place-items-center" style={{ cursor: `${h}-resize`, left: h.includes('w') ? -12 : h.includes('e') ? 'calc(100% - 12px)' : 'calc(50% - 12px)', top: h.includes('n') ? -12 : h.includes('s') ? 'calc(100% - 12px)' : 'calc(50% - 12px)' }}><span className="size-3 rounded-full bg-white shadow" /></span>)}
          </div>
        </div>
      </div>
      <p className="mt-2 text-[13px] tabular-nums text-soft">{Math.round(box.width)} × {Math.round(box.height)} pixels of the original photo</p>
    </Modal>
  )
}
