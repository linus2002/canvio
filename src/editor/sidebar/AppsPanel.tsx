import { useWork } from '@/stores/work'
import { ArrowLeft, ChevronRight, Droplets, ListChecks, Palette, Presentation, QrCode, Shuffle, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { Button, IconButton, Segmented, Spinner, type IconType } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { editor } from '@/editor/canvas/EditorController'
import { svgToObject } from '@/editor/canvas/render'
import { addText } from '@/editor/elements/insert'
import { DECK_THEMES, buildDeck, dominantColors, harmonies, paletteMap, parseOutline, randomBackground } from '@/features/ai/local'
import { checkPage, type Finding } from '@/features/ai/check'
import { useAi, useAiProvider, type AiProvider } from '@/features/ai/provider'
import { pageColors, recolorPage } from '@/features/ai/recolor'
import { fitPages } from '@/features/templates/fit'
import { useAssetUrl } from '@/hooks'
import { createImageAsset, loadImageElement, assetUrl } from '@/services/assets'
import { currentPage, useEditor } from '@/stores/editor'
import { addAssets, patchBrandKit, useActiveBrandKit } from '@/stores/library'
import { useWorkspace } from '@/stores/workspace'
import { toast } from '@/stores/ui'
import type { Asset } from '@/types'
import { errorMessage, uid } from '@/utils'
import { backgroundCss } from '@/utils/color'

const report = (e: unknown) => toast(errorMessage(e), 'error')
const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="mb-4 block text-[13px] font-medium">{label}<div className="mt-1.5 font-normal">{children}</div></label>

function Qr() {
  const [text, setText] = useState('')
  const [color, setColor] = useState('#16211d')
  const [preview, setPreview] = useState('')
  useEffect(() => {
    let live = true
    if (!text.trim()) return setPreview('')
    void import('qrcode').then(({ create }) => {
      try {
        const m = create(text.trim(), { errorCorrectionLevel: 'M' }).modules
        let d = ''
        for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`
        const s = m.size + 6
        if (live) setPreview(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s * 10}" height="${s * 10}"><rect width="${s}" height="${s}" fill="#ffffff"/><path d="${d}" fill="${color}"/></svg>`)
      } catch { if (live) { setPreview(''); toast('That is too long for a QR code', 'error') } }
    })
    return () => { live = false }
  }, [text, color])
  const add = async () => { const s = useEditor.getState(); editor().add(await svgToObject(preview, Math.min(s.width, s.height) * 0.28, { kind: 'graphic', name: 'QR code' })) }
  return (
    <>
      <Field label="Link or text"><input className="field" placeholder="https://example.com" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="mb-4 flex items-center justify-between text-[13px]">Colour<PaintButton solidOnly label="QR colour" value={{ type: 'color', color }} onChange={(p) => p?.type === 'color' && setColor(p.color)} /></div>
      <div className="mb-4 grid aspect-square place-items-center rounded-xl bg-ground p-6">{preview ? <img alt="QR code preview" src={`data:image/svg+xml,${encodeURIComponent(preview)}`} className="size-full" /> : <span className="text-[13px] text-soft">The code appears here</span>}</div>
      <Button variant="primary" className="w-full" disabled={!preview} onClick={() => void add().catch(report)}>Add to page</Button>
      <p className="mt-3 text-xs text-soft">Keep strong contrast and test the code with a phone before printing.</p>
    </>
  )
}

function Check() {
  const { pages, pageId, loading } = useEditor(useShallow((s) => ({ pages: s.pages, pageId: s.pageId, loading: s.loading })))
  const [list, setList] = useState<Finding[]>([])
  useEffect(() => { if (!loading) setList(checkPage()) }, [pages, pageId, loading])
  if (!list.length) return <div className="rounded-xl bg-brand-tint p-4 text-[13px] text-brand-deep">Nothing to fix on this page. Text is readable and everything is inside the edges.</div>
  return (
    <ul className="space-y-2">
      {list.map((f) => (
        <li key={f.id} className="rounded-xl border border-line p-3 text-[13px]">
          <p className="break-words font-medium">{f.title}</p><p className="mt-0.5 text-soft">{f.advice}</p>
          {(f.objectId || f.fix) && <div className="mt-2 flex gap-2">{f.fix && <Button size="sm" variant="soft" onClick={f.fix.run}>{f.fix.label}</Button>}{f.objectId && <Button size="sm" onClick={() => editor().select([f.objectId!])}>Show me</Button>}</div>}
        </li>
      ))}
    </ul>
  )
}

