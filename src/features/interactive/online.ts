import { editor } from '@/editor/canvas/EditorController'
import { api } from '@/services/workspace/api'
import { sendBytes, sha256 } from '@/services/workspace/send'
import { useEditor } from '@/stores/editor'
import type { PageDoc, PlaySpec, PublicUser, QuestionBlock } from '@/types'
import type { Answer } from '@shared/player.mjs'
import { compile } from './compile'

/* Interactive projects on a page of their own: what the server knows about it, and sending a new version. */

export type Mode = 'link' | 'public' | 'password' | 'people'
export interface PlayCard {
  slug: string; mode: Mode; hasPassword: boolean; live: boolean; collect: boolean; embed: boolean; counts: boolean; agree: boolean; notice: string; keepDays: number; closesAt: number | null
  version: number; publishedAt: number; by: PublicUser | null; size: number; answers: number; stamp: string | null
}
export type Wishes = Pick<PlayCard, 'mode' | 'collect' | 'embed' | 'counts' | 'agree' | 'notice' | 'keepDays' | 'closesAt'> & { password?: string }
export interface Listed { projectId: string; live: boolean; answers: number }
export interface Asked { id: string; gone: boolean; b: QuestionBlock }
export interface AnswerRow { id: string; code: string; at: number; points: number | null; of: number | null; passed: boolean | null; timed: boolean; seconds: number | null; answers: Record<string, Answer> | null }
export interface AnswerPage { play: PlayCard; questions: Asked[]; all: number; rows: AnswerRow[] }
export interface Numbers {
  play: PlayCard; from: number; pass: number; visits: number; visitors: number; unknown: number; ended: number; answered: number; views: number; seconds: number | null; answers: number; score: number | null; passed: number; graded: number; timed: number
  days: { at: number; visits: number; answered: number }[]; screens: { screen: string; n: number }[]; pages: { id: string; name: string; popup: boolean; n: number }[]; clicks: { id: string; name: string; page: string; n: number }[]; scores: { part: number; n: number }[]
}
export interface QuestionSum { id: string; gone: boolean; title: string; type: string; n: number; right: number | null; share: number | null; options?: { id: string; text: string; right: boolean; n: number }[]; low?: number; high?: number; middle?: number; mean?: number }
export interface Summary { play: PlayCard; read: number; all: number; questions: QuestionSum[] }

export const DEFAULTS: Wishes = { mode: 'link', collect: true, embed: false, counts: true, agree: false, notice: '', keepDays: 180, closesAt: null }
export const wishesOf = (p: PlayCard): Wishes => ({ mode: p.mode, collect: p.collect, embed: p.embed, counts: p.counts, agree: p.agree, notice: p.notice, keepDays: p.keepDays, closesAt: p.closesAt })
export const addressOf = (slug: string): string => `${location.origin}/p/${slug}`
/** Only this computer can open such an address. */
export const onlyHere = (): boolean => /^(localhost|127\.|\[::1\])/.test(location.hostname)

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v)
/** A short mark of what a project looks like now, to see later whether it was changed. */
export function stampOf(p: { title: string; width: number; height: number; play?: PlaySpec; pages: PageDoc[] }): string {
  const s = JSON.stringify(sorted([p.title, p.width, p.height, p.play, p.pages]))
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')
}
export const stampNow = (): string => { const { title, base, pages } = useEditor.getState(); return stampOf({ title, width: base.width, height: base.height, play: base.play, pages }) }

/** Sends the project as it is in the editor. Only pictures and sounds that are new are sent again. */
export async function publish(id: string, settings: Wishes, say: (text: string) => void, signal: AbortSignal): Promise<{ play: PlayCard; missing: string[] }> {
  editor().flush()
  const { pages, title, base } = useEditor.getState(), stamp = stampNow(), path = `/projects/${id}/play`
  say('Preparing the pages')
  const c = await compile(pages, { title, width: base.width, height: base.height, play: base.play, signal, onProgress: (f) => say(`Preparing the pages, ${Math.round(f * 100)}%`) })
  signal.throwIfAborted()
  const files: Record<string, string> = {}, sums = new Map<string, string | undefined>()
  for (const [key, blob] of c.files) sums.set(key, await sha256(blob))
  const known = [...new Set([...sums.values()].filter((h) => h !== undefined))], need = new Set(known.length ? (await api<{ need: string[] }>('POST', `${path}/files`, { hashes: known }, { signal })).need : [])
  const send = [...c.files].filter(([key]) => { const h = sums.get(key); if (h && !need.has(h)) { files[key] = h; return false } return true })
  let n = 0
  for (const [key, blob] of send) {
    signal.throwIfAborted()
    say(`Sending file ${++n} of ${send.length}`)
    const h = sums.get(key)
    // The same picture may be there twice under two names.
    if (h && !need.has(h)) { files[key] = h; continue }
    files[key] = (await sendBytes<{ hash: string }>(`${path}/files/${encodeURIComponent(key)}`, blob, { 'x-type': blob.type })).hash
    if (h) need.delete(h)
  }
  signal.throwIfAborted()
  say('Opening the page')
  return { play: (await api<{ play: PlayCard }>('PUT', path, { show: c.show, files, settings, stamp })).play, missing: c.missing }
}
