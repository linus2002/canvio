import { useWork } from '@/stores/work'
import { Link } from 'react-router'
import { Button } from '@/components/ui'
import { Group } from '@/editor/sidebar/parts'
import { assetDrag } from '@/features/assets/workspace'
import { AssetFace } from '@/features/uploads/MediaGrid'
import { setActiveBrandKit, useActiveBrandKit, useLibrary } from '@/stores/library'
import type { Asset, BrandKit, BrandStyle } from '@/types'
import { COLOR_ROLES, SLOTS } from './kit'

/* Pieces the brand panels of all studios share. */

export function KitPicker() {
  const kit = useActiveBrandKit(), kits = useWork().brandKits
  if (!kit) return null
  return (
    <div className="mb-5 flex gap-2">
      <select aria-label="Brand kit" className="field" value={kit.id} onChange={(e) => setActiveBrandKit(e.target.value)}>{kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
      <Link to="/brand" className="grid shrink-0 place-items-center rounded-lg border border-field px-3 text-[13px] hover:bg-ground">Edit</Link>
    </div>
  )
}

export function KitColors({ kit, onPick, hint, keepFocus }: { kit: BrandKit; onPick: (c: string) => void; hint: string; keepFocus?: boolean }) {
  const rows = [...COLOR_ROLES.map((r) => ({ id: r.id as string, name: r.name, colors: kit.roles[r.id] })), ...kit.palettes.map((p) => ({ id: p.id, name: p.name, colors: p.colors }))].filter((r) => r.colors.length)
  return (
    <Group title="Colours">
      <div className="space-y-2">{rows.map((r) => (
        <div key={r.id} className="flex items-start gap-2"><span className="w-20 shrink-0 truncate pt-1.5 text-xs text-soft">{r.name}</span>
          <div className="flex flex-1 flex-wrap gap-1.5">{r.colors.map((c, i) => <button key={i} type="button" aria-label={`Apply ${r.name.toLowerCase()} ${c}`} title={c.toUpperCase()} onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined} onClick={() => onPick(c)} className="size-8 rounded-lg ring-1 ring-inset ring-ink/15" style={{ background: c }} />)}</div></div>
      ))}</div>
      <p className="mt-2 text-xs text-soft">{hint}</p>
    </Group>
  )
}

export const StyleCard = ({ style: s, onClick }: { style: BrandStyle; onClick?: () => void }) => {
  const face = <span className="block w-full rounded-lg p-3 text-left ring-1 ring-inset ring-ink/10" style={{ background: s.colors.background }}><span className="block truncate text-lg leading-tight" style={{ fontFamily: `"${s.fonts.heading}"`, fontWeight: 700, color: s.colors.heading }}>{s.name}</span><span className="mt-1 flex items-center gap-2 text-xs" style={{ fontFamily: `"${s.fonts.body}"`, color: s.colors.body }}><span className="h-1.5 w-8 rounded-full" style={{ background: s.colors.accent }} />Reading text</span></span>
  return onClick ? <button type="button" aria-label={`Apply style ${s.name}`} onClick={onClick} className="block w-full rounded-lg">{face}</button> : face
}

export function KitFiles({ kit, onUse, accepts = () => true }: { kit: BrandKit; onUse: (a: Asset) => void; accepts?: (a: Asset) => boolean }) {
  const assets = useLibrary((s) => s.assets)
  const groups = SLOTS.map((s) => ({ ...s, list: kit.files[s.id].map((id) => assets.find((a) => a.id === id)).filter((a): a is Asset => !!a && !a.trashedAt && accepts(a)) })).filter((g) => g.list.length)
  if (!groups.length) return <Group title="Logos and assets"><p className="text-[13px] text-soft">This kit has no files yet. <Link to="/brand" className="text-brand-deep underline">Add a logo</Link></p></Group>
  return <>{groups.map((g) => (
    <Group key={g.id} title={g.name}><div className="grid grid-cols-3 gap-2">{g.list.map((a) => <button key={a.id} type="button" aria-label={`Add ${a.name}`} title={a.name} onClick={() => onUse(a)} {...assetDrag([a.id])} className="aspect-square overflow-hidden rounded-lg paper bg-ground ring-1 ring-inset ring-ink/6 hover:ring-brand"><AssetFace asset={a} /></button>)}</div></Group>
  ))}</>
}

export const NoKit = () => <div className="py-6 text-center text-[13px] text-soft"><p className="mb-3">A brand kit keeps your colours, fonts and logos ready here.</p><Link to="/brand" className="font-medium text-brand-deep underline">Create a brand kit</Link></div>

export const Styles = ({ kit, onApply, onSave }: { kit: BrandKit; onApply: (s: BrandStyle) => void; onSave?: () => void }) => (
  <Group title="Styles">
    {kit.styles.length ? <div className="space-y-2">{kit.styles.map((s) => <StyleCard key={s.id} style={s} onClick={() => onApply(s)} />)}</div> : <p className="text-[13px] text-soft">A style applies colours and fonts together.</p>}
    {onSave && <Button size="sm" className="mt-2.5 w-full" onClick={onSave}>Save this page's look as a style</Button>}
  </Group>
)
