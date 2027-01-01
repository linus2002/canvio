import { Check, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Popover } from '@/components/ui'
import { cx } from '@/utils'
import { CATEGORIES } from './categories'
import { COLORS } from './color'
import { PROVIDERS } from './feed'
import { countFilters, offers } from './filtering'
import { collections, sells, sources } from './providers/server'
import { setFilters, useDiscover } from './state'
import type { Filters } from './types'

type Choice<K extends keyof Filters> = { value: NonNullable<Filters[K]>; label: string }
/** `[title, filter, choices]`. The panel shows the ones that fit what somebody is looking at. */
const row = <K extends keyof Filters>(title: string, key: K, options: Choice<K>[], hint?: string) => ({ title, key, options, hint })
const BEFORE = [row('Orientation', 'orientation', [{ value: 'landscape', label: 'Wide' }, { value: 'portrait', label: 'Tall' }, { value: 'square', label: 'Square' }])]
const AFTER = [
  row('Style', 'look', [{ value: 'flat', label: 'Flat' }, { value: 'outline', label: 'Outline' }, { value: '3d', label: '3D' }, { value: 'gradient', label: 'Gradient' }, { value: 'cartoon', label: 'Cartoon' }, { value: 'minimal', label: 'Minimalist' }, { value: 'hand', label: 'Hand drawn' }, { value: 'retro', label: 'Retro' }]),
  row('Lines', 'line', [{ value: 'outline', label: 'Outline' }, { value: 'filled', label: 'Filled' }]),
  row('Movement', 'moving', [{ value: 'moving', label: 'Moving' }, { value: 'still', label: 'Still' }]),
  row('People', 'people', [{ value: 'with', label: 'With people' }, { value: 'without', label: 'Without people' }], 'Judged by how the photo is described.'),
  row('Background', 'backdrop', [{ value: 'plain', label: 'Plain and white' }]),
  row('Size', 'size', [{ value: 'hd', label: 'HD or larger' }, { value: 'large', label: 'Very large' }]),
  row('Length', 'length', [{ value: 'short', label: 'Up to 15 s' }, { value: 'medium', label: '15 to 60 s' }, { value: 'long', label: 'Over a minute' }]),
]
const LICENCE = row('Licence', 'credit', [{ value: 'public', label: 'Public domain' }, { value: 'free', label: 'No credit needed' }, { value: 'credit', label: 'Credit needed' }])
const FORMAT = row('Format', 'format', [{ value: 'svg', label: 'Vector' }, { value: 'photo', label: 'JPG, PNG' }, { value: 'gif', label: 'GIF' }, { value: 'video', label: 'Video' }, { value: 'audio', label: 'Audio' }])
const TIER = row('Price', 'tier', [{ value: 'free', label: 'Free' }, { value: 'paid', label: 'Premium' }])

function Row<T extends string>({ title, value, options, hint, onPick }: { title: string; value: T | null | undefined; options: { value: T; label: string }[]; hint?: string; onPick: (v: T | undefined) => void }) {
  return (
    <fieldset className="mb-4"><legend className="mb-1.5 text-[13px] font-medium">{title}</legend><div className="flex flex-wrap gap-1.5">
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onPick(value === o.value ? undefined : o.value)} className={cx('h-8 rounded-full border px-3 text-[13px]', value === o.value ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-field hover:bg-ground')}>{o.label}</button>)}
    </div>{hint && <p className="mt-1.5 text-xs text-soft">{hint}</p>}</fieldset>
  )
}

export function FilterMenu() {
  const { filters: f, type: chosen, topic, q } = useDiscover(), type = topic?.type ?? chosen, n = countFilters(f, type), [, ready] = useState(false)
  // Libraries that are not connected are not offered.
  useEffect(() => { void sources().then(() => ready(true)) }, [])
  const set = (k: keyof Filters, v: string | undefined) => setFilters({ ...f, [k]: v })
  const rows = (list: { title: string; key: keyof Filters; options: { value: string; label: string }[]; hint?: string }[]) => list.filter((r) => offers(r.key, type)).map((r) => <Row key={r.key} title={r.title} value={f[r.key]} options={r.options} hint={r.hint} onPick={(v) => set(r.key, v)} />)
  const from = PROVIDERS.filter((p) => (type ? p.types().includes(type) : p.types().length)), sets = collections()
  return (
    <Popover align="end" width={312} panelClass="!max-h-[max(280px,calc(100dvh-190px))]" trigger={({ open, toggle }) => (
      <button type="button" aria-label={n ? `Filters, ${n} on` : 'Filters'} aria-expanded={open} onClick={toggle} className={cx('relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-ground', n ? 'text-brand-deep' : 'text-soft')}>
        <SlidersHorizontal size={17} />{n > 0 && <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-brand text-[10px] font-medium text-white">{n}</span>}
      </button>
    )}>
      <div role="group" aria-label="Search filters" className="p-4">
        {q && <Row title="Type" value={chosen} options={CATEGORIES.map((c) => ({ value: c.type, label: c.title }))} onPick={(v) => useDiscover.setState({ type: v ?? null })} />}
        {rows(BEFORE)}
        {offers('color', type) && <fieldset className="mb-4"><legend className="mb-1.5 text-[13px] font-medium">Colour</legend><div className="flex flex-wrap gap-2">
          {COLORS.map((c) => <button key={c.id} type="button" aria-label={c.id} title={c.id} aria-pressed={f.color === c.id} onClick={() => set('color', f.color === c.id ? undefined : c.id)} className={cx('grid size-7 place-items-center rounded-full ring-1 ring-inset ring-ink/15', f.color === c.id && 'outline-2 outline-offset-2 outline-brand')} style={{ background: c.css }}>{f.color === c.id && <Check size={14} className={['white', 'yellow', 'orange', 'pink'].includes(c.id) ? 'text-[#1b1226]' : 'text-white'} />}</button>)}
        </div></fieldset>}
        {rows(AFTER)}
        {type === 'icon' && sets.length > 0 && <label className="mb-4 block text-[13px]"><span className="mb-1.5 block font-medium">Icon collection</span><select className="field" value={f.collection ?? ''} onChange={(e) => set('collection', e.target.value || undefined)}><option value="">All collections</option>{sets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {sells() && rows([TIER])}
        {from.length > 1 && <Row title="Library" value={f.provider} options={from.map((p) => ({ value: p.id, label: p.name }))} onPick={(v) => set('provider', v)} />}
        {rows([LICENCE, FORMAT])}
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3"><p className="text-xs text-soft">{sells() ? 'Premium pieces carry a label.' : 'Nothing here costs money. Some makers ask to be named.'}</p><button type="button" disabled={!n} onClick={() => setFilters({})} className="shrink-0 rounded text-[13px] text-brand-deep hover:underline disabled:opacity-40">Clear</button></div>
      </div>
    </Popover>
  )
}
