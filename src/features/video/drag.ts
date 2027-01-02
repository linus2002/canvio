/** Follows a pointer until it is let go. Small shakes of the hand do not count as a move. */
export function track(e: React.PointerEvent, onMove: (dx: number, m: PointerEvent) => void, onEnd: (moved: boolean) => void): void {
  e.preventDefault()
  e.stopPropagation()
  const { clientX: x, clientY: y } = e
  let moved = false
  const move = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 3) return; moved = true; onMove(m.clientX - x, m) }
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); onEnd(moved) }
  addEventListener('pointermove', move)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
}