function Outline({ ai }: { ai: AiProvider | null }) {
  const { width, height } = useEditor((s) => s.base)
  const [src, setSrc] = useState('Our spring plan\n- What we learned and what comes next\nWhat went well\n- Sign-ups grew for the third month\n- Support replies now take under an hour\nNext steps\n- Launch the new onboarding\n- Hire a second designer\n- Review results in June')
  const [theme, setTheme] = useState(0)
  const [topic, setTopic] = useState('')
  const { busy, run, cancel } = useRequest()
  const slides = useMemo(() => parseOutline(src), [src])
  const build = async () => {
    const pages = await fitPages(buildDeck(slides, DECK_THEMES[theme]), { width: 1920, height: 1080 }, { width, height })
    editor().addPages(pages)
    toast(`Added ${pages.length} slides`, 'success')
  }
  const draft = () => run(async (signal) => setSrc(await ai!.generateText({ task: 'outline', prompt: topic }, signal)))
  return (
    <>
      {ai && <div className="mb-4 flex gap-2"><input className="field" aria-label="Topic" placeholder="Topic for a draft outline" value={topic} onChange={(e) => setTopic(e.target.value)} /><Button disabled={!topic.trim() && !busy} onClick={() => (busy ? cancel() : void draft())}>{busy ? 'Cancel' : 'Draft'}</Button></div>}
      <Field label="Outline"><textarea className="field min-h-56 resize-y" value={src} onChange={(e) => setSrc(e.target.value)} /></Field>
      <p className="-mt-2 mb-4 text-xs text-soft">Each plain line starts a slide. Lines that begin with a dash become its points.</p>
      <div className="mb-4 grid grid-cols-2 gap-2">{DECK_THEMES.map((t, i) => <button key={t.name} type="button" aria-pressed={theme === i} onClick={() => setTheme(i)} className={`rounded-lg border p-2 text-left text-xs ${theme === i ? 'border-brand outline-1 outline-brand' : 'border-line'}`}><span className="mb-1.5 flex h-10 overflow-hidden rounded"><span className="flex-1" style={{ background: t.bg }} /><span className="w-8" style={{ background: t.accent }} /></span>{t.name}</button>)}</div>
      <Button variant="primary" className="w-full" disabled={!slides.length} onClick={() => void build().catch(report)}>Create {slides.length} {slides.length === 1 ? 'slide' : 'slides'}</Button>
      {width / height < 1.2 && <p className="mt-3 text-xs text-soft">The slides are made for wide pages. They are scaled to fit this one.</p>}
    </>
  )
}

const applyPalette = (palette: string[], scope: 'page' | 'all') => {
  editor().flush()
  const { pages: now, pageId } = useEditor.getState()
  const chosen = now.filter((p) => scope === 'all' || p.id === pageId)
  const map = paletteMap(chosen.flatMap(pageColors), palette)
  editor().applyPages(now.map((p) => (chosen.includes(p) ? recolorPage(p, map) : p)))
}

