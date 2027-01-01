import { useEffect, useRef } from 'react'
import { useEditor } from '@/stores/editor'
import { useTheme } from '@/services/theme'
import { niceStep } from '@/editor/elements/charts'
import { perMm } from '@/features/print/units'

const SIZE = 22

export function Rulers() {
  const top = useRef<HTMLCanvasElement>(null)
  const left = useRef<HTMLCanvasElement>(null)
  const view = useEditor((s) => s.view)
  const selection = useEditor((s) => s.selection), dark = useTheme((s) => s.dark), print = useEditor((s) => s.base.print)
  // How many design pixels one step of the shown unit is.
  const unit = !print || print.unit === 'px' ? 1 : print.unit === 'mm' ? perMm(print) : print.unit === 'cm' ? perMm(print) * 10 : print.ppi
  useEffect(() => {
    const draw = (el: HTMLCanvasElement | null, axis: 'x' | 'y') => {
      if (!el) return
      const dpr = devicePixelRatio
      const len = axis === 'x' ? el.clientWidth : el.clientHeight
      el.width = (axis === 'x' ? len : SIZE) * dpr
      el.height = (axis === 'x' ? SIZE : len) * dpr
      const g = el.getContext('2d')!
      g.scale(dpr, dpr)
      if (axis === 'y') { g.rotate(Math.PI / 2); g.scale(1, -1) }
      const origin = view[axis]
      if (selection) {
        const [s, w] = axis === 'x' ? [selection.left, selection.width] : [selection.top, selection.height]
        g.fillStyle = dark ? 'rgba(185,138,255,0.28)' : 'rgba(113,0,214,0.16)'
        g.fillRect(origin + s * view.zoom, 0, w * view.zoom, SIZE)
      }
      const scale = view.zoom * unit, step = niceStep((90 / scale) * 4)
      g.fillStyle = dark ? '#b6aac6' : '#55635d'
      g.strokeStyle = dark ? '#6d5f83' : '#a3afa9'
      g.font = '10px Poppins'
      g.beginPath()
      const from = Math.floor(-origin / scale / step)
      for (let n = from, v = n * step; v * scale + origin < len; v = ++n * step) {
        const p = Math.round(v * scale + origin) + 0.5
        g.moveTo(p, 8)
        g.lineTo(p, SIZE)
        for (let i = 1; i < 5; i++) { const q = p + (i * step * scale) / 5; g.moveTo(q, SIZE - 5); g.lineTo(q, SIZE) }
        const name = String(Math.round(v * 1000) / 1000)
        if (axis === 'x') g.fillText(name, p + 3, 12)
        else { g.save(); g.translate(p + 3, 5); g.scale(1, -1); g.fillText(name, 0, 0); g.restore() }
      }
      g.stroke()
    }
    const all = () => { draw(top.current, 'x'); draw(left.current, 'y') }
    all()
    const ro = new ResizeObserver(all)
    if (top.current) ro.observe(top.current)
    if (left.current) ro.observe(left.current)
    return () => ro.disconnect()
  }, [view, selection, dark, unit])
  return (
    <div aria-hidden className="pointer-events-none">
      <canvas ref={top} className="absolute inset-x-0 top-0 w-full border-b border-line bg-card" style={{ height: SIZE }} />
      <canvas ref={left} className="absolute inset-y-0 left-0 h-full border-r border-line bg-card" style={{ width: SIZE }} />
      <span className="absolute left-0 top-0 border-b border-r border-line bg-card" style={{ width: SIZE, height: SIZE }} />
    </div>
  )
}
