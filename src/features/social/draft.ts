import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlatformId, Repeat, TargetOptions } from '../../../shared/social.mjs'
import { ApiError, api } from '@/services/workspace/api'
import { local } from '@/services/storage'
import { toast } from '@/stores/ui'
import { errorMessage } from '@/utils'
import { browserZone, usePostActions, useSocialNews } from './store'
import type { DesignRef, FullPost, MediaItem } from './types'

/* A post while someone works on it. Changes are saved by themselves; what could not be sent is kept in this browser. */

export interface TargetDraft { accountId: string; platform: PlatformId; format: string; text: string | null; options: TargetOptions }
export interface Draft {
  title: string; text: string; link: string; media: MediaItem[]; labels: string[]; category: string; campaignId: string | null; design: DesignRef | null
  assigneeId: string | null; reviewers: string[]; targets: TargetDraft[]; publishAt: number | null; zone: string; repeat: Repeat | null
}
export type SaveStatus = 'new' | 'saved' | 'dirty' | 'saving' | 'offline' | 'error' | 'conflict'

export const emptyDraft = (zone = browserZone()): Draft => ({ title: '', text: '', link: '', media: [], labels: [], category: '', campaignId: null, design: null, assigneeId: null, reviewers: [], targets: [], publishAt: null, zone, repeat: null })
export const draftOf = (p: FullPost): Draft => ({
  title: p.title, text: p.text, link: p.link, media: p.media, labels: p.labels, category: p.category, campaignId: p.campaignId, design: p.design, assigneeId: p.assignee?.id ?? null, reviewers: p.reviewers,
  targets: p.targets.filter((t) => t.accountId).map((t) => ({ accountId: t.accountId!, platform: t.platform, format: t.format, text: t.text, options: t.options })), publishAt: p.publishAt, zone: p.zone, repeat: p.repeat,
})

/** The parts of a draft as the server takes them. */
const parts = (d: Draft): Record<string, unknown> => ({ ...d, link: d.link.trim(), media: d.media.map((m) => ({ id: m.id })), targets: d.targets.map(({ accountId, format, text, options }) => ({ accountId, format, text, options })) })
/** What differs between two states of a post, and so has to be sent. */
export function changes(from: Draft, to: Draft): Record<string, unknown> {
  const a = parts(from), b = parts(to)
  return Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k])))
}
/** Once a post is out only its place in the workspace can change. While it is planned, its time changes with "Move". */
const allowed = (status: string | undefined, key: string) => (status === 'published' || status === 'publishing' ? ['campaignId', 'labels', 'category'].includes(key) : status === 'scheduled' ? !['publishAt', 'repeat', 'zone'].includes(key) : true)
/** A half-typed link is not an error yet, but it cannot be stored either. */
const halfLink = (v: unknown) => { const s = String(v ?? '').trim(); if (!s) return false; try { return !/^https?:$/.test(new URL(s).protocol) } catch { return true } }

interface Kept { id: string; draft: Draft; rev: number }
const keyOf = (id: string, teamId: string | null) => `social-draft:${id === 'new' ? `new:${teamId ?? 'me'}` : id}`

