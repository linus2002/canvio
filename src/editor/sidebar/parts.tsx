import { Search } from 'lucide-react'
import type { ReactNode } from 'react'

export const PanelSearch = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) => (
  <label className="relative mb-4 block"><span className="sr-only">{placeholder}</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} /></label>
)

export const Group = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="mb-6"><div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-medium">{title}</h3>{action}</div>{children}</section>
)

export const More = ({ onClick, open, label }: { onClick: () => void; open: boolean; label?: string }) => <button type="button" aria-label={label} className="rounded text-xs text-brand-deep hover:underline" onClick={onClick}>{open ? 'Show less' : 'Show all'}</button>
