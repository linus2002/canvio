import { ChevronLeft, ChevronRight, CirclePlay, ImageIcon, Info, OctagonAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PLATFORMS, formatOf, hashtagsIn, weigh, wordsFor, type Problem } from '../../../shared/social.mjs'
import { formatBytes, formatTime } from '@/utils'
import type { Draft, TargetDraft } from './draft'
import { isFilm, mediaUrl } from './media'
import { PlatformMark } from './parts'
import type { Account } from './types'

/* How a post will be laid out: the right shape, what is cut off and what is left out. These are CANVIO's own drawings, not copies of the platforms' screens. */

/** What is visible before "more", roughly, on a phone. */
const FOLD = { facebook: 480, instagram: 125, tiktok: 90, linkedin: 210, pinterest: 60, youtube: 100, x: 280 }

function Words({ text, fold, className }: { text: string; fold: number; className?: string }) {
  const [all, setAll] = useState(false), long = [...text].length > fold, shown = all || !long ? text : `${[...text].slice(0, fold).join('').trimEnd()}… `
  return (
    <p className={className ?? 'whitespace-pre-wrap break-words text-[13px]'}>
      {shown.split(/((?:^|\s)[#@][\p{L}\p{N}_.]+|https?:\/\/\S+)/u).map((w, i) => (i % 2 ? <span key={i} className="font-medium">{w}</span> : w))}
      {long && <button type="button" className="rounded underline underline-offset-2" onClick={() => setAll(!all)}>{all ? 'less' : 'more'}</button>}
    </p>
  )
}

function Media({ draft, index, fit, cover }: { draft: Draft; index: number; fit: 'cover' | 'contain'; cover?: string }) {
  const m = draft.media[Math.min(index, draft.media.length - 1)]
  if (!m) return <div className="grid size-full place-items-center bg-stage text-soft"><ImageIcon size={26} /></div>
  const style = { objectFit: fit } as const
  if (isFilm(m)) return <video key={m.id} src={mediaUrl(m.id)} poster={cover ? mediaUrl(cover) : m.thumb ? mediaUrl(m.id, 'thumb') : undefined} controls playsInline preload="none" className="size-full" style={style} aria-label={`Video ${m.name}`} />
  return <img src={mediaUrl(m.id)} alt={`Picture ${index + 1} of the post`} className="size-full" style={style} />
}

function Slides({ draft, ratio, fit, cover, children }: { draft: Draft; ratio: number; fit: 'cover' | 'contain'; cover?: string; children?: React.ReactNode }) {
  const [at, setAt] = useState(0), n = draft.media.length, i = Math.min(at, Math.max(0, n - 1))
  return (
    <div className="relative overflow-hidden bg-stage" style={{ aspectRatio: ratio }}>
      <Media draft={draft} index={i} fit={fit} cover={cover} />
      {n > 1 && (
        <>
          <span className="absolute right-2 top-2 rounded-full bg-shade/75 px-2 py-0.5 text-xs text-white">{i + 1}/{n}</span>
          <button type="button" aria-label="Previous file" disabled={!i} onClick={() => setAt(i - 1)} className="absolute left-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-card/90 shadow disabled:opacity-0"><ChevronLeft size={18} /></button>
          <button type="button" aria-label="Next file" disabled={i >= n - 1} onClick={() => setAt(i + 1)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-card/90 shadow disabled:opacity-0"><ChevronRight size={18} /></button>
        </>
      )}
      {children}
    </div>
  )
}

export function Preview({ draft, target, account }: { draft: Draft; target: TargetDraft; account: Account | undefined }) {
  const { platform, format, options } = target, f = formatOf(platform, format), words = f.noText ? '' : wordsFor(platform, draft, target), first = draft.media[0]
  const own = first?.width && first.height ? first.width / first.height : f.best[0] / f.best[1], name = account?.name ?? PLATFORMS[platform].name, fold = FOLD[platform]
  const head = (note: string) => <div className="flex items-center gap-2.5 p-3"><PlatformMark platform={platform} size={34} className="rounded-full" /><span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{name}</span><span className="block text-xs text-soft">{note}</span></span></div>
  const host = (() => { try { return new URL(draft.link).host } catch { return '' } })()

  if (['story', 'reel', 'short'].includes(format) || platform === 'tiktok') return (
    <div className="mx-auto w-[min(270px,100%)] overflow-hidden rounded-2xl border border-line bg-shade">
      <div className="relative" style={{ aspectRatio: 9 / 16 }}>
        <Slides draft={draft} ratio={9 / 16} fit="contain" cover={options.coverId} />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-ink/70 to-transparent p-3 pb-8 text-white"><PlatformMark platform={platform} size={26} className="rounded-full" /><span className="truncate text-[13px] font-medium">{name}</span></div>
      </div>
      {!f.noText && <div className="space-y-1 p-3 text-white">{(options.title || platform === 'youtube') && <p className="text-[13px] font-semibold">{options.title || 'Title'}</p>}<Words text={words} fold={fold} className="whitespace-pre-wrap break-words text-xs" /></div>}
    </div>
  )
  if (platform === 'youtube') return (
    <div className="overflow-hidden rounded-xl border border-line"><Slides draft={draft} ratio={16 / 9} fit="contain" cover={options.coverId} /><div className="flex gap-2.5 p-3"><PlatformMark platform={platform} size={34} className="rounded-full" /><div className="min-w-0"><p className="line-clamp-2 text-sm font-semibold">{options.title || 'Give the video a title'}</p><p className="mb-2 text-xs text-soft">{name}</p><Words text={words} fold={fold} /></div></div></div>
  )
  if (platform === 'pinterest') return (
    <div className="mx-auto w-[min(270px,100%)]"><div className="overflow-hidden rounded-2xl"><Slides draft={draft} ratio={Math.max(0.5, own)} fit="cover" cover={options.coverId} /></div><div className="px-1 pt-2">{options.title && <p className="text-sm font-semibold">{options.title}</p>}<Words text={words} fold={fold} /><p className="mt-1 truncate text-xs text-soft">{[options.boardName ?? 'No board chosen', host].filter(Boolean).join(', ')}</p></div></div>
  )
  // Feeds cut very tall or wide pictures to the shapes they allow.
  const ratio = platform === 'instagram' ? Math.min(1.91, Math.max(0.8, own)) : Math.min(1.91, Math.max(platform === 'x' ? 0.75 : 0.8, own))
  const link = draft.link && !draft.media.length && ['facebook', 'linkedin'].includes(platform)
  const box = draft.media.length > 0 && <Slides draft={draft} ratio={ratio} fit="cover" />
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      {head('Now')}
      {platform === 'instagram' ? <>{box || <Slides draft={draft} ratio={0.8} fit="cover" />}<div className="p-3"><Words text={words} fold={fold} /></div></> : <><div className="px-3 pb-3">{words ? <Words text={words} fold={fold} /> : !draft.media.length && <p className="text-[13px] text-soft">Your words show up here.</p>}</div>{box}</>}
      {link && <div className="border-t border-line bg-ground p-3"><p className="text-xs text-soft">{host}</p><p className="truncate text-[13px] font-medium">{draft.link}</p><p className="mt-1 text-xs text-soft">{PLATFORMS[platform].name} adds the title and picture of the page itself.</p></div>}
    </div>
  )
}

export const ProblemList = ({ list }: { list: Problem[] }) => (list.length ? (
  <ul className="space-y-1.5">
    {list.map((p) => <li key={p.text} className={`flex gap-2 rounded-lg px-3 py-2 text-[13px] ${p.level === 'stop' ? 'bg-bad-tint text-danger' : 'bg-ground text-soft'}`}>{p.level === 'stop' ? <OctagonAlert size={16} className="mt-0.5 shrink-0" /> : <Info size={16} className="mt-0.5 shrink-0" />}<span><span className="sr-only">{p.level === 'stop' ? 'Has to be fixed: ' : 'Good to know: '}</span>{p.text}</span></li>)}
  </ul>
) : null)

const shapes = (r: [number, number] | undefined) => (r ? `${+(1 / r[0]).toFixed(2)} : 1 upright to ${r[1] >= 1 ? `${+r[1].toFixed(2)} : 1 wide` : `${+(1 / r[1]).toFixed(2)} : 1 upright`}` : 'Any shape')
/** What the platform allows, next to what the post has. */
export function Rules({ draft, target }: { draft: Draft; target: TargetDraft }) {
  const p = PLATFORMS[target.platform], f = formatOf(target.platform, target.format), words = wordsFor(target.platform, draft, target), most = f.text ?? p.text, tags = hashtagsIn(words).length
  const rows: [string, string][] = [
    ['Text', f.noText ? 'None, this format has no caption' : `${weigh(target.platform, words).toLocaleString()} of ${most.toLocaleString()} characters`],
    ...(p.hashtags ? [['Hashtags', `${tags} of ${p.hashtags}`] as [string, string]] : []),
    ['Best size', `${f.best[0]} × ${f.best[1]} px`], ['Shape', shapes(f.ratio)],
    ...(f.images ? [['Pictures', `Up to ${f.images.max}, ${formatBytes(f.images.bytes)} each`] as [string, string]] : []),
    ...(f.video ? [['Video', `${f.video.seconds ? `${f.video.seconds[0]} s to ${f.video.seconds[1] < 120 ? `${f.video.seconds[1]} s` : f.video.seconds[1] < 7200 ? `${Math.round(f.video.seconds[1] / 60)} min` : `${Math.round(f.video.seconds[1] / 3600)} h`}, ` : ''}up to ${formatBytes(f.video.bytes)}`] as [string, string]] : []),
    ...draft.media.slice(0, 3).map((m, i): [string, string] => [draft.media.length > 1 ? `File ${i + 1}` : 'Your file', [m.width && m.height ? `${m.width} × ${m.height} px` : '', m.duration ? formatTime(m.duration) : '', formatBytes(m.size)].filter(Boolean).join(', ')]),
  ]
  return <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="text-right tabular-nums">{v}</dd></div>)}</dl>
}

export function FilmFrame({ id, className }: { id: string; className?: string }) {
  const [on, setOn] = useState(false)
  useEffect(() => setOn(false), [id])
  return on ? <video src={mediaUrl(id)} autoPlay controls playsInline className={className} /> : <button type="button" aria-label="Play video" onClick={() => setOn(true)} className={`grid place-items-center bg-shade text-white ${className ?? ''}`}><CirclePlay size={32} /></button>
}
