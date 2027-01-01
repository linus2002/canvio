import { useWork } from '@/stores/work'
import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Segmented } from '@/components/ui'
import { sizeOf } from '@/editor/pages/layout'
import { editor } from '@/editor/canvas/EditorController'
import { placeAssets } from '@/editor/canvas/placeAssets'
import { addStyledText } from '@/editor/elements/insert'
import { pageColors } from '@/features/ai/recolor'
import { applyColors, applyFonts, applyStyle, replaceColor, styleFromKit, textRoles } from '@/features/brand-kit/apply'
import { FONT_ROLES } from '@/features/brand-kit/kit'
import { KitColors, KitFiles, KitPicker, NoKit, Styles } from '@/features/brand-kit/parts'
import { DesignGrid } from '@/features/projects/DesignCard'
import { useEditor } from '@/stores/editor'
import { patchBrandKit, useActiveBrandKit } from '@/stores/library'
import { askText, toast } from '@/stores/ui'
import type { BrandKit, PageDoc } from '@/types'
import { backgroundColor, normalizeHex } from '@/utils/color'
import { Group } from './parts'

type Scope = 'page' | 'all'
const SIZE = { heading: 0.085, subheading: 0.05, body: 0.03, accent: 0.045 }

/** One change for all pages involved, so a single undo takes it back. */
function rework(scope: Scope, fn: (p: PageDoc, shortSide: number) => PageDoc): void {
  editor().flush()
  const { pages, pageId, base } = useEditor.getState()
  editor().applyPages(pages.map((p) => { const s = sizeOf(p, base); return scope === 'all' || p.id === pageId ? fn(p, Math.min(s.width, s.height)) : p }))
}

function Replace({ kit, scope }: { kit: BrandKit; scope: Scope }) {
  const { pages, pageId } = useEditor()
  const used = useMemo(() => [...new Set((scope === 'all' ? pages : pages.filter((p) => p.id === pageId)).flatMap(pageColors))].slice(0, 18), [pages, pageId, scope])
  const [from, setFrom] = useState<string | null>(null)
  const picked = from && used.includes(from) ? from : null
  return (
    <Group title="Replace a colour">
      <div className="flex flex-wrap gap-1.5">{used.map((c) => <button key={c} type="button" aria-pressed={picked === c} aria-label={`Replace ${c}`} title={c.toUpperCase()} onClick={() => setFrom(picked === c ? null : c)} className="size-8 rounded-full ring-1 ring-inset ring-ink/15 aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-brand" style={{ background: c }} />)}</div>
      {picked ? <div className="mt-3 flex items-center gap-2 rounded-lg bg-ground p-2.5"><span className="size-8 shrink-0 rounded-full ring-1 ring-inset ring-ink/15" style={{ background: picked }} /><ArrowRight size={15} className="shrink-0 text-soft" /><div className="flex flex-wrap gap-1.5">{[...new Set([...kit.colors, ...kit.palettes.flatMap((p) => p.colors)])].map((c) => <button key={c} type="button" aria-label={`With ${c}`} title={c.toUpperCase()} onClick={() => { rework(scope, (p) => replaceColor(p, picked, c)); setFrom(normalizeHex(c)) }} className="size-7 rounded-lg ring-1 ring-inset ring-ink/15" style={{ background: c }} />)}</div></div>
        : <p className="mt-2 text-xs text-soft">Pick a colour in use, then the brand colour to put in its place.</p>}
    </Group>
  )
}

