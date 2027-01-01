import { Eye, MousePointerClick, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PLAY_DEFAULTS } from '@shared/play.mjs'
import { safeUrl, videoFrame } from '@shared/player.mjs'
import { Button, IconButton, Segmented, Slider, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { pageName } from '@/editor/pages/layout'
import { UploadButton } from '@/features/uploads/DropZone'
import { useEditor, type SelectionInfo } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import type { BlockSpec, Interaction, PageDoc, PlaySpec, PopupSpec, Trigger } from '@/types'
import { aims, deedLabel, deedsFor, newAct, triggersFor, wants, withDeed } from './deeds'
import { POPUP, popupPage } from './pieces'
import { makeInteractive } from './setup'
import { elementName } from './words'

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block text-[13px]"><span className="mb-1 block text-soft">{label}</span>{children}</label>
/** Typed text is kept when leaving the field, so every letter is not a change of its own. */
function Typed({ label, value, onCommit, placeholder, long, max = 2000, check }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; long?: boolean; max?: number; check?: (v: string) => string | null }) {
  const [draft, setDraft] = useState(value), wrong = check?.(draft.trim())
  useEffect(() => setDraft(value), [value])
  // Selecting something else can take the field away before it is left, so what was typed is kept then too.
  const last = useRef({ draft, value, onCommit })
  useEffect(() => { last.current = { draft, value, onCommit } })
  useEffect(() => () => { const l = last.current; if (l.draft.trim() !== l.value) l.onCommit(l.draft.trim()) }, [])
  const shared = { className: `field ${long ? 'min-h-20 resize-y' : ''}`, value: draft, placeholder, maxLength: max, 'aria-invalid': wrong ? true : undefined, onBlur: () => { if (draft.trim() !== value) onCommit(draft.trim()) } }
  return <Row label={label}>{long ? <textarea {...shared} onChange={(e) => setDraft(e.target.value)} /> : <input {...shared} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />}{wrong && <span className="mt-1 block text-xs text-danger">{wrong}</span>}</Row>
}

