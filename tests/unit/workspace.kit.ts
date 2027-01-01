import { mkdtempSync, rmSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { BASE, createWorkspace, isPage, type Log, type Workspace } from '../../server/workspace/app.mjs'
import { MIGRATIONS } from '../../server/workspace/db.mjs'
import { readPages, writePages } from '../../shared/pages.mjs'
import type { PageDoc } from '@/types'

/* A real workspace on a real port, and people who use it only through its front door. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Any = any
export interface Running { url: string; port: number; dir: string; work: Workspace; stop: (keep?: boolean) => Promise<void> }

export async function run(o: { env?: Record<string, string>; options?: Record<string, unknown>; dir?: string; log?: Log } = {}): Promise<Running> {
  const dir = o.dir ?? mkdtempSync(join(tmpdir(), 'canvio-test-'))
  const work = createWorkspace({ dir, env: o.env, options: o.options, log: o.log })
  const server: Server = createServer((q, s) => void (isPage(q.url) ? work.visit(q, s) : work.handle(q, s)))
  server.on('upgrade', (q, s, h) => { if (!work.upgrade(q, s, h)) s.destroy() })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}`, port, dir, work, stop: async (keep) => { work.close(); server.closeAllConnections(); await new Promise((ok) => server.close(ok)); if (!keep) rmSync(dir, { recursive: true, force: true }) } }
}

/** Takes a database back to how an older release left it: whatever the later steps added is taken away again. */
export function rewind(db: DatabaseSync, step: number): void {
  db.exec('PRAGMA foreign_keys = OFF')
  for (const sql of MIGRATIONS.slice(step).reverse()) {
    for (const [, t] of [...sql.matchAll(/CREATE TABLE (\w+)/g)].reverse()) db.exec(`DROP TABLE ${t}`)
    for (const [, t, c] of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)/g)) db.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`)
  }
  db.exec(`PRAGMA user_version = ${step}`)
}

let n = 0
export class Person {
  cookie = ''
  me: Any
  constructor(public at: Running) {}
  static async join(at: Running, name: string): Promise<Person> {
    const p = new Person(at)
    const r = await p.post('/auth/register', { name, email: `${name.toLowerCase()}${++n}@example.com`, username: `${name.toLowerCase()}${n}`, password: 'correct horse battery' })
    if (r.status !== 200) throw new Error(`register: ${JSON.stringify(r.body)}`)
    p.me = r.body.user
    return p
  }
  async ask(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: Any; headers: Headers }> {
    const raw = body instanceof Uint8Array
    const r = await fetch(`${this.at.url}${BASE}${path}`, { method, redirect: 'manual', headers: { 'x-canvio': '1', ...(this.cookie ? { cookie: this.cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) })
    for (const c of r.headers.getSetCookie()) if (c.startsWith('canvio_session=')) this.cookie = c.split(';')[0]
    const bytes = Buffer.from(await r.arrayBuffer())
    return { status: r.status, headers: r.headers, body: r.headers.get('content-type')?.includes('json') ? JSON.parse(bytes.toString()) : bytes }
  }
  get = (path: string, headers?: Record<string, string>) => this.ask('GET', path, undefined, headers)
  post = (path: string, body: unknown = {}) => this.ask('POST', path, body)
  patch = (path: string, body: unknown) => this.ask('PATCH', path, body)
  put = (path: string, body: unknown, headers?: Record<string, string>) => this.ask('PUT', path, body, headers)
  del = (path: string) => this.ask('DELETE', path)

  async project(extra: object = {}): Promise<string> {
    const id = Math.random().toString(16).slice(2).padEnd(16, '0').slice(0, 16)
    const r = await this.post('/projects', { id, title: 'Poster', kind: 'design', categoryId: 'poster', width: 800, height: 600, content: { pages: [page('page0001', [box('rect0001'), box('rect0002')])] }, ...extra })
    if (r.status !== 200) throw new Error(`project: ${JSON.stringify(r.body)}`)
    return id
  }
  async team(name = 'Studio'): Promise<string> { return (await this.post('/teams', { name })).body.id }
  async bring(teamId: string, p: Person, role: string): Promise<void> {
    const { invitation } = (await this.post(`/teams/${teamId}/invitations`, { to: p.me.username, role })).body
    const r = await p.post(`/invitations/${invitation.id}/accept`)
    if (r.status !== 200) throw new Error(`accept: ${JSON.stringify(r.body)}`)
  }
  live(projectId?: string, o: { link?: string; doc?: Y.Doc; origin?: string } = {}): Live { return new Live(this, projectId, o) }
}

export const box = (id: string, extra = {}) => ({ id, type: 'Rect', left: 0, top: 0, fill: '#f00', ...extra })
export const page = (id: string, objects: Any[] = []): PageDoc => ({ id, name: id, background: { type: 'color', color: '#ffffff' }, objects, notes: '', transition: 'none', duration: 5 })
export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
export async function until<T>(fn: () => T | Promise<T>, what: string, ms = 15_000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) { const v = await fn(); if (v) return v }
  throw new Error(`Timed out: ${what}`)
}

/** What an open tab does, without the tab. */
export class Live {
  ws: WebSocket
  doc: Y.Doc
  heard: Any[] = []
  closed: number | null = null
  synced = false
  constructor(who: Person, projectId?: string, o: { link?: string; doc?: Y.Doc; origin?: string } = {}) {
    this.doc = o.doc ?? new Y.Doc()
    const q = new URLSearchParams({ ...(projectId ? { project: projectId } : {}), ...(o.link ? { link: o.link } : {}) })
    this.ws = new WebSocket(`ws://127.0.0.1:${who.at.port}${BASE}/live?${q}`, { headers: { cookie: who.cookie, origin: o.origin ?? who.at.url } })
    this.ws.on('message', (d: Buffer, binary: boolean) => {
      if (!binary) { const m = JSON.parse(d.toString()); this.heard.push(m); if (m.type === 'synced') this.synced = true; return }
      if (d[0] === 1) Y.applyUpdate(this.doc, d.subarray(1), 'server')
      else { this.raw(0, Y.encodeStateVector(this.doc)); this.raw(1, Y.encodeStateAsUpdate(this.doc, d.subarray(1))) }
    })
    this.ws.on('close', (code) => { this.closed = code })
    this.ws.on('error', () => { this.closed ??= -1 })
    this.doc.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'server' && this.ws.readyState === 1) this.raw(1, u) })
  }
  raw(kind: number, data: Uint8Array) { this.ws.send(Buffer.concat([Buffer.from([kind]), data])) }
  say(m: object) { this.ws.send(JSON.stringify(m)) }
  ready = () => until(() => this.synced, 'sync')
  hears = (type: string, test: (m: Any) => boolean = () => true) => until(() => this.heard.find((m) => m.type === type && test(m)), `message ${type}`)
  pages = () => readPages(this.doc)
  edit(fn: (p: PageDoc[]) => PageDoc[]) { const was = this.pages(); writePages(this.doc, was, fn(was), 'local') }
  move(id: string, patch: object) { this.edit((l) => l.map((p) => ({ ...p, objects: p.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }))) }
  object = (id: string): Any => this.pages().flatMap((p) => p.objects).find((o) => o.id === id)
  leave() { this.ws.close() }
}
