import { FinderButton } from '@/features/discover/Finder'
import { useWork } from '@/stores/work'
import { ArrowLeft, AudioLines, ImagePlus, LayoutTemplate, PanelBottom, PanelTop, ScrollText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, EmptyState, Modal, Segmented, Spinner } from '@/components/ui'
import { ART, artUrl, type ArtDef } from '@/editor/elements/art'
import { SHAPES } from '@/editor/elements/shapes'
import { Group, More, PanelSearch } from '@/editor/sidebar/parts'
import { LibraryButton } from '@/features/assets/Host'
import { assetDrag, pickAssets } from '@/features/assets/workspace'
import { brandVideo } from '@/features/brand-kit/apply'
import { KitColors, KitFiles, KitPicker, NoKit, Styles } from '@/features/brand-kit/parts'
import { DropZone, UploadButton } from '@/features/uploads/DropZone'
import { MediaTile } from '@/features/uploads/MediaGrid'
import { sizeOf } from '@/editor/pages/layout'
import { useObjectUrl, usePageThumb } from '@/hooks'
import { AUDIO_KINDS, VIDEO_KINDS, createImageAsset } from '@/services/assets'
import { addAssets, readProject, useActiveBrandKit } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset, DesignMeta, PageDoc } from '@/types'
import { canvasToBlob, errorMessage, safeFileName } from '@/utils'
import { TEXTS, type TextPreset } from './presets'
import { addSoundOf, choosePlace, fillPlaces } from './clipTools'
import { placesIn } from './places'
import { Subtitles } from './SubtitleEditor'
import { VoiceOver } from './VoiceOver'
import { addAssetOverlay, addColorClip, addCredits, addEnd, addMedia, addOverlay, addSound, change, patchClip, patchOverlay, undo, useVideo } from './store'

export const VIDEO_ACCEPT = `${VIDEO_KINDS},${AUDIO_KINDS},.png,.jpg,.jpeg,.svg,.gif,.webp`
type Where = 'place' | 'clip' | 'overlay'

function PageTile({ page, d, busy, onPick }: { page: PageDoc; d: DesignMeta; busy: boolean; onPick: () => void }) {
  const s = sizeOf(page, d), url = usePageThumb(page, s.width, s.height, 0)
  return <button type="button" disabled={busy} onClick={onPick} className="min-w-0 rounded-lg text-left disabled:opacity-60"><span className="grid h-32 place-items-center overflow-hidden rounded-lg bg-ground p-2 hover:bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full shadow-sm" />}</span><span className="mt-1 block truncate text-xs">{page.name}</span></button>
}
function DesignTile({ d, onPick }: { d: DesignMeta; onPick: () => void }) {
  const url = useObjectUrl(d.thumbnail)
  return <button type="button" onClick={onPick} className="min-w-0 rounded-lg text-left"><span className="grid h-32 place-items-center overflow-hidden rounded-lg bg-ground p-2 hover:bg-stage">{url && <img src={url} alt="" className="max-h-full max-w-full shadow-sm" />}</span><span className="mt-1 block truncate text-xs font-medium">{d.title}</span></button>
}

