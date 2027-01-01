import { Copy, Download, ExternalLink, FolderDown, Heart, ImageDown, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { getAsset } from '@/services/assets'
import { useWorkspace } from '@/features/assets/workspace'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { downloadBlob, errorMessage, formatBytes } from '@/utils'
import { categoryOf } from './categories'
import { providerOf } from './feed'
import { ListMenu } from './Lists'
import { toggleFavourite, useMemory } from './memory'
import { Preview } from './Preview'
import { canPlace, creditLine, keep, makeBackground, putToUse, sourceOf } from './place'
import { clock, playSound, stopSound, usePlaying } from './player'
import { colorsIn, recolored } from './recolor'
import { Items, TIER } from './Results'
import { useFeed } from './state'
import { gist, truly } from './gist'
import type { Ask, Found } from './types'

const Out = ({ href, children }: { href?: string; children: string }) => (href ? <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand-deep underline underline-offset-2">{children}<ExternalLink size={12} /></a> : <>{children}</>)

function Related({ f, onInfo }: { f: Found; onInfo: (f: Found) => void }) {
  const [word = '', other = ''] = useMemo(() => gist(f), [f]), asks = useMemo(() => [word, other].map((q): Ask => ({ q, type: f.type, filters: {} })), [word, other, f.type])
  const a = useFeed(asks[0], !!word, 8).state, first = truly(word, a.items).filter((x) => x.id !== f.id), b = useFeed(asks[1], !!other && !a.loading && first.length < 4, 8).state
  const items = [...first, ...truly(other, b.items).filter((x) => x.id !== f.id && !first.some((y) => y.id === x.id))].slice(0, f.type === 'audio' ? 3 : 8)
  return items.length ? <section aria-label="Related" className="mt-5 border-t border-line pt-4"><h3 className="mb-2 text-[13px] font-medium">Related</h3><Items items={items} type={f.type} onInfo={onInfo} /></section> : null
}

/** Moves the colours of a drawing before it is added. */
function Colours({ f, to, onChange }: { f: Found; to: Record<string, string>; onChange: (to: Record<string, string>) => void }) {
  const list = useMemo(() => colorsIn(f), [f])
  if (!list.length) return null
  return (
    <div role="group" aria-label="Colours" className="mb-4 flex flex-wrap items-center gap-2 text-[13px]"><span className="mr-1 text-soft">Colours</span>
      {list.map((h, i) => { const now = to[h] ?? (h === 'currentcolor' ? '#000000' : h); return <label key={h} className="relative size-7 cursor-pointer rounded-full ring-1 ring-inset ring-ink/15 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand" style={{ background: now }}><input type="color" aria-label={`Colour ${i + 1}, ${now}`} className="absolute inset-0 size-full cursor-pointer opacity-0" value={now} onChange={(e) => onChange({ ...to, [h]: e.target.value })} /></label> })}
      {Object.keys(to).length > 0 && <Button size="sm" icon={RotateCcw} onClick={() => onChange({})}>Original colours</Button>}
    </div>
  )
}

export function Details({ f: piece, onClose, onOther }: { f: Found; onClose: () => void; onOther: (f: Found) => void }) {
  const [to, setTo] = useState<Record<string, string>>({}), f = useMemo(() => recolored(piece, to), [piece, to]), [busy, setBusy] = useState(false)
  const liked = useMemory((s) => s.favourites.some((x) => x.id === piece.id)), playing = usePlaying() === piece.id, mine = useLibrary((s) => (piece.asset ? s.assets.find((a) => a.id === piece.asset) : undefined))
  const source = sourceOf(piece), from = providerOf(piece.provider), place = canPlace(f), file = !!(f.file || f.svg || f.asset || f.thumb?.startsWith('data:image/svg+xml,')), design = useWorkspace((s) => !!s.workspace?.found)
  useEffect(() => { setTo({}); return stopSound }, [piece])
  const run = async (what: () => Promise<unknown>) => { setBusy(true); try { await what() } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) } }
  const kept = () => keep(f.svg || f.file || f.asset ? f : { ...f, svg: decodeURIComponent(f.thumb!.slice(19)) })
  const save = () => run(async () => { await kept(); toast(`${f.name} is in your media library`, 'success') })
  const load = () => run(async () => { const a = await kept(), blob = (await getAsset(a.id))?.blob; if (!blob) throw new Error('This file is no longer here.'); downloadBlob(blob, a.name) })
  const rows: [string, React.ReactNode][] = [
    ['Category', categoryOf(piece.type).title],
    ['Library', <Out key="l" href={piece.page || from.link}>{from.name}</Out>],
    ...(piece.set && piece.set !== from.name ? [['Collection', piece.set] as [string, string]] : []),
    ...(piece.author ? [['Made by', <Out key="a" href={piece.authorUrl}>{piece.author}</Out>] as [string, React.ReactNode]] : []),
    ['Licence', <Out key="c" href={piece.licence.url}>{piece.licence.name}</Out>],
    ['Credit', piece.licence.credit ? 'Name the maker where you publish this' : 'Not required'],
    ...(piece.tier && piece.tier !== 'free' ? [['Price', `${TIER[piece.tier]}. This CANVIO sells nothing yet, so you can use it.`] as [string, string]] : []),
    ...(piece.width && piece.height && !piece.insert ? [['Size', `${Math.round(piece.width)} × ${Math.round(piece.height)}${mine ? `, ${formatBytes(mine.size)}` : ''}`] as [string, string]] : []),
    ...(piece.duration ? [['Length', clock(piece.duration)] as [string, string]] : []),
    ['Format', piece.insert && !piece.file ? 'Editable element' : piece.format.toUpperCase()],
  ]
  // A picture fills the page well. A drawing on nothing would not.
  const fills = design && (piece.type === 'photo' || (piece.type === 'graphic' && ['pattern', 'texture'].includes(piece.group) && !piece.insert))
  return (
    <Modal title={piece.name} onClose={onClose} width={560} footer={<>
      {file && !piece.asset && <Button icon={FolderDown} disabled={busy} onClick={() => void save()}>Save to library</Button>}
      {file && <Button icon={Download} disabled={busy} onClick={() => void load()}>Download</Button>}
      {place && <Button variant="primary" icon={Plus} disabled={busy} onClick={() => void run(async () => { if (await putToUse(f)) onClose() })}>{busy ? 'Adding' : 'Add'}</Button>}
    </>}>
      <div className="paper mb-4 grid h-64 place-items-center overflow-hidden rounded-xl bg-ground p-4">
        {piece.type === 'video' && piece.file ? <video key={piece.id} src={piece.file} poster={piece.preview || piece.thumb} controls muted playsInline preload="none" className="max-h-full max-w-full rounded-lg" />
          : piece.type === 'audio' ? <Button icon={playing ? Pause : Play} onClick={() => void playSound(piece)}>{playing ? 'Stop' : 'Play'}</Button>
            : <Preview key={piece.id} f={f} large className="[&_img]:!object-contain" />}
      </div>
      <Colours f={piece} to={to} onChange={setTo} />
      <dl className="grid grid-cols-[88px_1fr] gap-x-3 gap-y-2 text-[13px]">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
      {piece.note && <p className="mt-3 rounded-lg bg-ground px-3 py-2 text-[13px]">{piece.note}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" icon={Heart} aria-pressed={liked} onClick={() => toggleFavourite(piece)} className={liked ? '[&_svg]:fill-current text-brand-deep' : ''}>{liked ? 'In favourites' : 'Add to favourites'}</Button>
        <ListMenu f={piece} />
        {fills && <Button size="sm" icon={ImageDown} disabled={busy} onClick={() => void run(async () => { await makeBackground(f); onClose() })}>Set as page background</Button>}
        {source && <Button size="sm" icon={Copy} onClick={() => void navigator.clipboard.writeText(creditLine(source)).then(() => toast('Credit copied', 'success'), () => toast('The credit could not be copied', 'error'))}>Copy credit</Button>}
      </div>
      <Related f={piece} onInfo={onOther} />
    </Modal>
  )
}
