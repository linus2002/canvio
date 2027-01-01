import { useWork } from '@/stores/work'
import { useWorkspace as useAccount } from '@/stores/workspace'
import { setEditable } from '@/features/online/teamLibrary'
import { ChevronLeft, ChevronRight, Copy, Download, FolderInput, Plus, Star, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, IconButton, Modal, Popover, Spinner } from '@/components/ui'
import { designPath } from '@/features/projects/actions'
import { AssetFace, confirmTrash } from '@/features/uploads/MediaGrid'
import { useAssetUrl } from '@/hooks'
import { extensionOf, getAsset, isPicture } from '@/services/assets'
import { openPdf, weightName } from '@/services/fileInfo'
import { fontFamily } from '@/services/fonts'
import { addToCollection, duplicateAssets, folderPath, moveAssets, removeFromCollection, usageOf } from '@/stores/assets'
import { markUsed, patchAsset, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset, AssetRole } from '@/types'
import { cx, downloadBlob, errorMessage, formatBytes, formatTime, timeAgo } from '@/utils'
import { showDetails, useDetails } from './opened'
import { FolderSelect } from './Folders'
import { canStart, startFromAsset } from './starters'
import { closeLibrary, useWorkspace } from './workspace'

export async function downloadAsset(a: Asset): Promise<void> {
  const f = await getAsset(a.id)
  if (!f) return toast(`${a.name} is missing from this browser`, 'error')
  downloadBlob(f.blob, /\.[a-z0-9]{2,5}$/i.test(a.name) ? a.name : `${a.name}.${extensionOf(a)}`)
}

const TYPE: Record<Asset['type'], string> = { image: 'Picture', svg: 'SVG drawing', gif: 'GIF', video: 'Video', audio: 'Audio', pdf: 'PDF', docx: 'Word document', pptx: 'PowerPoint', font: 'Font', icc: 'Colour profile' }
export const formatOf = (a: Asset): string => `${TYPE[a.type]}${isPicture(a) && a.type === 'image' ? `, ${extensionOf(a).toUpperCase()}` : ['video', 'audio', 'font'].includes(a.type) ? `, ${extensionOf(a).toUpperCase()}` : ''}`

function PdfView({ asset }: { asset: Asset }) {
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof openPdf>>>()
  const [n, setN] = useState(1)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true, opened: Awaited<ReturnType<typeof openPdf>> | undefined
    void getAsset(asset.id).then(async (f) => { if (!f) throw new Error('missing'); opened = await openPdf(f.blob); if (live) setDoc(opened); else void opened.loadingTask.destroy() }).catch((e) => live && setError(/password/i.test(errorMessage(e)) ? 'This PDF is locked with a password. You can still download it.' : 'This PDF could not be shown. You can still download it.'))
    return () => { live = false; void opened?.loadingTask.destroy() }
  }, [asset.id])
  useEffect(() => {
    if (!doc) return
    let task: { cancel: () => void; promise: Promise<unknown> } | undefined, live = true
    void doc.getPage(n).then((p) => {
      const c = canvas.current
      if (!live || !c) return
      const base = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: 1100 / Math.max(base.width, base.height) })
      c.width = Math.round(viewport.width)
      c.height = Math.round(viewport.height)
      task = p.render({ canvas: c, viewport })
      task.promise.catch(() => undefined)
    }, () => setError('This page could not be shown.'))
    return () => { live = false; task?.cancel() }
  }, [doc, n])
  if (error) return <p className="p-8 text-center text-sm text-soft">{error}</p>
  if (!doc) return <Spinner label="Opening the PDF" />
  return <><canvas ref={canvas} role="img" aria-label={`Page ${n}`} className="max-h-full min-h-0 max-w-full bg-white shadow-sm" /><Pager n={n} of={doc.numPages} onChange={setN} /></>
}
const Pager = ({ n, of, onChange }: { n: number; of: number; onChange: (n: number) => void }) => of < 2 ? null : (
  <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-lg bg-card/95 text-[13px] shadow-pop"><IconButton icon={ChevronLeft} label="Previous page" tip="none" disabled={n <= 1} onClick={() => onChange(n - 1)} /><span className="min-w-16 text-center tabular-nums">{n} of {of}</span><IconButton icon={ChevronRight} label="Next page" tip="none" disabled={n >= of} onClick={() => onChange(n + 1)} /></div>
)

