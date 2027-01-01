import { ChevronDown, Search } from 'lucide-react'
import { useState } from 'react'
import { Popover } from '@/components/ui'
import { UploadButton } from '@/features/uploads/DropZone'
import { FONT_ACCEPT } from '@/services/assets'
import { allFonts, fontFamily } from '@/services/fonts'
import { useActiveBrandKit } from '@/stores/library'
import { cx } from '@/utils'
import { MoreFonts } from './MoreFonts'

export function FontPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const [q, setQ] = useState('')
  const kit = useActiveBrandKit()
  const brand = new Set(kit ? Object.values(kit.fonts) : [])
  const fonts = allFonts().filter((f) => `${f.family} ${f.style}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(brand.has(b.family)) - Number(brand.has(a.family)))
  return (
    <Popover width={288} trigger={({ open, toggle }) => (
      <button type="button" aria-label={`Font: ${value}`} aria-expanded={open} onClick={toggle} className="flex h-9 w-40 shrink-0 items-center justify-between gap-2 rounded-lg border border-field px-3 text-[13px] hover:bg-ground"><span className="truncate">{value}</span><ChevronDown size={14} className="shrink-0" /></button>
    )}>
      <div className="sticky top-0 z-10 border-b border-line bg-white p-3">
        <label className="relative block"><span className="sr-only">Search fonts</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" /><input autoFocus className="field pl-9" placeholder="Search fonts or styles" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <ul className="p-1.5">
        {fonts.map((f) => <li key={f.family}><button type="button" aria-pressed={f.family === value} onClick={() => onChange(f.family)} className={cx('flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-ground', f.family === value && 'bg-brand-tint')}><span className="truncate text-[17px]" style={{ fontFamily: `"${f.family}"` }}>{f.family}</span><span className="shrink-0 text-[11px] text-soft">{brand.has(f.family) ? 'Brand' : f.style}</span></button></li>)}
        {!fonts.length && <li className="p-4 text-center text-[13px] text-soft">None of your fonts has that name</li>}
      </ul>
      <MoreFonts q={q} onUse={onChange} />
      <div className="border-t border-line p-3"><UploadButton variant="outline" accept={FONT_ACCEPT} label="Upload a font" className="w-full" onDone={(a) => onChange(fontFamily(a[0]))} /><p className="mt-2 text-[11px] text-soft">TTF, OTF, WOFF or WOFF2. Only upload fonts you are licensed to use.</p></div>
    </Popover>
  )
}
