import { CalendarClock, CircleAlert, CircleCheck, CircleDashed, Film, ImageOff, LoaderCircle, PencilLine, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { PLATFORMS, type PlatformId } from '../../../shared/social.mjs'
import { Button } from '@/components/ui'
import { cx } from '@/utils'
import { isFilm, mediaUrl } from './media'
import type { MediaItem, Post, PostStatus, Review } from './types'

/* Marks and labels used on every social screen. The platforms' own logos are not ours to redraw, so each gets a plain letter in its colour. */

const LETTER: Record<PlatformId, string> = { facebook: 'Fb', instagram: 'Ig', tiktok: 'Tt', linkedin: 'in', pinterest: 'Pi', youtube: 'Yt', x: 'X' }
export const PlatformMark = ({ platform, size = 24, className, named }: { platform: PlatformId; size?: number; className?: string; named?: boolean }) => (
  <span role={named ? 'img' : undefined} aria-label={named ? PLATFORMS[platform].name : undefined} aria-hidden={named ? undefined : true} title={PLATFORMS[platform].name} className={cx('inline-grid shrink-0 place-items-center rounded-md font-semibold leading-none text-white', className)} style={{ width: size, height: size, background: PLATFORMS[platform].color, fontSize: Math.round(size * 0.46) }}>{LETTER[platform]}</span>
)

/** Each state has its own colour, sign and word, so none of them depends on colour alone. */
export const STATUS: Record<PostStatus, { label: string; icon: LucideIcon; ink: string; tint: string; line: string }> = {
  draft: { label: 'Draft', icon: PencilLine, ink: '#5f5570', tint: '#f3f0f7', line: '#a89fb6' },
  scheduled: { label: 'Scheduled', icon: CalendarClock, ink: '#4b00a8', tint: '#f2e6ff', line: '#7a2be0' },
  publishing: { label: 'Publishing', icon: LoaderCircle, ink: '#84500a', tint: '#fff2dc', line: '#c77700' },
  published: { label: 'Published', icon: CircleCheck, ink: '#17653a', tint: '#e3f5ea', line: '#2e9a5b' },
  failed: { label: 'Failed', icon: CircleAlert, ink: '#a42620', tint: '#fdecef', line: '#c2312b' },
}
export function StatusBadge({ status, className }: { status: PostStatus; className?: string }) {
  const s = STATUS[status]
  return <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', className)} style={{ color: s.ink, background: s.tint }}><s.icon size={13} className={status === 'publishing' ? 'animate-spin motion-reduce:animate-none' : undefined} />{s.label}</span>
}
export const REVIEW: Record<Exclude<Review, 'none'>, { label: string; ink: string; tint: string }> = {
  pending: { label: 'In review', ink: '#1a5a7d', tint: '#e3f2fb' }, approved: { label: 'Approved', ink: '#17653a', tint: '#e3f5ea' }, changes: { label: 'Changes requested', ink: '#84500a', tint: '#fff2dc' }, rejected: { label: 'Rejected', ink: '#a42620', tint: '#fdecef' },
}
export const ReviewBadge = ({ review }: { review: Review }) => (review === 'none' ? null : <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium" style={{ color: REVIEW[review].ink, background: REVIEW[review].tint }}><CircleDashed size={13} />{REVIEW[review].label}</span>)

/** The name of a post in lists: its title, or how it begins. */
export const nameOf = (p: Pick<Post, 'title' | 'text'>): string => p.title || p.text.trim().split('\n')[0].slice(0, 80) || 'Post without words'

export function MediaThumb({ media, className, contain, label }: { media: MediaItem | undefined; className?: string; contain?: boolean; label?: string }) {
  const [broken, setBroken] = useState(false)
  if (!media) return null
  const src = mediaUrl(media.id, media.thumb ? 'thumb' : undefined), plain = !media.thumb && isFilm(media)
  return (
    <span className={cx('relative block overflow-hidden bg-ground', className)}>
      {media.missing || broken || plain ? <span className="grid size-full place-items-center text-soft">{plain && !media.missing ? <Film size={20} /> : <ImageOff size={20} />}</span> : <img src={src} alt={label ?? ''} loading="lazy" draggable={false} onError={() => setBroken(true)} className={cx('size-full', contain ? 'object-contain' : 'object-cover')} />}
      {isFilm(media) && !plain && <span className="absolute bottom-1 right-1 grid size-5 place-items-center rounded bg-shade/75 text-white"><Film size={12} /></span>}
    </span>
  )
}

export const Card = ({ title, note, action, children, className }: { title?: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={cx('rounded-2xl border border-line bg-card p-5', className)}>
    {title && <div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-soft">{note}</p>}</div>{action}</div>}
    {children}
  </section>
)
export const PageHead = ({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-xl font-semibold">{title}</h1>{note && <p className="mt-1 max-w-2xl text-sm text-soft">{note}</p>}</div>{children && <div className="flex flex-wrap gap-2">{children}</div>}</div>
)
export const Label = ({ text, children, hint, htmlFor }: { text: React.ReactNode; children: React.ReactNode; hint?: React.ReactNode; htmlFor?: string }) => (
  <label htmlFor={htmlFor} className="block text-[13px] font-medium"><span className="mb-1.5 block">{text}</span>{children}{hint && <span className="mt-1 block text-xs font-normal text-soft">{hint}</span>}</label>
)
export const Pick = ({ label, value, onChange, options, className, disabled }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; className?: string; disabled?: boolean }) => (
  <select aria-label={label} disabled={disabled} className={cx('field h-9 w-auto max-w-full disabled:opacity-60', className)} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
)
/** Says that what is on screen may be old, because asking for it again did not work. */
export const Stale = ({ error, again }: { error: Error; again: () => void }) => <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 text-sm"><span className="min-w-0 flex-1"><span className="font-medium">This may be out of date.</span> {error.message}</span><Button onClick={again}>Try again</Button></div>