function WordView({ asset }: { asset: Asset }) {
  const [html, setHtml] = useState<string>(), [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    void getAsset(asset.id).then(async (f) => (await import('@/services/office')).docxToHtml(f!.blob)).then((h) => live && setHtml(h)).catch(() => live && setError(true))
    return () => { live = false }
  }, [asset.id])
  if (error) return <p className="p-8 text-center text-sm text-soft">This file could not be shown. You can still download it.</p>
  // The converter escapes all text and writes every tag itself. A frame without scripts keeps its styles apart as well.
  return html === undefined ? <Spinner label="Reading the document" /> : <iframe title={`Text of ${asset.name}`} sandbox="" className="size-full rounded-lg bg-white" srcDoc={`<style>body{font:14px/1.6 Poppins,system-ui,sans-serif;color:#1b1226;padding:28px 32px;margin:0;overflow-wrap:anywhere}img{max-width:100%}table{border-collapse:collapse;width:100%}td{border:1px solid #d0c6de;padding:4px 8px;vertical-align:top}h1{font-size:26px}h2{font-size:20px}h3{font-size:17px}p{margin:.5em 0}</style>${html}`} />
}

function SlidesView({ asset }: { asset: Asset }) {
  const [urls, setUrls] = useState<string[]>(), [n, setN] = useState(1), [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    const made: string[] = []
    void (async () => {
      const [{ readSlides }, file] = await Promise.all([import('@/services/office'), getAsset(asset.id)])
      const deck = await readSlides(file!.blob)
      for (const s of deck.slides) {
        const c = document.createElement('canvas'), k = 1000 / deck.width, g = c.getContext('2d')!
        c.width = 1000
        c.height = Math.round(deck.height * k)
        g.scale(k, k)
        g.fillStyle = s.background
        g.fillRect(0, 0, deck.width, deck.height)
        for (const p of s.parts) {
          if (p.kind === 'shape') { g.fillStyle = p.color; g.beginPath(); if (p.oval) g.ellipse(p.x + p.w / 2, p.y + p.h / 2, p.w / 2, p.h / 2, 0, 0, 7); else g.roundRect(p.x, p.y, p.w, p.h, p.round ? Math.min(p.w, p.h) * 0.16 : 0); g.fill() }
          else if (p.kind === 'picture') { const b = await createImageBitmap(new Blob([p.data as BlobPart], { type: p.type })).catch(() => null); if (b) g.drawImage(b, p.x, p.y, p.w, p.h) }
          else {
            g.font = `${p.italic ? 'italic ' : ''}${p.bold ? 700 : 400} ${p.size}px Poppins, sans-serif`
            g.fillStyle = p.color
            g.textAlign = p.align
            g.textBaseline = 'top'
            const lines = p.text.split('\n').flatMap((l) => { const out = ['']; for (const w of l.split(' ')) { const t = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (g.measureText(t).width > p.w - 14 && out.at(-1)) out.push(w); else out[out.length - 1] = t } return out })
            const x = p.align === 'center' ? p.x + p.w / 2 : p.align === 'right' ? p.x + p.w - 7 : p.x + 7, top = p.middle ? p.y + Math.max(0, (p.h - lines.length * p.size * 1.2) / 2) : p.y + 4
            lines.forEach((l, i) => g.fillText(l, x, top + i * p.size * 1.2))
          }
        }
        made.push(c.toDataURL('image/webp', 0.85))
        if (!live) return
        setUrls([...made])
      }
    })().catch(() => live && setError(true))
    return () => { live = false }
  }, [asset.id])
  if (error) return <p className="p-8 text-center text-sm text-soft">These slides could not be shown. You can still download the file.</p>
  return urls ? <><img src={urls[n - 1]} alt={`Slide ${n}`} className="max-h-full min-h-0 max-w-full shadow-sm" /><Pager n={n} of={urls.length} onChange={setN} /></> : <Spinner label="Reading the slides" />
}

