import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, pictureUrl, type Role } from '@/services/workspace/api'
import { toast } from '@/stores/ui'
import type { AccessLevel } from '@/types'
import { cx, errorMessage } from '@/utils'
import { canvasToBlob } from '@/utils'

/* Small things every screen about people uses. */

const TONES = ['#7100d6', '#0b7a75', '#b4236a', '#1f5fbf', '#9a5b00', '#3f7d20', '#a63a1e', '#4b00a8']
/** Always the same colour for the same person, dark enough for white letters. */
export const toneOf = (key: string): string => TONES[[...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TONES.length]

export function Avatar({ person, size = 32, color, online, className }: { person: { id?: string | null; name: string; picture?: string | null }; size?: number; color?: string; online?: boolean; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const src = pictureUrl(person.picture)
  return (
    <span className={cx('relative inline-block shrink-0', className)} style={{ width: size, height: size }}>
      {src && broken !== src
        ? <img src={src} alt="" onError={() => setBroken(src)} className="size-full rounded-full object-cover" style={color ? { boxShadow: `0 0 0 2px ${color}` } : undefined} />
        : <span aria-hidden className="grid size-full place-items-center rounded-full font-semibold text-white" style={{ background: color ?? toneOf(person.id ?? person.name), fontSize: size * 0.4 }}>{(person.name.trim() || '?')[0].toLocaleUpperCase()}</span>}
      {online && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-[#1f9d55]" title="Online now" />}
    </span>
  )
}

export function TeamLogo({ team, size = 32 }: { team: { id: string; name: string; logo?: string | null }; size?: number }) {
  const src = pictureUrl(team.logo)
  return src
    ? <img src={src} alt="" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-lg font-semibold text-white" style={{ width: size, height: size, background: toneOf(team.id), fontSize: size * 0.4 }}>{(team.name.trim() || '?')[0].toLocaleUpperCase()}</span>
}

export const LEVEL_LABEL: Record<AccessLevel | 'manage' | 'none', string> = { view: 'Can view', comment: 'Can comment', edit: 'Can edit', manage: 'Can manage', none: 'No access' }
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', editor: 'Editor', commenter: 'Commenter', viewer: 'Viewer' }
export const ROLE_NOTE: Record<Role, string> = {
  owner: 'Everything, including billing details, deleting the team and handing it over', admin: 'Manage members, projects, files and team settings', editor: 'Create and edit projects, and add files',
  commenter: 'See projects and take part in discussions', viewer: 'See projects, without changing anything',
}
const SELECT = 'rounded-md border border-line bg-white px-2 py-1 text-[13px]'
export const LevelSelect = <T extends AccessLevel | 'none'>({ value, onChange, label, none, className }: { value: T; onChange: (v: T) => void; label: string; none?: boolean; className?: string }) => (
  <select aria-label={label} className={cx(SELECT, className)} value={value} onChange={(e) => onChange(e.target.value as T)}>
    {(['view', 'comment', 'edit', ...(none ? ['none'] : [])] as (AccessLevel | 'none')[]).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
  </select>
)
export const RoleSelect = ({ value, onChange, label, admin, className }: { value: Role; onChange: (v: Role) => void; label: string; admin: boolean; className?: string }) => (
  <select aria-label={label} className={cx(SELECT, className)} value={value} onChange={(e) => onChange(e.target.value as Role)}>
    {([...(admin ? ['admin'] : []), 'editor', 'commenter', 'viewer'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
  </select>
)

export const fullTime = (at: number): string => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Copies text, also on plain http addresses where browsers offer no clipboard. */
export async function copyText(text: string, done = 'Copied'): Promise<void> {
  const byHand = () => {
    const box = Object.assign(document.createElement('textarea'), { value: text })
    box.style.cssText = 'position:fixed;opacity:0'
    // Inside the open dialog, or its focus trap would take the focus back before the copy.
    const host = document.activeElement?.closest('dialog, [data-popover]') ?? document.body
    host.append(box); box.select()
    const ok = document.execCommand('copy')
    box.remove()
    if (!ok) throw new Error('blocked')
  }
  try { if (navigator.clipboard) await navigator.clipboard.writeText(text).catch(byHand); else byHand(); toast(done, 'success') } catch { toast('Copying was blocked. Select the text and copy it yourself.', 'error') }
}

/** Reads something from the workspace and keeps it on screen while it is read again. */
export function useOnline<T>(path: string | null): { data: T | undefined; error: ApiError | undefined; reload: () => void; set: (d: T) => void } {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: ApiError }>({ path })
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!path) return
    const stop = new AbortController()
    api<T>('GET', path, undefined, { signal: stop.signal }).then((data) => setState({ path, data }), (e) => { if (!stop.signal.aborted) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: e as ApiError })) })
    return () => stop.abort()
  }, [path, turn])
  const reload = useCallback(() => setTurn((n) => n + 1), [])
  const set = useCallback((data: T) => setState({ path, data }), [path])
  const mine = state.path === path
  return { data: mine ? state.data : undefined, error: mine ? state.error : undefined, reload, set }
}

/** Runs one request at a time and says what went wrong. */
export function useAct(): [boolean, (fn: () => Promise<unknown>, done?: string) => Promise<boolean>] {
  const [busy, setBusy] = useState(false), on = useRef(true)
  useEffect(() => { on.current = true; return () => { on.current = false } }, [])
  const act = useCallback(async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    try { await fn(); if (done) toast(done, 'success'); return true } catch (e) { toast(errorMessage(e), 'error'); return false } finally { if (on.current) setBusy(false) }
  }, [])
  return [busy, act]
}

/** Cuts a picture to a small square before it is sent. */
export async function squarePicture(file: File, edge = 256): Promise<Blob> {
  const pic = await createImageBitmap(file).catch(() => { throw new Error('This file is not a picture that can be used here. Choose a PNG, JPG or WebP.') })
  const side = Math.min(pic.width, pic.height), c = document.createElement('canvas')
  c.width = c.height = edge
  c.getContext('2d')!.drawImage(pic, (pic.width - side) / 2, (pic.height - side) / 2, side, side, 0, 0, edge, edge)
  pic.close()
  return canvasToBlob(c, 'image/webp', 0.9)
}
export function PickPicture({ label, onPick, disabled }: { label: string; onPick: (b: Blob) => void; disabled?: boolean }) {
  return (
    <label className={cx('inline-flex h-8 cursor-pointer items-center rounded-lg border border-field bg-white px-3 text-[13px] font-medium hover:bg-ground focus-within:outline-2 focus-within:outline-brand', disabled && 'pointer-events-none opacity-45')}>
      {label}
      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void squarePicture(f).then(onPick, (x) => toast(errorMessage(x), 'error')) }} />
    </label>
  )
}

export const Notice = ({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'error' }) => <p role={tone === 'error' ? 'alert' : undefined} className={cx('rounded-xl p-3.5 text-[13px]', tone === 'error' ? 'bg-[#fdecef] text-danger' : 'bg-ground text-soft')}>{children}</p>
