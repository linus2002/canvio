import { Camera, MonitorUp, RectangleHorizontal } from 'lucide-react'
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { cx } from '@/utils'
import { arrange, keepIn, layoutOf, usualPlace, type Rect } from './layouts'
import { LiveVideo } from './Live'
import { openCamera, openScreen, setLook, useSession } from './session'

/** The picture as it will come out. The camera can be dragged until the recording starts, and in Video Studio afterwards. */
export function Stage({ children }: { children?: ReactNode }) {
  const { look, screen, camera, phase, deck, into } = useSession(), [free, setRatio] = useState(0.5625), ratio = deck ? deck.height / deck.width : free, [held, setHeld] = useState(false)
  const l = layoutOf(look.layout), { width: W, height: H } = look, setup = phase === 'setup', at = arrange(look, l.screen ? ratio : null, l.camera && (setup || !!camera))
  const box = (r: Rect) => ({ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%`, width: `${(r.w / W) * 100}%`, height: `${(r.h / H) * 100}%`, borderRadius: `${((Math.min(r.w, r.h) * r.round) / W) * 100}cqw` })
  const usual = usualPlace(look), movable = setup && !!usual && l.camera && !into
  const grab = (e: PointerEvent<HTMLDivElement>) => {
    if (!movable || e.button || (e.target as HTMLElement).closest('button')) return
    const frame = e.currentTarget.parentElement!.getBoundingClientRect(), from = look.camera.place ?? usual!, sx = e.clientX, sy = e.clientY, el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    setHeld(true)
    const move = (m: globalThis.PointerEvent) => setLook({ camera: { ...useSession.getState().look.camera, place: keepIn({ ...from, x: from.x + (m.clientX - sx) / frame.width, y: from.y + (m.clientY - sy) / frame.height }) } })
    const end = () => { setHeld(false); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end)
  }
  const nudge = (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    if (!d || !movable || e.target !== e.currentTarget) return
    e.preventDefault()
    const p = look.camera.place ?? usual!, by = e.shiftKey ? 0.05 : 0.01
    setLook({ camera: { ...look.camera, place: keepIn({ ...p, x: p.x + d[0] * by, y: p.y + d[1] * by }) } })
  }
  return (
    <div className="grid h-full w-full place-items-center [container-type:size]">
      <div data-testid="stage" className="relative overflow-hidden rounded-lg shadow-lg [container-type:inline-size]" style={{ width: `min(100cqw, ${(100 * W) / H}cqh)`, aspectRatio: `${W} / ${H}`, background: look.background }}>
        {at.screen && <div className={cx('absolute overflow-hidden', at.framed && 'shadow-xl')} style={box(at.screen)}>
          {screen
            ? <LiveVideo stream={screen} label={deck ? 'The slide' : 'What is being shared'} onRatio={deck ? undefined : setRatio} className="size-full object-contain" />
            : <div className="grid size-full place-items-center bg-shade text-white"><div className="flex flex-col items-center gap-3 p-3 text-center"><MonitorUp size={26} className="max-sm:hidden" /><p className="max-w-64 text-[13px] text-white/85 max-sm:hidden">Pick a browser tab, a window or your whole screen. Nothing is recorded yet.</p>{setup && <Button variant="primary" icon={MonitorUp} onClick={() => void openScreen()}>Choose what to record</Button>}</div></div>}
        </div>}
        {at.camera && <div
          role={movable ? 'group' : undefined} aria-label={movable ? 'Camera position. Use the arrow keys to move it' : undefined} tabIndex={movable ? 0 : undefined} data-testid="camera"
          onPointerDown={grab} onKeyDown={nudge} style={{ ...box(at.camera), ...(at.screen && look.layout !== 'side' ? { outline: `${(6 / W) * 100}cqw solid #fff` } : {}) }}
          className={cx('absolute overflow-hidden bg-[#3a1160] text-white', movable && 'touch-none', movable && (held ? 'cursor-grabbing' : 'cursor-grab'), movable && 'focus-visible:ring-4 focus-visible:ring-brand')}>
          {camera
            ? <LiveVideo stream={camera} label="Your camera" className={cx('pointer-events-none size-full object-cover', look.camera.mirror && '-scale-x-100')} />
            : <div className="grid size-full place-items-center"><button type="button" onClick={() => void openCamera()} className="flex flex-col items-center gap-1 rounded-lg p-2 text-xs font-medium hover:bg-white/10"><Camera size={18} /><span className="max-sm:sr-only">Turn camera on</span></button></div>}
        </div>}
        {!at.screen && !at.camera && <div className="absolute inset-0 grid place-items-center text-white/70"><RectangleHorizontal size={28} /></div>}
        {children}
      </div>
    </div>
  )
}