function FontView({ asset }: { asset: Asset }) {
  const [sample, setSample] = useState('The quick brown fox jumps over the lazy dog'), font = asset.font
  return (
    <div className="size-full overflow-y-auto rounded-lg bg-white p-6">
      <label className="mb-5 block text-[13px]"><span className="mb-1 block text-soft">Try your own words</span><input className="field" value={sample} onChange={(e) => setSample(e.target.value)} /></label>
      <div style={{ fontFamily: `"${fontFamily(asset)}"` }}>
        {(font?.variable ? font.weights : [font?.weights[0] ?? 400]).map((w) => <div key={w} className="mb-4"><p className="mb-0.5 text-xs text-soft" style={{ fontFamily: 'Poppins' }}>{weightName(w)}, {w}</p><p className="break-words text-3xl leading-snug" style={{ fontWeight: font?.variable ? w : 400 }}>{sample || 'Aa'}</p></div>)}
        <p className="mt-6 break-all text-xl leading-relaxed">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &?!%</p>
      </div>
    </div>
  )
}

const CHECKS = { background: 'repeating-conic-gradient(#e2dceb 0 25%, #fff 0 50%) 0 0/20px 20px' }
export function Preview({ asset: a }: { asset: Asset }) {
  const url = useAssetUrl(['image', 'svg', 'gif', 'video', 'audio'].includes(a.type) ? a.id : undefined)
  if (a.type === 'pdf') return <PdfView asset={a} />
  if (a.type === 'docx') return <WordView asset={a} />
  if (a.type === 'pptx') return <SlidesView asset={a} />
  if (a.type === 'font') return <FontView asset={a} />
  if (a.type === 'icc') return <div className="max-w-sm px-6 text-center"><div className="mx-auto mb-4 size-24"><AssetFace asset={a} /></div><p className="font-medium">{a.description || a.name}</p><p className="mt-1 text-[13px] text-soft">A description of a press and its paper. Choose it under Print, Colours in any design that is set up for print.</p></div>
  if (!url) return <Spinner label="Opening" />
  if (a.type === 'video') return <video src={url} controls className="max-h-full min-h-0 max-w-full rounded-lg bg-shade" />
  if (a.type === 'audio') return <div className="w-full max-w-md px-6"><div className="mx-auto mb-5 size-28"><AssetFace asset={a} /></div><audio src={url} controls className="w-full" /></div>
  return <img src={url} alt={a.description || a.name} className="max-h-full min-h-0 max-w-full object-contain" style={a.alpha ? CHECKS : undefined} />
}

const ROLES: [AssetRole, string][] = [['photo', 'Photo'], ['graphic', 'Graphic'], ['illustration', 'Illustration'], ['icon', 'Icon']]
const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => <div className="flex justify-between gap-4 py-1.5"><dt className="shrink-0 text-soft">{name}</dt><dd className="min-w-0 break-words text-right">{children}</dd></div>

export function Tags({ value, onChange, known = [] }: { value: string[]; onChange: (t: string[]) => void; known?: string[] }) {
  const [draft, setDraft] = useState('')
  const add = () => { const t = draft.split(',').map((x) => x.trim().toLowerCase().slice(0, 40)).filter(Boolean); if (t.length) onChange([...new Set([...value, ...t])]); setDraft('') }
  return (
    <div>
      {value.length > 0 && <ul className="mb-2 flex flex-wrap gap-1.5">{value.map((t) => <li key={t} className="flex items-center gap-0.5 rounded-full bg-brand-tint py-0.5 pl-2.5 pr-1 text-xs text-brand-deep">{t}<button type="button" aria-label={`Remove tag ${t}`} className="grid size-5 place-items-center rounded-full hover:bg-raise" onClick={() => onChange(value.filter((x) => x !== t))}><X size={12} /></button></li>)}</ul>}
      <input className="field" aria-label="Add a tag" placeholder="Add a tag, then press Enter" list="known-tags" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
      <datalist id="known-tags">{known.filter((t) => !value.includes(t)).slice(0, 30).map((t) => <option key={t} value={t} />)}</datalist>
    </div>
  )
}

