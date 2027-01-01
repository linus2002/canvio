import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { brotliDecompressSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer as createVite } from 'vite'
import { readConfig } from '../../server/config.mjs'
import { backup, checkData, restore } from '../../server/data.mjs'
import { clean, logger } from '../../server/log.mjs'
import { policy, site } from '../../server/site.mjs'
import { workspacePlugin } from '../../server/workspace/plugin.mjs'
import { Person, run, sleep, until, type Any, type Running } from './workspace.kit'

/* What keeps a server on the internet standing: bad input, large files, a failing AI service, and lost disks. */

const PNG = [0x89, 0x50, 0x4e, 0x47]
const info = (extra = {}) => encodeURIComponent(JSON.stringify({ name: 'Photo.png', mime: 'image/png', type: 'image', width: 2, height: 2, ...extra }))
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const picture = (size: number, seed = 1) => { const b = new Uint8Array(size); for (let i = 0; i < size; i++) b[i] = (i * 31 + seed) & 255; b.set(PNG); return b }
const listen = async (fn: (q: IncomingMessage, s: ServerResponse) => void): Promise<{ server: Server; url: string }> => { const server = createServer(fn); await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } }

let at: Running
beforeAll(async () => { at = await run({ options: { signUpsPerHour: 1000, quota: 20 * 1024 * 1024, largestFile: 30 * 1024 * 1024 } }) })
afterAll(() => at.stop())