function FilePick({ label, type, value, onPick }: { label: string; type: 'audio' | 'video'; value?: string; onPick: (id: string | undefined) => void }) {
  const all = useLibrary((s) => s.assets), files = all.filter((a) => a.type === type && !a.trashedAt)
  return <div className="space-y-2">
    <Row label={label}><select className="field" value={files.some((a) => a.id === value) ? value : ''} onChange={(e) => onPick(e.target.value || undefined)}><option value="">{files.length ? 'Choose from your library' : 'Nothing in your library yet'}</option>{files.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Row>
    <UploadButton size="sm" variant="outline" multiple={false} label="Upload a file" accept={type === 'audio' ? 'audio/*' : 'video/mp4,video/webm'} onDone={(a) => { const f = a.find((x) => x.type === type); if (f) onPick(f.id) }} />
  </div>
}

function Act({ a, n, s, page, pages, put, drop }: { a: Interaction; n: number; s: SelectionInfo; page: PageDoc; pages: PageDoc[]; put: (a: Interaction) => void; drop: () => void }) {
  const triggers = triggersFor(s), deeds = deedsFor(s, page, pages), missing = wants(a, page, pages), popups = pages.filter((p) => p.popup), self = s.ids[0]
  const list = page.objects.filter((o) => o.id && (a.do !== 'video' || o.block)), chosen = a.ids?.length ? a.ids : a.do === 'video' ? [] : [self]
  const pick = (id: string, on: boolean) => { const ids = on ? [...chosen, id] : chosen.filter((x) => x !== id); put({ ...a, ids: ids.length && !(ids.length === 1 && ids[0] === self) ? ids : undefined }) }
  return (
    <li className="space-y-3 rounded-xl border border-line p-3" aria-label={`Interaction ${n}`}>
      <div className="flex items-end gap-2">
        <div className="flex-1"><Row label="When"><select className="field" value={a.on} onChange={(e) => put({ ...a, on: e.target.value as Trigger })}>{triggers.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}{!triggers.some((t) => t.value === a.on) && <option value={a.on}>After its animation</option>}</select></Row></div>
        <IconButton icon={Trash2} label="Remove this interaction" tip="none" onClick={drop} />
      </div>
      <Row label="Do this"><select className="field" value={a.do} onChange={(e) => put(withDeed(a, e.target.value as Interaction['do']))}>
        {[...new Set(deeds.map((d) => d.group))].map((g) => <optgroup key={g} label={g}>{deeds.filter((d) => d.group === g).map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</optgroup>)}
        {!deeds.some((d) => d.value === a.do) && <option value={a.do}>{deedLabel(a.do)}</option>}
      </select></Row>
      {a.do === 'page' && <Row label="Page"><select className="field" value={a.page ?? ''} onChange={(e) => put({ ...a, page: e.target.value || undefined })}><option value="">Choose a page</option>{pages.map((p, i) => !p.popup && <option key={p.id} value={p.id}>{i + 1}. {pageName(p, i)}{p.hidden ? ' (hidden)' : ''}</option>)}</select></Row>}
      {a.do === 'section' && <Row label="Section"><select className="field" value={a.section ?? ''} onChange={(e) => put({ ...a, section: e.target.value || undefined })}><option value="">Choose a section</option>{[...new Set(pages.map((p) => p.section).filter(Boolean))].map((x) => <option key={x} value={x}>{x}</option>)}</select></Row>}
      {a.do === 'popup' && <div className="space-y-2"><Row label="Popup"><select className="field" value={a.page ?? ''} onChange={(e) => put({ ...a, page: e.target.value || undefined })}><option value="">Choose a popup</option>{popups.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Row>
        <Button size="sm" icon={Plus} onClick={() => { const { base } = useEditor.getState(), fresh = popupPage(`Popup ${popups.length + 1}`, base); put({ ...a, page: fresh.id }); editor().addPage(pages.at(-1)!.id, fresh) }}>Make a new popup</Button></div>}
      {a.do === 'url' && <Typed label="Web address" value={a.url ?? ''} placeholder="https://" check={(v) => (v && !safeUrl(v) ? 'Use a web address, an email address (mailto:) or a phone number (tel:)' : null)} onCommit={(v) => put({ ...a, url: (v && safeUrl(v)) || undefined })} />}
      {a.do === 'tip' && <Typed long label="Words in the tooltip" value={a.text ?? ''} max={400} onCommit={(v) => put({ ...a, text: v || undefined })} />}
      {a.do === 'sound' && <><FilePick label="Sound" type="audio" value={a.assetId} onPick={(assetId) => put({ ...a, assetId })} />{(a.on === 'load' || a.on === 'enter') && <p className="text-xs text-soft">Browsers keep sounds quiet until someone has clicked once.</p>}</>}
      {aims(a.do) && <fieldset className="text-[13px]"><legend className="mb-1 text-soft">{a.do === 'video' ? 'Which one' : 'Which elements'}</legend>
        {list.length ? <div className="thin-scroll max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-line p-1.5">{[...list].reverse().map((o) => <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-ground"><input type="checkbox" className="accent-brand" checked={chosen.includes(o.id!)} onChange={(e) => pick(o.id!, e.target.checked)} /><span className="truncate">{o.id === self ? `${elementName(o)} (this one)` : elementName(o)}</span></label>)}</div> : <p className="text-soft">Add a video or sound to this page first.</p>}
      </fieldset>}
      {a.on === 'click' && a.ask === undefined && <button type="button" className="rounded text-xs text-brand-deep hover:underline" onClick={() => put({ ...a, ask: 'Are you sure?' })}>Ask for confirmation first</button>}
      {a.ask !== undefined && <div className="space-y-1"><Typed label="Question to confirm" value={a.ask} max={200} onCommit={(v) => put({ ...a, ask: v || undefined })} /><button type="button" className="rounded text-xs text-brand-deep hover:underline" onClick={() => put({ ...a, ask: undefined })}>Do not ask</button></div>}
      {missing && <p className="flex items-center gap-1.5 text-xs text-warn"><TriangleAlert size={13} className="shrink-0" />{missing}</p>}
    </li>
  )
}

function Element({ s, page, pages }: { s: SelectionInfo; page: PageDoc; pages: PageDoc[] }) {
  // Changes are shown at once; the canvas reports them back a moment later.
  const [acts, setActs] = useState(s.act)
  useEffect(() => setActs(s.act), [s.act])
  const ed = editor(), save = (act: Interaction[]) => { setActs(act); ed.setInteractive(s.ids[0], { act }) }, fallback = triggersFor(s)[0].value
  return <div className="space-y-5">
    {s.block && <><Control b={s.block} id={s.ids[0]} /><hr className="border-line" /></>}
    <section><h3 className="mb-2 text-[13px] font-medium">What it does</h3>
      {acts.length > 0 && <ul className="mb-3 space-y-3">{acts.map((a, i) => <Act key={a.id} {...{ a, s, page, pages }} n={i + 1} put={(next) => save(acts.map((x) => (x.id === a.id ? next : x)))} drop={() => save(acts.filter((x) => x.id !== a.id))} />)}</ul>}
      <Button size="sm" icon={Plus} variant={acts.length ? 'outline' : 'soft'} className={acts.length ? '' : 'w-full'} onClick={() => save([...acts, newAct({ on: fallback, do: s.block ? 'next' : pages.filter((p) => !p.popup).length > 1 ? 'next' : 'toggle' })])}>{acts.length ? 'Add another' : 'Add an interaction'}</Button>
      {!acts.length && <p className="mt-2 text-xs text-soft">Make it a button, open a popup, show a tooltip, play a sound and more.</p>}
    </section>
    <Toggle label="Hidden at the start" hint="Out of sight until something shows it. You always see it here." checked={s.startHidden} onChange={(startHidden) => ed.setInteractive(s.ids[0], { startHidden })} />
    <Typed label="Name for screen readers" value={s.name} max={80} onCommit={(name) => { if (name) ed.patchLayer(s.ids[0], { name }) }} />
  </div>
}

function Control({ b, id }: { b: BlockSpec; id: string }) {
  const put = (patch: Partial<BlockSpec>) => void editor().setBlock(id, patch), own = b.kind === 'video' && b.link !== undefined && !b.assetId
  return <section className="space-y-3">
    <h3 className="text-[13px] font-medium">{b.kind === 'video' ? 'Video' : 'Sound'}</h3>
    {b.kind === 'video' && <Segmented label="Where the video is" value={own ? 'link' : 'file'} onChange={(v) => put(v === 'link' ? { link: '', assetId: undefined } : { link: undefined })} options={[{ value: 'file', label: 'My library' }, { value: 'link', label: 'YouTube or Vimeo' }]} />}
    {own ? <><Typed label="Address of the video" value={b.link ?? ''} placeholder="https://youtu.be/" check={(v) => (v && !videoFrame(v) ? 'Use the address of a YouTube or Vimeo video' : null)} onCommit={(link) => put({ link })} /><p className="text-xs text-soft">It loads from that site once somebody presses play, and needs an internet connection.</p></>
      : <FilePick label="File" type={b.kind} value={b.assetId} onPick={(assetId) => put({ assetId })} />}
    <Typed label="Title" value={b.title} max={120} onCommit={(title) => put({ title: title || (b.kind === 'video' ? 'Video' : 'Sound') })} />
    <div className="flex flex-wrap gap-2"><PaintButton solidOnly label="Button" value={{ type: 'color', color: b.color }} onChange={(p) => p?.type === 'color' && put({ color: p.color })} />{(b.kind === 'audio' || own) && <><PaintButton solidOnly label="Background" value={{ type: 'color', color: b.fill }} onChange={(p) => p?.type === 'color' && put({ fill: p.color })} /><PaintButton solidOnly label="Text" value={{ type: 'color', color: b.ink }} onChange={(p) => p?.type === 'color' && put({ ink: p.color })} /></>}</div>
    <Slider label="Rounded corners" min={0} max={80} value={Math.round(b.radius)} onChange={(radius) => put({ radius })} />
    {!own && <><Toggle label="Start by itself" hint={b.kind === 'video' ? 'Some browsers then start it without sound' : 'Only once someone has clicked on the page'} checked={b.auto} onChange={(auto) => put({ auto })} /><Toggle label="Repeat" checked={b.loop} onChange={(loop) => put({ loop })} /></>}
    {b.kind === 'video' && !own && <><Toggle label="Show the video's own controls" checked={b.controls} onChange={(controls) => put({ controls })} /><Toggle label="Without sound" checked={b.muted} onChange={(muted) => put({ muted })} /></>}
  </section>
}

function PopupSettings({ page, p }: { page: PageDoc; p: PopupSpec }) {
  const put = (patch: Partial<PopupSpec>) => editor().patchPage(page.id, { popup: { ...p, ...patch } })
  return <section className="space-y-3"><h3 className="text-[13px] font-medium">This popup</h3>
    <Row label="Where it opens"><select className="field" value={p.place} onChange={(e) => put({ place: e.target.value as PopupSpec['place'] })}>{([['center', 'In the middle'], ['top', 'At the top'], ['bottom', 'At the bottom'], ['left', 'On the left'], ['right', 'On the right'], ['full', 'Over the whole page']] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
    <Row label="How it arrives"><select className="field" value={p.move} onChange={(e) => put({ move: e.target.value as PopupSpec['move'] })}>{([['none', 'At once'], ['fade', 'Fade'], ['pop', 'Pop'], ['slide', 'Slide']] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
    <Slider label="Darken the page behind" min={0} max={0.9} step={0.05} value={p.shade} format={(v) => `${Math.round(v * 100)}%`} onChange={(shade) => put({ shade })} />
    {p.place !== 'full' && <Slider label="Rounded corners" min={0} max={80} value={p.radius} onChange={(radius) => put({ radius })} />}
    <Toggle label="Close button" checked={p.cross} onChange={(cross) => put({ cross })} />
    <Toggle label="Close by clicking outside it" checked={p.outside} onChange={(outside) => put({ outside })} />
    {!p.cross && !p.outside && !page.objects.some((o) => (o.act as Interaction[] | undefined)?.some((a) => a.do === 'close')) && <p className="flex gap-1.5 text-xs text-warn"><TriangleAlert size={13} className="mt-0.5 shrink-0" />Nothing on it closes it. People without a keyboard would be stuck, so add a button that does.</p>}
  </section>
}

function Whole({ page, pages, play }: { page: PageDoc; pages: PageDoc[]; play: PlaySpec }) {
  const ed = editor(), put = (p: Partial<PlaySpec>) => ed.setPlay({ ...play, ...p }), i = pages.indexOf(page)
  const open = pages.flatMap((p, n) => p.objects.flatMap((o) => ((o.act as Interaction[] | undefined) ?? []).flatMap((a) => { const w = wants(a, p, pages); return w ? [{ p, n, o, a, w }] : [] })))
  const stuck = play.nav === 'buttons' && !page.popup && !page.hidden && i < pages.filter((p) => !p.popup).length - 1 && !page.objects.some((o) => (o.act as Interaction[] | undefined)?.some((a) => ['next', 'page', 'section'].includes(a.do)))
  return <div className="space-y-6">
    <p className="flex gap-2 rounded-lg bg-ground p-3 text-[13px] text-soft"><MousePointerClick size={15} className="mt-0.5 shrink-0" />Select an element to say what it does when someone clicks it or points at it.</p>
    {open.length > 0 && <section><h3 className="mb-2 text-[13px] font-medium">Still to finish</h3><ul className="space-y-1">{open.slice(0, 20).map(({ p, n, o, a, w }) => <li key={a.id}><button type="button" className="w-full rounded-lg bg-warn-tint px-3 py-2 text-left text-xs text-warn" onClick={() => void ed.goToPage(p.id).then(() => ed.select([o.id!]))}><span className="font-medium">{elementName(o)}</span>, page {n + 1}: {w}</button></li>)}</ul></section>}
    {page.popup ? <PopupSettings page={page} p={page.popup} /> : <section className="space-y-3"><h3 className="text-[13px] font-medium">This page</h3>
      <Typed label="Lesson or section" value={page.section ?? ''} max={80} placeholder="None" onCommit={(section) => ed.patchPage(page.id, { section: section || undefined })} /><p className="text-xs text-soft">Pages with the same section stand together in the list of pages.</p>
      {stuck && <p className="flex gap-1.5 text-xs text-warn"><TriangleAlert size={13} className="mt-0.5 shrink-0" />Nothing on this page leads to another one, and the arrows are off.</p>}
      {pages.filter((p) => !p.popup).length > 1 && <Button size="sm" icon={Eye} onClick={() => ed.patchPage(page.id, { popup: { ...POPUP } })}>Turn into a popup</Button>}</section>}
    {page.popup && <Button size="sm" onClick={() => ed.patchPage(page.id, { popup: undefined })}>Turn into an ordinary page</Button>}
    <section className="space-y-3 border-t border-line pt-5"><h3 className="text-[13px] font-medium">Whole project</h3>
      <Row label="How people move on"><select className="field" value={play.nav} onChange={(e) => put({ nav: e.target.value as PlaySpec['nav'] })}><option value="free">Arrows, keys and swiping</option><option value="buttons">Only with what is on the pages</option></select></Row>
      <Row label="Progress"><select className="field" value={play.progress} onChange={(e) => put({ progress: e.target.value as PlaySpec['progress'] })}><option value="bar">Page number and a bar</option><option value="numbers">Page number</option><option value="none">Not shown</option></select></Row>
      {play.nav === 'free' && <Toggle label="List of pages" hint="A menu to jump to any page" checked={play.menu} onChange={(menu) => put({ menu })} />}
      <Toggle label="Turn the pages by itself" hint="After the time each page has in Page settings" checked={play.auto} onChange={(auto) => put({ auto })} /></section>
  </div>
}

export default function InteractInspector() {
  const s = useEditor((x) => x.selection), pages = useEditor((x) => x.pages), page = useEditor((x) => x.pages.find((p) => p.id === x.pageId)), play = useEditor((x) => x.base.play)
  if (!page) return null
  if (!play) return <div className="space-y-3 text-[13px] text-soft"><p>Let people click, explore and choose their own way through this design. Nothing about how it looks changes.</p><Button variant="primary" className="w-full" icon={MousePointerClick} onClick={makeInteractive}>Make it interactive</Button></div>
  if (!s) return <Whole page={page} pages={pages} play={play ?? PLAY_DEFAULTS} />
  if (s.ids.length > 1) return <p className="text-[13px] text-soft">Select one element to say what it does, or group these first.</p>
  if (s.nested) return <p className="text-[13px] text-soft">A group does something as a whole. Select the whole group.</p>
  return <Element key={s.ids[0]} s={s} page={page} pages={pages} />
}
