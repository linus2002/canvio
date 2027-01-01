import { useId } from 'react'
import { arrange, newLook, type Look, type LayoutId } from './layouts'

/** A small drawing of a layout, made with the same sums as the real picture. */
export function Scheme({ layout, size, className }: { layout: LayoutId; size?: { width: number; height: number }; className?: string }) {
  const id = useId(), look: Look = newLook(layout, size), { width: W, height: H } = look, at = arrange(look, layout === 'camera' ? null : 0.5625, layout !== 'screen' && layout !== 'demo'), s = Math.min(W, H)
  const { screen: a, camera: c } = at
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden className={className}>
      <rect width={W} height={H} rx={s * 0.05} fill={layout === 'camera' ? '#ffb8ea' : look.background} />
      {a && <g>
        <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={at.framed ? s * 0.035 : s * 0.05} fill="#f1e8ff" />
        <rect x={a.x} y={a.y} width={a.w} height={a.h * 0.13} rx={s * 0.035} fill="#d9c2fb" />
        {[0.3, 0.45, 0.6].map((y, i) => <rect key={y} x={a.x + a.w * 0.1} y={a.y + a.h * y} width={a.w * [0.5, 0.62, 0.38][i]} height={a.h * 0.06} rx={a.h * 0.03} fill={i ? '#cdb2f5' : '#9a4bec'} />)}
      </g>}
      {c && <g>
        <clipPath id={id}><rect x={c.x} y={c.y} width={c.w} height={c.h} rx={Math.min(c.w, c.h) * c.round} /></clipPath>
        <g clipPath={`url(#${id})`}>
          <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#ff8fdc" />
          <circle cx={c.x + c.w / 2} cy={c.y + c.h * 0.42} r={Math.min(c.w, c.h) * 0.18} fill="#4b00a8" />
          <ellipse cx={c.x + c.w / 2} cy={c.y + c.h} rx={Math.min(c.w, c.h) * 0.36} ry={c.h * 0.34} fill="#4b00a8" />
        </g>
      </g>}
    </svg>
  )
}