function Palettes() {
  const kit = useActiveBrandKit()
  const [mode, setMode] = useState<'wheel' | 'photo'>('wheel')
  const [seed, setSeed] = useState(kit?.colors[0] ?? '#7100d6')
  const [scope, setScope] = useState<'page' | 'all'>('page')
  const [photo, setPhoto] = useState<string[]>([])
  const images = useWork().assets.filter((a) => a.type === 'image' && !a.hidden)
  const read = async (a: Asset) => {
    const img = await loadImageElement((await assetUrl(a.id))!)
    const c = document.createElement('canvas')
    c.width = 120
    c.height = Math.max(1, Math.round((120 * img.naturalHeight) / img.naturalWidth))
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0, c.width, c.height)
    setPhoto(dominantColors(g.getImageData(0, 0, c.width, c.height).data))
  }
  const sets = mode === 'wheel' ? harmonies(seed) : photo.length ? [{ name: 'From your photo', colors: photo }] : []
  return (
    <>
      <div className="mb-4"><Segmented label="Palette source" value={mode} onChange={setMode} options={[{ value: 'wheel', label: 'From a colour' }, { value: 'photo', label: 'From a photo' }]} /></div>
      {mode === 'wheel' ? <div className="mb-4 flex items-center justify-between text-[13px]">Start from<PaintButton solidOnly label="Starting colour" value={{ type: 'color', color: seed }} onChange={(p) => p?.type === 'color' && setSeed(p.color)} /></div>
        : images.length ? <div className="mb-4 grid grid-cols-4 gap-2">{images.slice(0, 12).map((a) => <PhotoPick key={a.id} asset={a} onPick={() => void read(a).catch(report)} />)}</div> : <p className="mb-4 text-[13px] text-soft">Upload a photo first, then pick it here.</p>}
      <div className="mb-3"><Segmented label="Apply to" value={scope} onChange={setScope} options={[{ value: 'page', label: 'This page' }, { value: 'all', label: 'All pages' }]} /></div>
      <ul className="space-y-3">{sets.map((h) => (
        <li key={h.name} className="rounded-xl border border-line p-3"><p className="mb-2 text-[13px] font-medium">{h.name}</p><div className="flex h-10 overflow-hidden rounded-lg">{h.colors.map((c, i) => <span key={i} title={c} className="flex-1" style={{ background: c }} />)}</div>
          <div className="mt-2.5 flex gap-2"><Button size="sm" variant="soft" onClick={() => applyPalette(h.colors, scope)}>Recolour</Button>{kit && <Button size="sm" onClick={() => void patchBrandKit(kit.id, { palettes: [...kit.palettes, { id: uid(), name: h.name, colors: h.colors }] }).then(() => toast(`Saved as a palette in ${kit.name}`, 'success'))}>Save to brand</Button>}</div></li>
      ))}</ul>
    </>
  )
}
const PhotoPick = ({ asset, onPick }: { asset: Asset; onPick: () => void }) => { const url = useAssetUrl(asset.id); return <button type="button" aria-label={`Use ${asset.name}`} onClick={onPick} className="aspect-square overflow-hidden rounded-lg bg-ground">{url && <img src={url} alt="" className="size-full object-cover" />}</button> }

function Backgrounds() {
  const seed = pageColors(currentPage()!)[1] ?? '#7100d6'
  const make = () => Array.from({ length: 8 }, () => randomBackground(seed))
  const [list, setList] = useState(make)
  return (
    <>
      <p className="mb-3 text-[13px] text-soft">Gradients mixed from the colours on this page.</p>
      <div className="mb-4 grid grid-cols-2 gap-2">{list.map((b, i) => <button key={i} type="button" aria-label={`Use background ${i + 1}`} onClick={() => void editor().setBackground(b)} className="aspect-[4/3] rounded-lg ring-1 ring-inset ring-ink/10" style={{ background: backgroundCss(b) }} />)}</div>
      <Button icon={Shuffle} className="w-full" onClick={() => setList(make())}>Shuffle</Button>
    </>
  )
}

/** One request at a time, which can be called off. Closing the panel calls it off too. */
function useRequest() {
  const [busy, setBusy] = useState(false), stop = useRef<AbortController>(null)
  useEffect(() => () => stop.current?.abort(), [])
  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    const c = (stop.current = new AbortController())
    setBusy(true)
    try { await work(c.signal) } catch (e) { if (!c.signal.aborted) report(e) } finally { if (stop.current === c) setBusy(false) }
  }
  return { busy, run, cancel: () => stop.current?.abort() }
}
const Waiting = ({ cancel }: { cancel: () => void }) => <div className="mt-3 flex items-center justify-between gap-2"><Spinner label="Waiting for the AI service" /><Button size="sm" onClick={cancel}>Cancel</Button></div>