/** Pages of other projects become pictures in the library, ready for the timeline. */
function DesignPicker({ where, onClose }: { where: Where; onClose: () => void }) {
  const designs = useWork().designs.filter((d) => d.kind === 'design' && !d.trashedAt)
  const [open, setOpen] = useState<{ d: DesignMeta; pages: PageDoc[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const pick = async (d: DesignMeta) => { const c = await readProject(d.id); if (c?.pages.length) setOpen({ d, pages: c.pages }); else toast(`${d.title} could not be opened`, 'error') }
  const use = async (d: DesignMeta, pages: PageDoc[]) => {
    setBusy(true)
    try {
      const { renderPage } = await import('@/editor/canvas/render')
      const made = []
      for (const p of pages) {
        const s = sizeOf(p, d), canvas = await renderPage(p, s.width, s.height, Math.min(2, 1920 / Math.max(s.width, s.height)))
        made.push(await createImageAsset(await canvasToBlob(canvas), `${safeFileName(pages.length > 1 || p.name !== 'Page 1' ? `${d.title} ${p.name}` : d.title)}.png`, canvas.width, canvas.height))
      }
      addAssets(made)
      if (where === 'place' && fillPlaces(made)) { onClose(); return }
      if (where !== 'overlay') addMedia(made)
      else made.forEach(addAssetOverlay)
      onClose()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title={open ? open.d.title : 'Add from your designs'} width={640} onClose={onClose} footer={open && <><Button icon={ArrowLeft} className="mr-auto" onClick={() => setOpen(null)}>All designs</Button>{busy && <Spinner label="Drawing" />}{open.pages.length > 1 && <Button variant="primary" disabled={busy} onClick={() => void use(open.d, open.pages)}>Add all {open.pages.length} pages</Button>}</>}>
      {open ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{open.pages.map((p) => <PageTile key={p.id} page={p} d={open.d} busy={busy} onPick={() => void use(open.d, [p])} />)}</div>
        : designs.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{designs.map((d) => <DesignTile key={d.id} d={d} onPick={() => void pick(d)} />)}</div>
          : <EmptyState title="No designs yet" body="Designs and presentations you make in CANVIO can be used here as pictures." />}
    </Modal>
  )
}

function Media() {
  const [wish, setWhere] = useState<Where>('place'), { doc, selected } = useVideo(), open = placesIn(doc), where = wish === 'place' && !open.length ? 'clip' : wish
  const use = (a: Asset) => { if (where === 'overlay') addAssetOverlay(a); else if (where === 'clip' || !fillPlaces([a], open.find((p) => p.id === selected?.id)?.id ?? open[0].id)) addMedia([a]) }
  const [q, setQ] = useState('')
  const [designs, setDesigns] = useState(false)
  const all = useWork().assets.filter((a) => !a.hidden && !a.trashedAt && ['video', 'image', 'svg', 'gif', 'audio'].includes(a.type))
  const assets = all.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <DropZone className="min-h-40">
      <div className="mb-3 grid grid-cols-2 gap-2"><UploadButton accept={VIDEO_ACCEPT} className="w-full !px-2" label="Upload" /><Button icon={LayoutTemplate} className="!px-2" onClick={() => setDesigns(true)}>My designs</Button></div>
      <LibraryButton className="mb-3 w-full" />
      {open.length > 0 && <section aria-label="Places to fill" className="mb-4 rounded-xl bg-brand-soft p-3"><p className="text-[13px] font-medium">{open.length === 1 ? '1 place left to fill' : `${open.length} places left to fill`}</p><p className="mb-2.5 mt-0.5 text-xs text-soft">Choose several files at once. They go in from the first place to the last.</p><Button variant="primary" size="sm" icon={ImagePlus} className="w-full" onClick={() => choosePlace()}>Add your media</Button></section>}
      <div className="mb-3 flex items-center justify-between gap-3 text-[13px]"><span className="whitespace-nowrap">Add to</span><Segmented tight={open.length > 0} label="Add to" value={where} onChange={setWhere} options={[...(open.length ? [{ value: 'place' as const, label: 'Places' }] : []), { value: 'clip', label: 'Main track' }, { value: 'overlay', label: 'On top' }]} /></div>
      {all.length > 8 && <PanelSearch value={q} onChange={setQ} placeholder="Search media" />}
      {assets.length ? <div className="grid grid-cols-2 gap-3">{assets.map((a) => <MediaTile key={a.id} asset={a} drag={assetDrag([a.id])} onUse={use} />)}</div> : <p className="py-6 text-center text-[13px] text-soft">{all.length ? 'Nothing matches your search' : 'Upload MP4, MOV, MKV, WebM, pictures, MP3, WAV, M4A or AAC'}</p>}
      {designs && <DesignPicker where={where} onClose={() => setDesigns(false)} />}
    </DropZone>
  )
}

function Sounds() {
  const list = useWork().assets.filter((a) => !a.hidden && !a.trashedAt && a.type === 'audio')
  return (
    <DropZone className="min-h-40">
      <div className="space-y-5">
        <div className="grid gap-2"><UploadButton accept={AUDIO_KINDS} className="w-full" label="Upload sound" /><FinderButton label="Find music and effects" start="audio" className="w-full" /><Button icon={AudioLines} onClick={() => pickAssets({ title: 'Take the sound of a video', accepts: (a) => a.type === 'video', onPick: ([a]) => a && void addSoundOf(a) })}>Use the sound of a video</Button></div>
        <section><h3 className="mb-2 text-[13px] font-medium">Voice-over</h3><VoiceOver /></section>
        {list.length > 0 && <section><h3 className="mb-2 text-[13px] font-medium">Your sounds</h3><div className="grid grid-cols-2 gap-3">{list.map((a) => <MediaTile key={a.id} asset={a} drag={assetDrag([a.id])} onUse={addSound} />)}</div></section>}
      </div>
    </DropZone>
  )
}

function TextTile({ t }: { t: TextPreset }) {
  const { o } = t, [first, second] = o.text.split('\n')
  const dark = !o.background && o.color !== '#1b1226', line = o.outline && Math.max(1, o.outline.width * 20)
  return (
    <button type="button" aria-label={`Add ${t.name.toLowerCase()}`} onClick={() => addOverlay({ kind: 'text', ...o })} className={`grid h-20 min-w-0 place-items-center overflow-hidden rounded-xl px-2 ring-brand hover:ring-2 ${dark ? 'bg-shade' : 'bg-ground'}`}>
      <span className="max-w-full truncate rounded px-1.5 py-0.5 leading-tight" style={{ fontFamily: `"${o.fontFamily}"`, fontWeight: o.fontWeight, fontStyle: o.italic ? 'italic' : undefined, color: o.color, background: o.background, letterSpacing: o.spacing ? `${o.spacing}em` : undefined, WebkitTextStroke: line ? `${line * 2}px ${o.outline!.color}` : undefined, paintOrder: line ? 'stroke fill' : undefined, textAlign: o.align, fontSize: Math.min(22, 10 + (o.fontSize ?? 60) / 10, second ? 22 : 215 / t.name.length) }}>{second ? first : t.name}{second && <span className="block text-[11px] font-normal">{second}</span>}</span>
    </button>
  )
}

function Texts() {
  const kit = useActiveBrandKit(), [part, setPart] = useState<'titles' | 'subtitles'>('titles')
  return (
    <div className="space-y-5">
      <Segmented label="Kind of text" value={part} onChange={setPart} options={[{ value: 'titles', label: 'Titles' }, { value: 'subtitles', label: 'Subtitles' }]} />
      {part === 'subtitles' ? <Subtitles /> : <>
      <section><h3 className="mb-2 text-[13px] font-medium">Start and end</h3><div className="grid grid-cols-2 gap-2"><Button icon={PanelTop} onClick={() => addEnd('intro', kit)}>Add intro</Button><Button icon={PanelBottom} onClick={() => addEnd('outro', kit)}>Add outro</Button><Button icon={ScrollText} className="col-span-2" onClick={addCredits}>Add end credits</Button></div>{kit && <p className="mt-1.5 text-xs text-soft">With the colour, font and logo of {kit.name}.</p>}</section>
      {(['Titles', 'Lower thirds', 'Callouts and labels', 'Animated text'] as const).map((g) => <section key={g}><h3 className="mb-2 text-[13px] font-medium">{g}</h3><div className="grid grid-cols-2 gap-2">{TEXTS.filter((t) => t.group === g).map((t) => <TextTile key={t.name} t={t} />)}</div></section>)}
      </>}
    </div>
  )
}

const CARDS = ['#1b1226', '#7100d6', '#ff4fcb', '#ffd84d', '#cdbbff', '#ffffff']
const ArtGrid = ({ list }: { list: ArtDef[] }) => <div className="grid grid-cols-4 gap-2">{list.map((a) => <button key={a.id} type="button" aria-label={`Add ${a.name}`} title={a.name} onClick={() => addOverlay({ kind: 'image', art: a.id, name: a.name, width: 0.3, ratio: a.h / a.w, effect: 'pop' })} className="paper grid aspect-square place-items-center rounded-lg bg-ground p-1.5 hover:bg-stage"><img src={artUrl(a.id)} alt="" loading="lazy" className="max-h-full max-w-full" /></button>)}</div>

function Elements() {
  const [q, setQ] = useState('')
  const [more, setMore] = useState<string | null>(null)
  const hit = (x: { name: string; tags: string }) => `${x.name} ${x.tags}`.toLowerCase().includes(q.trim().toLowerCase())
  const shapes = SHAPES.filter(hit), groups = [['sticker', 'Stickers'], ['illustration', 'Illustrations'], ['decor', 'Decoration']] as const
  const cut = <T,>(l: T[], id: string, n: number) => (q || more === id ? l : l.slice(0, n))
  const title = (id: string, name: string, count: number, n: number) => <div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-medium">{name}</h3>{!q && count > n && <More open={more === id} label={`${more === id ? 'Show fewer' : 'Show all'} ${name.toLowerCase()}`} onClick={() => setMore(more === id ? null : id)} />}</div>
  return (
    <div>
      <PanelSearch value={q} onChange={setQ} placeholder="Search shapes and stickers" />
      <FinderButton label="Find videos, sounds and more" start="video" className="mb-4 w-full" />
      <div className="space-y-5">
        {!q && <section><h3 className="mb-2 text-[13px] font-medium">Colour cards</h3><div className="grid grid-cols-6 gap-2">{CARDS.map((c) => <button key={c} type="button" aria-label={`Add ${c} card`} onClick={() => addColorClip(c)} className="aspect-square rounded-lg ring-1 ring-inset ring-ink/15" style={{ background: c }} />)}</div></section>}
        {shapes.length > 0 && <section>{title('shape', 'Shapes', shapes.length, 12)}<div className="grid grid-cols-6 gap-1.5">{cut(shapes, 'shape', 12).map((s) => <button key={s.id} type="button" aria-label={`Add ${s.name}`} title={s.name} onClick={() => addOverlay({ kind: 'shape', shape: s.id, name: s.name, color: '#ffd84d', width: 0.3, ratio: 1, effect: 'pop' })} className="aspect-square rounded-lg p-1.5 hover:bg-ground"><svg viewBox="-2 -2 104 104" className="size-full fill-ink"><path d={s.path} /></svg></button>)}</div></section>}
        {groups.map(([g, name]) => { const l = ART.filter((a) => a.group === g && hit(a)); return l.length > 0 && <section key={g}>{title(g, name, l.length, 8)}<ArtGrid list={cut(l, g, 8)} /></section> })}
        {!shapes.length && !ART.some((a) => a.group !== 'pattern' && hit(a)) && <p className="py-6 text-center text-[13px] text-soft">Nothing matches your search</p>}
      </div>
    </div>
  )
}

function Brand() {
  const kit = useActiveBrandKit(), selected = useVideo((s) => s.selected)
  if (!kit) return <NoKit />
  const paint = (color: string) => {
    if (selected?.type === 'overlay') patchOverlay(selected.id, { color })
    else if (selected?.type === 'clip' && useVideo.getState().doc.clips.find((c) => c.id === selected.id)?.kind === 'color') patchClip(selected.id, { color })
    else addColorClip(color)
  }
  const done = (what: string) => toast(`${what} applied to the video`, 'success', { label: 'Undo', run: undo })
  return (
    <>
      <KitPicker />
      <KitColors kit={kit} onPick={paint} hint={selected ? 'Colours the selected text, shape or card.' : 'Adds a colour card to the main track.'} />
      <Group title="Fonts"><Button className="w-full" onClick={() => { change(brandVideo(useVideo.getState().doc, kit, 'fonts')); done('Brand fonts') }}>Use in all text</Button></Group>
      <Styles kit={kit} onApply={(s) => { change(brandVideo(useVideo.getState().doc, kit, s)); done(`"${s.name}"`) }} />
      <KitFiles kit={kit} onUse={addAssetOverlay} />
    </>
  )
}

type Tab = 'media' | 'sound' | 'text' | 'elements' | 'brand'
export function Library() {
  const [tab, setTab] = useState<Tab>('media')
  const box = useRef<HTMLElement>(null)
  useEffect(() => { box.current?.scrollTo(0, 0) }, [tab])
  return (
    <aside ref={box} aria-label="Media" className="thin-scroll max-h-[30dvh] shrink-0 overflow-y-auto border-line bg-card p-4 max-md:border-t md:max-h-none md:w-76 md:border-r">
      <div className="mb-4"><Segmented tight label="Library" value={tab} onChange={setTab} options={[{ value: 'media', label: 'Media' }, { value: 'sound', label: 'Audio' }, { value: 'text', label: 'Text' }, { value: 'elements', label: 'Elements' }, { value: 'brand', label: 'Brand' }]} /></div>
      {tab === 'media' ? <Media /> : tab === 'sound' ? <Sounds /> : tab === 'text' ? <Texts /> : tab === 'brand' ? <Brand /> : <Elements />}
    </aside>
  )
}
