import { afterEach, beforeEach } from 'vitest'
import { KEYS, platforms, type Platforms } from '../platforms.mjs'
import { Person, run, until, type Any, type Running } from './workspace.kit'

/* The whole way of a post, from the browser's requests to a platform and back. The platforms are stand-ins. */

export const FAST = { socialPace: 0.001 }
export let at: Running, out: Platforms, ann: Person
export const env = (extra = {}) => ({ ...KEYS, CANVIO_SOCIAL_TEST_HOST: out.url, CANVIO_META_WEBHOOK_TOKEN: 'verify-me-0123456789', ...extra })
export async function restart(o: { env?: Record<string, string>; dir?: string; options?: Record<string, unknown>; fresh?: boolean } = {}): Promise<void> {
  at = await run({ env: o.env ?? env(), options: o.options ?? FAST, dir: o.dir })
  if (o.fresh) ann = await Person.join(at, 'Ann'); else ann.at = at
}
export function setUp(): void {
  beforeEach(async () => { out = await platforms(); await restart({ fresh: true }) })
  afterEach(async () => { await at.stop(); await out.stop() })
}

/** Walks through the login as a browser would: to the platform, "Allow", and back. */
export async function login(p: Person, platform: string, team?: string, allow = true): Promise<URLSearchParams> {
  const { body } = await p.post(`/social/connect/${platform}`, { team })
  const page = await (await fetch(body.url.replace(/^https:\//, out.url))).text(), link = new RegExp(`id="${allow ? 'allow' : 'deny'}" href="([^"]+)"`).exec(page)![1]
  const r = await fetch(link.replace('https://canvio.example', p.at.url), { redirect: 'manual', headers: { cookie: p.cookie } })
  return new URL(r.headers.get('location')!, 'http://x').searchParams
}
export async function connect(p: Person, platform: string, team?: string): Promise<Any[]> {
  const q = await login(p, platform, team)
  if (q.get('problem')) throw new Error(q.get('problem')!)
  if (q.get('choose')) { const l = (await p.get(`/social/choices/${q.get('choose')}`)).body.accounts; await p.post(`/social/choices/${q.get('choose')}`, { accounts: l.filter((a: Any) => !a.blocked).map((a: Any) => `${a.platform}:${a.remoteId}`) }) }
  return (await p.get(`/social${team ? `?team=${team}` : ''}`)).body.accounts
}
let files = 0
export const jpg = (n = 2000) => { const b = Buffer.alloc(n, ++files); b.set([0xff, 0xd8, 0xff, 0xe0]); return new Uint8Array(b) }, mp4 = (n = 9000) => { const b = Buffer.alloc(n, ++files); b.write('ftypisom', 4); return new Uint8Array(b) }
export async function add(p: Person, bytes: Uint8Array, info: object, q = ''): Promise<Any> {
  const id = Math.random().toString(16).slice(2, 14).padEnd(12, '0'), r = await p.put(`/social/media/${id}${q}`, bytes, { 'content-type': 'application/octet-stream', 'x-asset': encodeURIComponent(JSON.stringify({ name: 'File', ...info })) })
  if (r.status !== 200) throw new Error(JSON.stringify(r.body))
  return r.body
}
export const pic = (p: Person, q = '') => add(p, jpg(), { mime: 'image/jpeg', width: 1080, height: 1080 }, q), film = (p: Person, n?: number, q = '') => add(p, mp4(n), { mime: 'video/mp4', width: 1080, height: 1920, duration: 12 }, q)
export const make = async (p: Person, b: Any) => { const r = await p.post('/social/posts', b); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return r.body }
export const settled = (p: Person, id: string) => until(async () => { const { body } = await p.get(`/social/posts/${id}`); return ['published', 'failed'].includes(body.status) && body }, 'the post to be settled', 20_000) as Promise<Any>
export const find = (l: Any[], platform: string) => l.find((a) => a.platform === platform)
