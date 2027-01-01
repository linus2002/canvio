import { PaintBucket, Scaling } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Slider, Toggle } from '@/components/ui'
import { editor } from '@/editor/canvas/EditorController'
import { TRANSITIONS, TRANSITION_SECONDS } from '@/features/animation/engine'
import { useEditor } from '@/stores/editor'
import type { PageDoc, TransitionKind } from '@/types'
import { pageTitle } from './layout'

/** How a page arrives and how long it stays, in presentations and videos. */
export function PageTiming({ page }: { page: PageDoc }) {
  const several = useEditor((s) => s.pages.length > 1)
  const put = (patch: Partial<Pick<PageDoc, 'transition' | 'transitionDuration' | 'duration'>>) => editor().patchPage(page.id, patch)
  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-4 text-[13px]">Transition in<select className="field w-36" value={page.transition} onChange={(e) => put({ transition: e.target.value as TransitionKind })}>{TRANSITIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
      {page.transition !== 'none' && <Slider label="Transition lasts" min={0.2} max={3} step={0.1} value={page.transitionDuration ?? TRANSITION_SECONDS} format={(v) => `${v.toFixed(1)} s`} onChange={(transitionDuration) => put({ transitionDuration })} />}
      <Slider label="Time on screen" min={1} max={30} step={0.5} value={page.duration} format={(v) => `${v.toFixed(1)} s`} onChange={(duration) => put({ duration })} />
      {several && <Button size="sm" onClick={() => editor().patchPage('all', { transition: page.transition, transitionDuration: page.transitionDuration, duration: page.duration })}>Use on all pages</Button>}
    </div>
  )
}

export function PageSettings({ page }: { page: PageDoc }) {
  const width = useEditor((s) => s.width), height = useEditor((s) => s.height)
  const index = useEditor((s) => s.pages.indexOf(page)), title = pageTitle(page) || `Page ${index + 1}`
  const [name, setName] = useState(title)
  useEffect(() => setName(title), [page.id, title])
  const rename = () => { const next = name.trim(); if (!next) setName(title); else if (next !== title) editor().patchPage(page.id, { name: next }) }
  return (
    <div className="space-y-6">
      <label className="block text-[13px]"><span className="mb-1 block text-soft">Page name</span><input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
      <Button className="w-full" icon={PaintBucket} onClick={() => editor().editBackground()}>Change background</Button>
      <section><h3 className="mb-2 text-[13px] font-medium">Transition and timing</h3><PageTiming page={page} /></section>
      <Toggle label="Hide this page" hint="Left out when presenting, and not ticked when you download" checked={!!page.hidden} onChange={(hidden) => editor().patchPage(page.id, { hidden: hidden || undefined })} />
      <Toggle label="Lock this page" hint="Nothing on it can be changed until it is unlocked" checked={!!page.locked} onChange={(locked) => editor().patchPage(page.id, { locked: locked || undefined })} />
      <section className="border-t border-line pt-5"><p className="mb-2 text-[13px] text-soft">{width} × {height} pixels{page.size ? ', a size of its own' : ', like the whole design'}.</p><Button size="sm" icon={Scaling} onClick={() => useEditor.setState({ dialog: 'resizePage' })}>Resize design</Button></section>
    </div>
  )
}