function Sheet({ asset: a }: { asset: Asset }) {
  const { assetFolders, collections } = useWork(), workspace = useWorkspace((s) => s.workspace)
  const tags = useLibrary((s) => s.assets).flatMap((x) => x.tags ?? [])
  useLibrary((s) => s.designs)
  const used = usageOf(a.id), path = folderPath(a.folderId, assetFolders)
  const account = useAccount((s) => s.me), lead = useAccount((s) => !!s.teams.find((t) => t.id === a.online?.teamId)?.can.includes('assets'))
  const go = useNavigate(), [busy, setBusy] = useState(false)
  const [name, setName] = useState(a.name), [about, setAbout] = useState(a.description ?? '')
  useEffect(() => { setName(a.name); setAbout(a.description ?? '') }, [a.id, a.name, a.description])
  useEffect(() => { markUsed([a.id]) }, [a.id])
  const close = () => showDetails(null)
  const can = workspace && !a.trashedAt && workspace.accepts(a)
  return (
    <Modal bare title={a.name} width={1040} onClose={close} footer={<>
      <Button icon={Download} onClick={() => void downloadAsset(a)}>Download</Button>
      {!a.trashedAt && <Button icon={Copy} onClick={() => void duplicateAssets([a.id]).then(([c]) => { if (c) { toast(`${c.name} added`, 'success'); showDetails(c.id) } })}>Duplicate</Button>}
      {!a.trashedAt && <Button icon={Trash2} className="mr-auto" onClick={() => void confirmTrash([a]).then((ok) => ok && close())}>Move to trash</Button>}
      {!workspace && !a.trashedAt && canStart(a) && <Button variant="primary" icon={Plus} disabled={busy} onClick={() => { setBusy(true); void startFromAsset(go, a).then((ok) => { setBusy(false); if (ok) close() }) }}>{busy ? 'Opening' : 'Use in a new project'}</Button>}
      {can && <Button variant="primary" icon={Plus} onClick={() => { close(); closeLibrary(); void workspace.insert([a]) }}>{workspace.label}</Button>}
    </>}>
      <div className="grid md:grid-cols-[1fr_320px]">
        <div className="relative flex h-[34dvh] items-center justify-center overflow-hidden bg-stage p-4 md:h-[66dvh]"><Preview asset={a} /></div>
        <div className="thin-scroll space-y-5 px-5 py-4 text-[13px] md:max-h-[66dvh] md:overflow-y-auto">
          <div className="flex items-end gap-1.5">
            <label className="min-w-0 flex-1"><span className="mb-1 block text-soft">Name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name.trim() !== a.name) void patchAsset(a.id, { name: name.trim() }); else setName(a.name) }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
            <IconButton icon={Star} tip="none" label={a.starred ? 'Remove from favourites' : 'Add to favourites'} active={!!a.starred} className={cx('size-10', a.starred && '[&_svg]:fill-current')} onClick={() => void patchAsset(a.id, { starred: !a.starred })} />
          </div>
          <dl className="divide-y divide-line rounded-xl border border-line px-3">
            <Fact name="Format">{formatOf(a)}</Fact>
            <Fact name="Size">{formatBytes(a.size)}</Fact>
            {!!a.width && !!a.height && <Fact name={a.type === 'video' ? 'Resolution' : 'Dimensions'}>{Math.round(a.width)} × {Math.round(a.height)} px</Fact>}
            {a.duration !== undefined && <Fact name="Duration">{formatTime(a.duration)}</Fact>}
            {!!a.pages && <Fact name={a.type === 'pptx' ? 'Slides' : 'Pages'}>{a.pages}</Fact>}
            {isPicture(a) && a.alpha !== undefined && <Fact name="Transparency">{a.type === 'svg' ? 'Supported' : a.alpha ? 'Has see-through parts' : 'None'}</Fact>}
            {a.type === 'font' && <><Fact name="Family">{a.font?.name || fontFamily(a)}</Fact><Fact name="In the font list">{fontFamily(a)}</Fact><Fact name="Weights">{(a.font?.weights ?? [400]).map(weightName).join(', ')}{a.font?.italic ? ', italic' : ''}</Fact></>}
            {a.online?.owner && <Fact name="Added by">{a.online.owner.name}</Fact>}
            <Fact name="Added">{timeAgo(a.createdAt)}</Fact>
            {a.accessedAt && <Fact name="Last used">{timeAgo(a.accessedAt)}</Fact>}
          </dl>
          <section><h3 className="mb-1.5 font-medium">Used in</h3>
            {used.designs.length || used.kits.length ? <ul className="space-y-1">{used.designs.map((d) => <li key={d.id} className="truncate"><Link to={d.trashedAt ? '/deleted' : designPath(d)} onClick={() => { close(); closeLibrary() }} className="text-brand-deep underline">{d.title}</Link>{d.trashedAt ? <span className="text-soft"> (recently deleted)</span> : ''}</li>)}{used.kits.map((k) => <li key={k.id}><Link to="/brand" onClick={() => { close(); closeLibrary() }} className="text-brand-deep underline">{k.name}</Link> <span className="text-soft">brand kit</span></li>)}</ul> : <p className="text-soft">No project uses this file yet.</p>}
          </section>
          {!a.trashedAt && <>
            {a.online?.teamId && (a.ownerId === account?.id || lead) && <label className="block"><span className="mb-1.5 block font-medium">Who can change it</span><select className="field" value={a.online.editableBy} onChange={(e) => void setEditable(a, e.target.value as 'editors' | 'owner').catch((x: Error) => toast(x.message, 'error'))}><option value="editors">Everyone who can edit</option><option value="owner">Only the person who added it, and admins</option></select></label>}
            <section><h3 className="mb-1.5 font-medium">Folder</h3><Popover width={260} panelClass="p-2" trigger={({ toggle, open }) => <Button size="sm" icon={FolderInput} aria-expanded={open} onClick={toggle}>{path.map((f) => f.name).join(' / ') || 'Not in a folder'}</Button>}>{(done) => <FolderSelect value={a.folderId ?? null} onPick={(id) => { void moveAssets([a.id], id); done() }} />}</Popover></section>
            <section><h3 className="mb-1.5 font-medium">Tags</h3><Tags value={a.tags ?? []} known={[...new Set(tags)]} onChange={(t) => void patchAsset(a.id, { tags: t })} /></section>
            <label className="block"><span className="mb-1.5 block font-medium">Description</span><textarea className="field h-20 resize-y py-2" maxLength={1000} value={about} onChange={(e) => setAbout(e.target.value)} onBlur={() => about !== (a.description ?? '') && void patchAsset(a.id, { description: about.trim() })} /></label>
            {isPicture(a) && <label className="block"><span className="mb-1.5 block font-medium">List it with</span><select className="field" value={a.role ?? 'photo'} onChange={(e) => void patchAsset(a.id, { role: e.target.value as AssetRole })}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}s</option>)}</select></label>}
            {collections.length > 0 && <fieldset><legend className="mb-1.5 font-medium">Collections</legend>{collections.map((c) => { const on = c.assetIds.includes(a.id); return <label key={c.id} className="flex items-center gap-2 py-1"><input type="checkbox" className="accent-brand" checked={on} onChange={() => void (on ? removeFromCollection(c.id, [a.id]) : addToCollection(c.id, [a.id]))} />{c.name}</label> })}</fieldset>}
          </>}
        </div>
      </div>
    </Modal>
  )
}

export default function Details() {
  const id = useDetails((s) => s.id), asset = useLibrary((s) => s.assets.find((a) => a.id === id))
  return asset ? <Sheet key={asset.id} asset={asset} /> : null
}