export function useDraft(id: string, teamId: string | null, start: () => Partial<Draft>, onMade: (id: string) => void) {
  const [post, setPost] = useState<FullPost | null>(null), [draft, setDraft] = useState<Draft>(), [status, setStatus] = useState<SaveStatus>('new'), [error, setError] = useState<ApiError>()
  const actions = usePostActions()
  // Read by the save that is running, which outlives a render.
  const now = useRef<{ post: FullPost | null; draft: Draft; saved: Draft; busy: Promise<boolean> | null; made: (id: string) => void; gone: boolean; conflict: boolean }>({ post: null, draft: emptyDraft(), saved: emptyDraft(), busy: null, made: onMade, gone: false, conflict: false })
  useEffect(() => { now.current.made = onMade })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const adopt = useCallback((p: FullPost, keep = false) => {
    const n = now.current, server = draftOf(p)
    n.post = p; setPost(p)
    if (keep) return
    n.saved = server; n.draft = server; n.conflict = false
    setDraft(server); setStatus('saved')
  }, [])

  const pending = useCallback(() => { const n = now.current, c = changes(n.saved, n.draft); for (const k of Object.keys(c)) if (!allowed(n.post?.status, k) || (k === 'link' && halfLink(c[k]))) delete c[k]; return c }, [])
  const stash = useCallback(async () => { const n = now.current; await local.put('settings', { id: keyOf(n.post?.id ?? 'new', teamId), draft: n.draft, rev: n.post?.rev ?? 0 } satisfies Kept).catch(() => undefined) }, [teamId])
  const unstash = useCallback(async (made?: string) => { await local.remove('settings', keyOf(made ? 'new' : now.current.post?.id ?? 'new', teamId)).catch(() => undefined) }, [teamId])

  const save = useCallback(async (force = false): Promise<boolean> => {
    const n = now.current
    clearTimeout(timer.current)
    // Saves go one after the other, each with everything that changed until then.
    while (n.busy) await n.busy
    if (n.conflict && !force) return false
    const body = pending()
    if (!Object.keys(body).length) { setStatus(n.post ? 'saved' : 'new'); return true }
    const sent = n.draft, before = n.saved
    setStatus('saving')
    const run = (async () => {
      try {
        const fresh = n.post ? await actions.change(n.post.id, { ...body, ...(force ? {} : { rev: n.post.rev }) }) : await actions.create({ zone: sent.zone, ...body })
        const isNew = !n.post
        n.post = fresh; setPost(fresh)
        n.conflict = false
        n.saved = { ...before, ...Object.fromEntries(Object.keys(body).map((k) => [k, sent[k as keyof Draft]])) } as Draft
        if (fresh.message) toast(fresh.message)
        await unstash(isNew ? fresh.id : undefined)
        if (isNew) n.made(fresh.id)
        setStatus(Object.keys(pending()).length ? 'dirty' : 'saved')
        setError(undefined)
        return true
      } catch (e) {
        const x = e as ApiError
        await stash()
        setError(x)
        if (x.code === 'changed') { n.conflict = true; setStatus('conflict'); void api<FullPost>('GET', `/social/posts/${n.post!.id}`).then((p) => adopt(p, true), () => undefined) }
        else if (x.offline || x.status >= 500) { setStatus('offline'); timer.current = setTimeout(() => void save(), 6000) }
        else setStatus('error')
        return false
      }
    })()
    n.busy = run
    const ok = await run
    n.busy = null
    if (ok && Object.keys(pending()).length && !n.gone) timer.current = setTimeout(() => void save(), 900)
    return ok
  }, [actions, adopt, pending, stash, unstash])

  /* Opening */
  const opened = useRef<string | null>(null), startWith = useRef(start)
  useEffect(() => {
    // The address changes once a new post has been stored. That is still the same post.
    if (opened.current === id || now.current.post?.id === id) return
    opened.current = id
    let live = true
    void (async () => {
      const kept = await local.get<Kept>('settings', keyOf(id, teamId)).catch(() => undefined)
      if (id === 'new') {
        const given = startWith.current(), fresh = { ...emptyDraft(), ...given }
        now.current.saved = emptyDraft(fresh.zone)
        now.current.draft = kept && !Object.keys(given).some((k) => !['zone', 'publishAt', 'targets'].includes(k)) ? { ...kept.draft, ...(given.publishAt ? { publishAt: given.publishAt } : {}) } : fresh
        if (!live) return
        setDraft(now.current.draft)
        if (kept && now.current.draft !== fresh) { toast('This is the post you had not finished saving'); setStatus('dirty'); timer.current = setTimeout(() => void save(), 1200) }
        return
      }
      try {
        const p = await api<FullPost>('GET', `/social/posts/${id}`)
        if (!live) return
        adopt(p)
        if (kept && kept.rev === p.rev && Object.keys(changes(now.current.saved, kept.draft)).some((k) => allowed(p.status, k))) { now.current.draft = kept.draft; setDraft(kept.draft); setStatus('dirty'); timer.current = setTimeout(() => void save(), 300); toast('Changes that had not been saved are back') }
      } catch (e) { if (live) setError(e as ApiError) }
    })()
    return () => { live = false; if (opened.current === id && !now.current.post) opened.current = null }
  }, [id, teamId, adopt, save])

  const change = useCallback((patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => {
    const n = now.current, next = { ...n.draft, ...(typeof patch === 'function' ? patch(n.draft) : patch) }
    n.draft = next
    setDraft(next)
    if (!Object.keys(pending()).length) return
    if (n.conflict) return
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(), 900)
  }, [pending, save])

  const refresh = useCallback(async () => {
    const n = now.current
    if (!n.post || n.busy) return
    try { const p = await api<FullPost>('GET', `/social/posts/${n.post.id}`), dirty = Object.keys(pending()).length > 0; if (dirty && p.rev !== n.post.rev) { n.conflict = true; setStatus('conflict') } adopt(p, dirty) } catch (e) { if ((e as ApiError).status === 404) setError(e as ApiError) }
  }, [adopt, pending])
  useSocialNews(teamId, (postId) => { if (!postId || postId === now.current.post?.id) void refresh() })

  /* Leaving */
  useEffect(() => {
    const n = now.current
    n.gone = false
    const hide = () => { if (Object.keys(pending()).length) { void stash(); void save() } }
    const warn = (e: BeforeUnloadEvent) => { if (Object.keys(pending()).length) { hide(); e.preventDefault() } }
    addEventListener('pagehide', hide); addEventListener('beforeunload', warn)
    return () => { removeEventListener('pagehide', hide); removeEventListener('beforeunload', warn); clearTimeout(timer.current); n.gone = true; if (Object.keys(pending()).length) { n.made = () => undefined; void stash(); void save() } }
  }, [pending, save, stash])

  /** Takes the state of the server, or keeps what is on screen and stores it over the other change. */
  const settle = useCallback(async (mine: boolean) => {
    const p = now.current.post
    if (!p) return
    if (!mine) { await unstash(); adopt(p); return }
    now.current.saved = draftOf(p)
    setStatus('dirty')
    await save(true)
  }, [adopt, save, unstash])

  /** Stores everything first, then asks the server for a step such as planning or sending. */
  const run = useCallback(async (fn: (p: FullPost) => Promise<FullPost>): Promise<FullPost | null> => {
    try {
      if (!(await save()) || !now.current.post) { toast('Save the post first. Something in it was not accepted.', 'error'); return null }
      const p = await fn(now.current.post)
      adopt(p)
      return p
    } catch (e) { toast(errorMessage(e), 'error'); void refresh(); return null }
  }, [adopt, refresh, save])

  const forget = useCallback(async () => { clearTimeout(timer.current); now.current.saved = now.current.draft; await unstash() }, [unstash])
  return useMemo(() => ({ post, draft, status, error, change, save, settle, run, forget }), [post, draft, status, error, change, save, settle, run, forget])
}