export default function BrandPanel() {
  const kit = useActiveBrandKit()
  const { designs } = useWork(), selection = useEditor((s) => s.selection)
  const [scope, setScope] = useState<Scope>('page')
  if (!kit) return <NoKit />
  const templates = designs.filter((d) => d.isBrandTemplate && !d.trashedAt)
  const paint = (color: string) => { if (selection) editor().setFill({ type: 'color', color }); else void editor().setBackground({ type: 'color', color }) }
  const unit = () => { const s = useEditor.getState(); return Math.min(s.width, s.height) }
  const done = (what: string) => toast(`${what} applied to ${scope === 'all' ? 'all pages' : 'this page'}`, 'success', { label: 'Undo', run: () => editor().undo() })

  const save = async () => {
    const name = await askText({ title: 'Save as a style', label: 'Name', value: `Style ${kit.styles.length + 1}`, confirmLabel: 'Save style' })
    if (!name) return
    editor().flush()
    const { pages, pageId, width, height } = useEditor.getState(), page = pages.find((p) => p.id === pageId)!
    const base = styleFromKit(kit, name), roles = textRoles(page, Math.min(width, height))
    const texts: { role: string; font: string; color?: string }[] = [], shapes: string[] = []
    const walk = (list: Record<string, unknown>[]) => { for (const o of list) { if (o.type === 'Textbox') texts.push({ role: roles.get(String(o.id)) ?? 'body', font: String(o.fontFamily), color: typeof o.fill === 'string' ? normalizeHex(o.fill) ?? undefined : undefined }); else if (o.kind === 'shape' && typeof o.fill === 'string') shapes.push(o.fill); else walk((o.objects as Record<string, unknown>[] | undefined) ?? []) } }
    walk(page.objects as unknown as Record<string, unknown>[])
    const of = (r: string) => texts.find((t) => t.role === r)
    const heading = of('heading') ?? of('subheading'), body = of('body') ?? of('subheading') ?? heading
    await patchBrandKit(kit.id, { styles: [...kit.styles, { ...base, fonts: { heading: heading?.font ?? base.fonts.heading, subheading: of('subheading')?.font ?? heading?.font ?? base.fonts.subheading, body: body?.font ?? base.fonts.body, accent: base.fonts.accent }, colors: { background: normalizeHex(backgroundColor(page.background) ?? '') ?? base.colors.background, heading: heading?.color ?? base.colors.heading, body: body?.color ?? base.colors.body, accent: normalizeHex(shapes[0] ?? '') ?? base.colors.accent } }] })
    toast(`"${name}" saved to ${kit.name}`, 'success')
  }

  return (
    <>
      <KitPicker />
      <KitColors kit={kit} onPick={paint} hint={selection ? 'Colours the selected element.' : 'Colours the page background.'} />
      <Group title="Apply the brand">
        <Segmented label="Apply to" value={scope} onChange={setScope} options={[{ value: 'page', label: 'This page' }, { value: 'all', label: 'All pages' }]} />
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => { rework(scope, (p) => applyColors(p, kit)); done('Brand colours') }}>Brand colours</Button>
          <Button size="sm" onClick={() => { rework(scope, (p, s) => applyFonts(p, kit.fonts, kit.weights, s)); done('Brand fonts') }}>Brand fonts</Button>
        </div>
      </Group>
      <Replace kit={kit} scope={scope} />
      <Styles kit={kit} onApply={(s) => { rework(scope, (p, side) => applyStyle(p, s, kit.weights, side)); done(`"${s.name}"`) }} onSave={() => void save()} />
      <Group title="Add text">
        <div className="space-y-2">{FONT_ROLES.map((r) => <button key={r.id} type="button" aria-label={`Add ${r.name.toLowerCase()} text`} onClick={() => void addStyledText({ text: r.name, fontFamily: kit.fonts[r.id], fontWeight: kit.weights[r.id], fontSize: unit() * SIZE[r.id] })} className="flex w-full items-baseline justify-between gap-2 rounded-lg border border-line px-3 py-2.5 text-left hover:bg-ground"><span className="truncate text-lg" style={{ fontFamily: `"${kit.fonts[r.id]}"`, fontWeight: kit.weights[r.id] }}>{r.name}</span><span className="shrink-0 text-[11px] text-soft">{kit.fonts[r.id]}</span></button>)}</div>
      </Group>
      <KitFiles kit={kit} onUse={(a) => void placeAssets([a])} />
      {templates.length > 0 && <Group title="Brand templates"><div className="[&>div]:grid-cols-2"><DesignGrid designs={templates} /></div></Group>}
    </>
  )
}