describe('bad input', () => {
  const raw = (text: string) => new Promise<string>((ok) => { const s = connect(at.port, '127.0.0.1', () => s.write(text)); let got = ''; s.on('data', (d) => (got += d)); s.on('close', () => ok(got)); s.on('error', () => ok(got)); setTimeout(() => s.destroy(), 400) })
  it('survives addresses that cannot be read', async () => {
    const ws = 'Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n'
    for (const p of ['//', '//[', '/api/workspace/live?project=%', '/api/workspace/%E0%A4%A']) { await raw(`GET ${p} HTTP/1.1\r\nHost: x\r\n${ws}\r\n`); await raw(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`) }
    expect((await new Person(at).get('/health')).body.ok).toBe(true)
  })
  it('looks at what a file is, not at what it says it is', async () => {
    const a = await Person.join(at, 'Ann'), id = await a.project()
    const send = (bytes: number[] | string, mime: string, n: number) => a.put(`/projects/${id}/assets/kindfile0000000${n}`, typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes), { 'x-asset': info({ mime }) })
    expect((await send('<html><script>1</script>', 'image/png', 1)).status).toBe(415)
    expect((await send('MZ program', 'application/pdf', 2)).status).toBe(415)
    expect((await send('<html>', 'text/html', 3)).status).toBe(415)
    expect((await send(PNG, 'image/png', 4)).status).toBe(200)
    expect((await a.get('/assets/kindfile00000001')).status).toBe(404)
  })
  it('refuses a file that was damaged on the way', async () => {
    const a = await Person.join(at, 'Abe'), id = await a.project(), b = picture(2000)
    expect((await a.put(`/projects/${id}/assets/damaged000000001`, b, { 'x-asset': info(), 'x-sha256': sha(picture(2000, 2)) })).status).toBe(422)
    expect((await a.put(`/projects/${id}/assets/damaged000000001`, b, { 'x-asset': info(), 'x-sha256': sha(b) })).status).toBe(200)
  })
  it('keeps notes about errors in the browser, without anything private', async () => {
    const lines: string[] = [], w = await run({ log: logger({ json: true, write: (l) => lines.push(l) }) })
    await new Person(w).post('/problems', { kind: 'error', message: 'Broke at https://x.example/invite/abc?token=verysecret', stack: 'at f', place: '/shared/AbCdSecretLink' })
    const all = lines.join('\n')
    expect(all).toContain('Broke at'); expect(all).not.toContain('verysecret'); expect(all).not.toContain('AbCdSecretLink')
    await w.stop()
  })
})

describe('large files', () => {
  it('continue where they stopped, and arrive whole', async () => {
    const a = await Person.join(at, 'Bea'), id = await a.project(), b = picture(9 * 1024 * 1024)
    const u = (await a.post('/uploads', { size: b.length })).body, part = u.part as number
    // The connection breaks halfway through the first part.
    await new Promise<void>((ok) => { const s = connect(at.port, '127.0.0.1', () => { s.write(`PUT /api/workspace/uploads/${u.id}?at=0 HTTP/1.1\r\nHost: 127.0.0.1:${at.port}\r\nCookie: ${a.cookie}\r\nx-canvio: 1\r\nContent-Length: ${part}\r\n\r\n`); s.write(b.subarray(0, 100_000)); setTimeout(() => { s.destroy(); ok() }, 100) }) })
    await until(async () => (await a.put(`/uploads/${u.id}?at=77`, new Uint8Array(1))).status === 200, 'upload free again')
    expect((await a.get(`/uploads/${u.id}`)).body.received).toBe(0)
    expect((await a.put(`/uploads/${u.id}?at=0`, b.subarray(0, part))).body.received).toBe(part)
    // The same part again, because its answer got lost.
    expect((await a.put(`/uploads/${u.id}?at=0`, b.subarray(0, part))).body.received).toBe(part)
    const give = () => a.put(`/projects/${id}/assets/bigfile000000001`, undefined, { 'x-asset': info(), 'x-upload': u.id, 'x-sha256': sha(b) })
    expect((await give()).status).toBe(409)
    expect((await a.put(`/uploads/${u.id}?at=${part}`, b.subarray(part))).body.received).toBe(b.length)
    const other = await Person.join(at, 'Bob')
    expect((await other.get(`/uploads/${u.id}`)).status).toBe(404)
    expect((await give()).status).toBe(200)
    expect(sha((await a.get('/assets/bigfile000000001')).body)).toBe(sha(b))
  })
  it('stop at the limit of the storage that is left', async () => {
    const a = await Person.join(at, 'Cat'), id = await a.project()
    expect((await a.put(`/projects/${id}/assets/quota00000000001`, picture(15 * 1024 * 1024), { 'x-asset': info() })).status).toBe(200)
    expect((await a.put(`/projects/${id}/assets/quota00000000002`, picture(6 * 1024 * 1024, 3), { 'x-asset': info() })).status).toBe(413)
    expect((await a.post('/uploads', { size: 6 * 1024 * 1024 })).status).toBe(413)
    expect((await a.post('/uploads', { size: 31 * 1024 * 1024 })).status).toBe(413)
  })
})

describe('the AI service', () => {
  it('is reached by the server only, and its failures stay small', async () => {
    let mode = 'ok', calls = 0, auth = '', ended = false
    const service = await listen((q, s) => {
      calls++; auth = String(q.headers.authorization); q.resume(); s.on('close', () => { ended = !s.writableFinished })
      if (mode === 'hang') return
      if (mode === 'busy' && calls < 3) { s.statusCode = 503; return void s.end() }
      if (mode === 'denied') { s.statusCode = 401; return void s.end('key sk-verysecretkey123 is wrong') }
      s.end(mode === 'odd' ? '{"text":5}' : q.url === '/text' ? '{"text":"Hello"}' : '{"image":"javascript:alert(1)"}')
    })
    const w = await run({ env: { CANVIO_AI_URL: service.url, CANVIO_AI_KEY: 'sk-verysecretkey123', CANVIO_AI_DAILY: '3' }, options: { aiTimeout: 400, aiPause: 10 } })
    const a = await Person.join(w, 'Dot'), ask = (b: Any = { task: 'write', prompt: 'Hi' }) => a.post('/ai/text', b)
    expect((await new Person(w).post('/ai/text', { task: 'write', prompt: 'Hi' })).status).toBe(401)
    expect(calls).toBe(0)
    expect((await ask()).body).toEqual({ text: 'Hello' }); expect(auth).toBe('Bearer sk-verysecretkey123')
    expect((await ask({ task: 'steal', prompt: 'x' })).status).toBe(400); expect((await ask({ task: 'write', prompt: '' })).status).toBe(400)
    calls = 0; mode = 'busy'; expect((await ask()).status).toBe(200); expect(calls).toBe(3)
    mode = 'denied'; const no = await ask(); expect(no.status).toBe(502); expect(JSON.stringify(no.body)).not.toContain('sk-')
    mode = 'odd'; expect((await ask()).status).toBe(502)
    mode = 'ok'; expect((await a.post('/ai/image', { prompt: 'x', width: 10, height: 10 })).status).toBe(502)
    calls = 0; mode = 'hang'; expect((await ask()).body.error).toContain('too long'); expect(calls).toBe(1)
    // Leaving ends the request at the service too.
    ended = false
    const stop = new AbortController()
    const gone = fetch(`${w.url}/api/workspace/ai/text`, { method: 'POST', signal: stop.signal, headers: { 'x-canvio': '1', cookie: a.cookie, 'content-type': 'application/json' }, body: '{"task":"write","prompt":"x"}' }).catch(() => 'left')
    await sleep(80); stop.abort(); expect(await gone).toBe('left')
    await until(() => ended, 'request to the service ends')
    await until(() => w.work.db.get("SELECT 1 FROM ai_usage WHERE status = 'cancelled'"), 'cancelled request is noted')
    mode = 'ok'; expect((await ask()).status).toBe(200); expect((await ask()).status).toBe(429)
    expect((await a.get('/ai')).body).toEqual({ on: true, used: 3, daily: 3 })
    expect(JSON.stringify(w.work.db.all('SELECT * FROM ai_usage'))).not.toContain('Hello')
    await w.stop(); service.server.closeAllConnections(); service.server.close()
  })
  it('turns speech into captions, and only accepts sound and usable lines', async () => {
    let answer: Any = { cues: [{ start: 0.5, end: 2, text: 'Hello there' }, { start: 2, end: 3, text: '   ' }] }, got = ''
    const service = await listen((q, s) => { got = ''; q.on('data', (d) => { got += d }); q.on('end', () => s.end(q.url === '/captions' ? JSON.stringify(answer) : '{}')) })
    const w = await run({ env: { CANVIO_AI_URL: service.url }, options: { aiPause: 10 } }), a = await Person.join(w, 'Fay')
    const audio = `data:audio/wav;base64,${Buffer.from('RIFF0000WAVEfmt ').toString('base64')}`
    expect((await a.post('/ai/captions', { audio })).body).toEqual({ cues: [{ start: 0.5, end: 2, text: 'Hello there' }] })
    expect(JSON.parse(got)).toEqual({ audio })
    for (const bad of [undefined, 'hello', 'data:text/html;base64,UklGRg==', 'https://example.com/a.wav', 'data:audio/wav;base64,AAAA']) expect((await a.post('/ai/captions', { audio: bad })).status).toBe(400)
    for (const odd of [{ cues: 'no' }, { cues: [{ start: 'a', end: 1, text: 'x' }] }, { cues: [{ start: -1, end: 1, text: 'x' }] }, {}]) { answer = odd; expect((await a.post('/ai/captions', { audio })).status).toBe(502) }
    expect((await new Person(w).post('/ai/captions', { audio })).status).toBe(401)
    await w.stop(); service.server.closeAllConnections(); service.server.close()
  })
  it('is simply off when there is none', async () => {
    const a = await Person.join(at, 'Eli')
    expect((await a.get('/ai')).body.on).toBe(false); expect((await a.post('/ai/text', { task: 'write', prompt: 'x' })).status).toBe(409)
  })
})

describe('settings and logs', () => {
  it('must be complete before the server goes online', () => {
    expect(readConfig({}).errors).toEqual([])
    expect(readConfig({ CANVIO_ENV: 'production' }).errors).toHaveLength(2)
    expect(readConfig({ CANVIO_ENV: 'production', CANVIO_PUBLIC_URL: 'http://x.example', CANVIO_DATA_DIR: '/data' }).errors.join()).toContain('https://')
    expect(readConfig({ CANVIO_ENV: 'staging', CANVIO_PUBLIC_URL: 'https://x.example', CANVIO_DATA_DIR: '/data' }).errors).toEqual([])
    expect(readConfig({ VITE_AI_KEY: 'x' }).errors.join()).toContain('VITE_AI_KEY'); expect(readConfig({ PORT: 'abc' }).errors).toHaveLength(1); expect(readConfig({ CANVIO_GOOGLE_CLIENT_ID: 'x' }).errors.join()).toContain('CANVIO_GOOGLE_CLIENT_SECRET')
  })
  it('never write secrets down', () => {
    const out = JSON.stringify(clean({ password: 'hunter2', deep: { apiKey: 'abc', note: 'Bearer abc.def and sk-1234567890' }, url: '/reset?token=abcdef', error: new Error('failed for sk-1234567890') }))
    for (const s of ['hunter2', 'abc', 'sk-1234567890', 'abcdef']) expect(out).not.toContain(s)
    expect(out).toContain('failed for')
  })
})

describe('the pages', () => {
  it('come compressed, with rules for the browser, and only from their own folder', async () => {
    const root = mkdtempSync(join(tmpdir(), 'canvio-site-')), dist = join(root, 'dist'), js = 'console.log(1);'.repeat(500)
    mkdirSync(join(dist, 'assets'), { recursive: true }); writeFileSync(join(dist, 'index.html'), '<script>splash()</script><script type="module" src="/assets/a.js"></script>'); writeFileSync(join(dist, 'assets', 'a.js'), js); writeFileSync(join(root, 'secret.txt'), 'secret')
    const serve = site(dist, { publicUrl: 'https://x.example', secure: true }), s = await listen((q, r) => void serve(q, r))
    const home = await fetch(`${s.url}/projects/abc`), rules = home.headers.get('content-security-policy')!
    expect(rules).toContain(`'sha256-${createHash('sha256').update('splash()').digest('base64')}'`); expect(policy('<script>a()\r\nb()</script>')).toContain(createHash('sha256').update('a()\nb()').digest('base64')); expect(rules.match(/script-src[^;]*/)![0]).not.toContain('unsafe-inline'); expect(rules).toContain('wss://x.example')
    expect(home.headers.get('strict-transport-security')).toBeTruthy(); expect(home.headers.get('x-content-type-options')).toBe('nosniff')
    const packed = await new Promise<{ how?: string; body: Buffer }>((ok) => { const c = connect(Number(new URL(s.url).port), '127.0.0.1', () => c.write('GET /assets/a.js HTTP/1.1\r\nHost: x\r\nAccept-Encoding: gzip, br\r\nConnection: close\r\n\r\n')); const l: Buffer[] = []; c.on('data', (d) => l.push(d as Buffer)); c.on('close', () => { const b = Buffer.concat(l), cut = b.indexOf('\r\n\r\n'); ok({ how: /content-encoding: (\w+)/i.exec(b.subarray(0, cut).toString())?.[1], body: b.subarray(cut + 4) }) }) })
    expect(packed.how).toBe('br'); expect(packed.body.length).toBeLessThan(js.length / 10); expect(brotliDecompressSync(packed.body).toString()).toBe(js)
    for (const p of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets/..%2f..%2fsecret.txt']) expect(await (await fetch(s.url + p)).text()).not.toBe('secret')
    expect((await fetch(`${s.url}/assets/missing.js`)).status).toBe(404); expect((await fetch(s.url, { method: 'POST' })).status).toBe(405)
    s.server.closeAllConnections(); s.server.close(); rmSync(root, { recursive: true, force: true })
  })
})

describe('what the server keeps', () => {
  it('clears away what has run out and nothing else', async () => {
    const w = await run({}), a = await Person.join(w, 'Fin'), id = await a.project(), gone = await a.project()
    await a.put(`/projects/${id}/assets/keepfile00000001`, picture(500), { 'x-asset': info() }); await a.put(`/projects/${gone}/assets/lostfile00000001`, picture(500, 4), { 'x-asset': info() })
    const u = (await a.post('/uploads', { size: 100 })).body; await a.put(`/uploads/${u.id}?at=0`, new Uint8Array(10))
    w.work.db.run('DELETE FROM projects WHERE id = ?', gone)
    expect(await w.work.tidy()).toEqual({})
    const later = await w.work.tidy(Date.now() + 2 * 86_400_000)
    expect(later).toMatchObject({ files: 1, uploads: 1 })
    expect((await a.get('/assets/keepfile00000001')).status).toBe(200); expect((await a.get(`/projects/${id}`)).status).toBe(200)
    expect(readdirSync(join(w.dir, 'files', 'incoming'))).toEqual([])
    await w.stop()
  })
  it('can be backed up while in use, checked, and restored', async () => {
    const root = mkdtempSync(join(tmpdir(), 'canvio-backup-')), w = await run({}), a = await Person.join(w, 'Gia'), id = await a.project()
    await a.put(`/projects/${id}/assets/savefile00000001`, picture(900), { 'x-asset': info() })
    const b = await backup(w.dir, root)
    expect(b).toMatchObject({ ok: true, accounts: 1, projects: 1, files: 1 })
    const copy = new DatabaseSync(join(b.folder, 'canvio.db'), { readOnly: true }); expect(copy.prepare('SELECT COUNT(*) AS n FROM sessions').get()!.n).toBe(0); copy.close()
    expect((await a.get('/teams')).status).toBe(200)
    await expect(restore(b.folder, w.dir)).rejects.toThrow('not empty')
    const dir = join(root, 'new'); await restore(b.folder, dir)
    const n = await run({ dir }), again = new Person(n)
    expect((await again.post('/auth/login', { email: a.me.email, password: 'correct horse battery' })).status).toBe(200)
    expect((await again.get(`/projects/${id}/content`)).status).toBe(200); expect(sha((await again.get('/assets/savefile00000001')).body)).toBe(sha(picture(900)))
    await n.stop(true)
    const h = sha(picture(900)); writeFileSync(join(b.folder, 'files', h.slice(0, 2), h), 'broken')
    expect((await checkData(b.folder, { deep: true })).problems.join()).toContain('damaged')
    await expect(restore(b.folder, join(root, 'other'))).rejects.toThrow('damaged'); expect(existsSync(join(root, 'other'))).toBe(false)
    unlinkSync(join(b.folder, 'files', h.slice(0, 2), h)); expect((await checkData(b.folder)).problems.join()).toContain('missing')
    await w.stop(); await sleep(50); rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  })
  it('refuses a database from a newer release instead of harming it', async () => {
    const w = await run({}), dir = w.dir; await w.stop(true)
    const db = new DatabaseSync(join(dir, 'canvio.db')); db.exec('PRAGMA user_version = 99'); db.close()
    await expect(run({ dir })).rejects.toThrow(/newer/); rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  })
})

describe('the development server', () => {
  it('keeps the database, the signing secret, settings and backups to itself', async () => {
    const root = mkdtempSync(join(tmpdir(), 'canvio-vite-')), hidden = ['.canvio-data/secret', '.canvio-data/canvio.db', '.canvio-data/canvio.db-wal', '.canvio-data/files/ab/abc', 'backups/canvio-1/secret', 'kept/here/secret', '.env.local', '.env.production']
    for (const f of [...hidden, 'src/open.txt']) { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), 'PRIVATE') }
    writeFileSync(join(root, 'index.html'), '<title>x</title>')
    const vite = await createVite({ root, configFile: false, logLevel: 'silent', plugins: [workspacePlugin(() => ({ CANVIO_DATA_DIR: 'kept/here' }))], server: { port: 0, host: '127.0.0.1' }, optimizeDeps: { noDiscovery: true } })
    try {
      await vite.listen()
      const port = (vite.httpServer!.address() as AddressInfo).port, full = root.replaceAll('\\', '/').replace(/^\/?/, '/')
      const ask = (path: string) => new Promise<string>((ok) => { const s = connect(port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`)); let got = ''; s.on('data', (d) => (got += d)); s.on('close', () => ok(got)) })
      // The way there works, so a refusal below means something.
      expect(await ask('/src/open.txt')).toContain('PRIVATE')
      const shapes = [(f: string) => `/${f}`, (f: string) => `/${f}?raw`, (f: string) => `/${f}?import&raw`, (f: string) => `/${f}?url&inline`, (f: string) => `/@fs${full}/${f}`, (f: string) => `/@fs${full}/${f}?raw`, (f: string) => `/src/..%2f${f}`, (f: string) => `/src/../${f}`,
        (f: string) => `//${f}`, (f: string) => `/${f.replace('.', '%2e')}`, (f: string) => `/${f.toUpperCase()}`, (f: string) => `/${f}.`, (f: string) => `/${f}::$DATA`, (f: string) => `/${f.replaceAll('/', '%5c')}`, (f: string) => `/${f}/`]
      for (const f of hidden) for (const shape of shapes) { const got = await ask(shape(f)); expect(got.includes('PRIVATE') || got.includes(Buffer.from('PRIVATE').toString('base64')), shape(f)).toBe(false) }
    } finally { await vite.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
  }, 30_000)
})

it('a session ends 30 days after signing in, however much it is used', async () => {
  const p = await Person.join(at, 'Lena'), day = 86_400_000, db = at.work.db, row = () => db.get('SELECT * FROM sessions WHERE user_id = ?', p.me.id) as Any
  const until30 = row().expires_at
  db.run('UPDATE sessions SET seen_at = ? WHERE user_id = ?', Date.now() - day, p.me.id)
  expect((await p.get('/me/sessions')).status).toBe(200)
  expect(row().seen_at).toBeGreaterThan(Date.now() - 60_000)
  expect(row().expires_at).toBe(until30)
  db.run('UPDATE sessions SET expires_at = ? WHERE user_id = ?', Date.now() - 1, p.me.id)
  expect((await p.get('/me/sessions')).status).toBe(401)
})