function Assistant({ ai }: { ai: AiProvider | null }) {
  const selection = useEditor((s) => s.selection), phase = useWorkspace((s) => s.phase), { used, daily } = useAi()
  const [prompt, setPrompt] = useState('')
  const { busy, run, cancel } = useRequest()
  const selectedText = () => { const o = editor().canvas.getActiveObject(); return o && 'text' in o ? String(o.text) : '' }
  // The element that was selected when the request began gets the answer, whatever is selected by then.
  const change = (task: 'rewrite' | 'shorten') => run(async (signal) => {
    const ids = useEditor.getState().selection?.ids ?? [], text = await ai!.generateText({ task, prompt: selectedText() }, signal)
    editor().select(ids)
    editor().replaceText(text)
  })
  if (!ai) {
    return (
      <div className="rounded-xl bg-ground p-4 text-[13px]">
        <p className="font-medium">{phase === 'out' ? 'Sign in to use AI' : 'Not connected'}</p>
        <p className="mt-1 text-soft">{phase === 'out' ? 'Requests are counted for each account.' : phase === 'away' ? 'The workspace cannot be reached right now.' : 'Writing text, creating images and cutting out busy backgrounds need an AI service, and CANVIO does not include one. Whoever runs this server can connect one.'} Everything else in Apps works without it.</p>
        {phase === 'out' && <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`} className="mt-3 inline-block rounded-lg bg-brand px-4 py-2 font-medium text-white">Sign in</Link>}
      </div>
    )
  }
  return (
    <>
      <Field label="What do you need?"><textarea className="field min-h-24 resize-y" maxLength={2000} placeholder="A cheerful headline for a plant sale" value={prompt} onChange={(e) => setPrompt(e.target.value)} /></Field>
      <div className="grid gap-2">
        <Button variant="primary" disabled={busy || !prompt.trim()} onClick={() => void run(async (signal) => { addText('body', undefined, await ai.generateText({ task: 'write', prompt }, signal)) })}>Write text</Button>
        <Button disabled={busy || !prompt.trim()} onClick={() => void run(async (signal) => {
          const { width, height } = useEditor.getState()
          const blob = await ai.generateImage({ prompt, width, height }, signal)
          const bmp = await createImageBitmap(blob)
          const a = await createImageAsset(blob, prompt.slice(0, 40), bmp.width, bmp.height)
          addAssets([a])
          await editor().addImage(a)
        })}>Create image</Button>
        <div className="grid grid-cols-2 gap-2">{(['rewrite', 'shorten'] as const).map((task) => <Button key={task} size="sm" disabled={busy || !selection?.text} onClick={() => void change(task)}>{task === 'rewrite' ? 'Rewrite selected' : 'Shorten selected'}</Button>)}</div>
      </div>
      {busy && <Waiting cancel={cancel} />}
      <p className="mt-4 text-xs text-soft">{used} of {daily} requests used in the last 24 hours. What you write here goes to the AI service that this server is connected to.</p>
    </>
  )
}

const APPS: { id: string; name: string; note: string; icon: IconType; view: (p: { ai: AiProvider | null }) => ReactNode }[] = [
  { id: 'check', name: 'Design check', note: 'Finds hard-to-read text and stray elements', icon: ListChecks, view: Check },
  { id: 'outline', name: 'Outline to slides', note: 'Turns notes into a set of slides', icon: Presentation, view: Outline },
  { id: 'palette', name: 'Palettes', note: 'Recolours a page from a colour or photo', icon: Palette, view: Palettes },
  { id: 'background', name: 'Backgrounds', note: 'Mixes gradients to match the page', icon: Droplets, view: Backgrounds },
  { id: 'qr', name: 'QR code', note: 'Makes a code for a link', icon: QrCode, view: Qr },
  { id: 'assistant', name: 'AI assistant', note: 'Writes text and creates images', icon: Sparkles, view: Assistant },
]

export default function AppsPanel() {
  const [open, setOpen] = useState<string | null>(null)
  const ai = useAiProvider()
  const app = APPS.find((a) => a.id === open)
  if (app) return <><div className="mb-3 flex items-center gap-1"><IconButton icon={ArrowLeft} tip="none" label="All apps" className="-ml-2" onClick={() => setOpen(null)} /><h3 className="font-medium">{app.name}</h3></div><app.view ai={ai} /></>
  return (
    <ul className="space-y-1">
      {APPS.map((a) => <li key={a.id}><button type="button" onClick={() => setOpen(a.id)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-ground"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-deep"><a.icon size={19} /></span><span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{a.name}</span><span className="block text-xs text-soft">{a.id === 'assistant' && !ai ? 'Not connected' : a.note}</span></span><ChevronRight size={16} className="text-soft" /></button></li>)}
    </ul>
  )
}
