import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

/* Small building blocks of the settings panel. */

export const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex items-center justify-between gap-4 text-[13px]">{label}{children}</div>
export const pct = (v: number) => `${Math.round(v * 100)}%`
export const secs = (v: number) => `${v.toFixed(1)} s`
export const deg = (v: number) => `${Math.round(v)}°`

/** What is inside is only made while it is open. */
export function Section({ title, open = false, mark, children }: { title: string; open?: boolean; /** Something in here is in use. */ mark?: boolean; children: React.ReactNode }) {
  const [on, setOn] = useState(open)
  return (
    <details open={on} onToggle={(e) => setOn(e.currentTarget.open)} className="group/section border-t border-line pt-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded text-[13px] font-medium">{title}{mark && <span className="size-1.5 rounded-full bg-brand" title="In use" />}<ChevronDown size={16} className="ml-auto text-soft transition-transform group-open/section:rotate-180" /></summary>
      {on && <div className="space-y-4 pt-3">{children}</div>}
    </details>
  )
}
export const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) => (
  <Row label={label}><select aria-label={label} className="field w-36" value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Row>
)
