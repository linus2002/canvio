// The link between CANVIO and a Sanity project. It runs next to the app (see vite.config.ts), holds the
// token, and answers only to this computer. The browser never sees the token.
import { gunzipSync, gzipSync } from 'node:zlib'

const VERSION = 'v2026-03-01'
const COLLECTIONS = ['designs', 'contents', 'assets', 'folders', 'brandKits', 'assetFolders', 'collections']
const ID = /^[A-Za-z0-9_-]{1,96}$/
export const PART = 32 * 1024 * 1024
/** One request to Sanity may hold 4 MB. The rest is room for the other fields. */
const DOC_LIMIT = 3.4 * 1024 * 1024
const BODY_LIMIT = 40 * 1024 * 1024

class Refused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
const ask = (test, message) => { if (!test) throw new Refused(400, 'bad-request', message) }

/** What went wrong at Sanity, in words that say what to do. */
function explain(status, detail) {
  if (status === 401) return new Refused(502, 'token', 'Sanity did not accept the token. Check SANITY_TOKEN.')
  if (status === 402) return new Refused(502, 'quota', 'Your Sanity plan has reached a usage limit. Free up space there or change the plan.')
  if (status === 403) return new Refused(502, 'permission', 'The Sanity token may read but not write. Create a token that has write access.')
  if (status === 404) return new Refused(502, 'missing', 'Sanity does not know this project or dataset. Check SANITY_PROJECT_ID and SANITY_DATASET.')
  if (status === 429) return new Refused(503, 'busy', 'Sanity asked to slow down. CANVIO tries again shortly.')
  if (status >= 500) return new Refused(503, 'busy', 'Sanity is not available right now. CANVIO tries again shortly.')
  return new Refused(502, 'failed', `Sanity refused the request (${status}${detail ? `: ${String(detail).slice(0, 160)}` : ''}).`)
}

export function sanity(env, fetcher = fetch) {
  const project = (env.SANITY_PROJECT_ID ?? '').trim(), dataset = (env.SANITY_DATASET ?? '').trim() || 'production', token = (env.SANITY_TOKEN ?? '').trim()
  const configured = /^[a-z0-9]+$/.test(project) && /^[a-z0-9_~-]+$/.test(dataset) && token.length > 10
  // Only tests set this, to talk to a stand-in on this computer.
  const base = env.SANITY_API_HOST || `https://${project}.api.sanity.io`

  async function call(path, init = {}) {
    let r
    try { r = await fetcher(`${base}/${VERSION}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } }) } catch { throw new Refused(503, 'offline', 'Sanity could not be reached. Check your internet connection.') }
    const body = await r.json().catch(() => ({}))
    if (r.ok) return body
    if (r.status === 409) throw new Refused(409, 'conflict', 'Changed by someone else')
    throw explain(r.status, body?.error?.description ?? body?.message)
  }
  const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const query = async (q, params = {}) => (await post(`data/query/${dataset}`, { query: q, params })).result
  const mutate = (mutations) => post(`data/mutate/${dataset}?visibility=sync`, { mutations })

  /* A dot in an id keeps a document private to the token, even in a public dataset. */
  const recordId = (c, id) => { ask(COLLECTIONS.includes(c) && ID.test(id), 'Unknown record'); return `canvio.${c}.${id}` }
  const fileId = (ref) => { ask(ID.test(ref), 'Unknown file'); return `canvio.file.${ref}` }

  const KIND = { image: 'Image', svg: 'SVG', gif: 'GIF', video: 'Video', audio: 'Audio', pdf: 'PDF', docx: 'Word document', pptx: 'PowerPoint', font: 'Font' }
  const LABEL = { contents: 'Project content', folders: 'Project folder', brandKits: 'Brand kit', assetFolders: 'File folder', collections: 'Collection' }
  /** Readable fields go next to the full record, so it can be found and understood inside Sanity too. */
  function fields(c, itemId, record) {
    const json = JSON.stringify(record), long = json.length > 100_000
    const packed = long ? gzipSync(json).toString('base64') : json
    if (Buffer.byteLength(packed) > DOC_LIMIT) return null
    return {
      collection: c, itemId, gone: false, packed: long, json: packed,
      name: String(record.title ?? record.name ?? itemId).slice(0, 300),
      kind: c === 'designs' ? (record.isBrandTemplate ? 'Template' : `Project: ${record.kind ?? 'design'}`) : c === 'assets' ? KIND[record.type] ?? 'File' : LABEL[c],
      ...(c === 'designs' ? { usesFiles: (record.media ?? []).slice(0, 2000) } : {}),
      ...(c === 'assets' ? { fileRef: record.fileRef ?? '', thumbRef: record.thumbRef ?? '', madeInProject: record.projectId ?? '', size: record.size ?? 0 } : {}),
    }
  }
  const unpack = (d) => ({ collection: d.collection, itemId: d.itemId, gone: !!d.gone, rev: d._rev, at: d._updatedAt, record: d.gone ? undefined : JSON.parse(d.packed ? gunzipSync(Buffer.from(d.json, 'base64')).toString() : d.json) })
  const SHAPE = '{_id,_rev,_updatedAt,collection,itemId,gone,packed,json}'

  /** Writes only over the version the sender has seen. Anything else is a conflict, and the sender decides. */
  function mutation(c) {
    const id = recordId(c.collection, c.itemId)
    const set = c.gone ? { collection: c.collection, itemId: c.itemId, gone: true, packed: false, json: '', name: '', usesFiles: [], fileRef: '', thumbRef: '' } : fields(c.collection, c.itemId, c.record)
    if (!set) return null
    return c.rev ? { patch: { id, ifRevisionID: c.rev, set } } : { create: { _id: id, _type: 'canvioRecord', ...set } }
  }

  async function push(changes) {
    ask(Array.isArray(changes) && changes.length > 0 && changes.length <= 50, 'Send 1 to 50 changes')
    const out = changes.map((c) => ({ collection: c.collection, itemId: c.itemId, result: 'too-large' }))
    const ready = changes.map((c, i) => ({ c, i, m: mutation(c) })).filter((x) => x.m)
    const old = changes.some((c) => c.gone && c.collection === 'assets') ? await query('*[_id in $ids]{fileRef,thumbRef}', { ids: changes.filter((c) => c.gone && c.collection === 'assets').map((c) => recordId(c.collection, c.itemId)) }) : []
    const send = async (list) => { const r = await mutate(list.map((x) => x.m)); for (const x of list) out[x.i] = { ...out[x.i], result: 'saved', rev: r.transactionId } }
    // Together when they fit in one request, and one at a time when one of them is in the way.
    const batches = []
    let size = Infinity
    for (const x of ready) { const n = Buffer.byteLength(JSON.stringify(x.m)); if (size + n > DOC_LIMIT) { batches.push([]); size = 0 } batches.at(-1).push(x); size += n }
    for (const b of batches) {
      try { await send(b) } catch (e) {
        if (e.code !== 'conflict') throw e
        if (b.length === 1) { out[b[0].i].result = 'conflict'; continue }
        for (const x of b) try { await send([x]) } catch (e2) { if (e2.code !== 'conflict') throw e2; out[x.i].result = 'conflict' }
      }
    }
    const refs = old.flatMap((o) => [o.fileRef, o.thumbRef]).filter(Boolean)
    for (const ref of refs) await dropFile(ref).catch(() => undefined)
    return { results: out }
  }

  /** In order of change. The pair of time and id marks the place, because one transaction gives many documents the same time. */
  async function changes(after = '', afterId = '') {
    const list = await query(`*[_type == "canvioRecord" && _id in path("canvio.**") && (_updatedAt > $after || (_updatedAt == $after && _id > $afterId))] | order(_updatedAt asc, _id asc) [0...30] ${SHAPE}`, { after: after || '1970-01-01T00:00:00Z', afterId })
    const last = list.at(-1)
    return { changes: list.map(unpack), cursor: last ? { after: last._updatedAt, afterId: last._id } : null, more: list.length === 30 }
  }
  async function records(keys) {
    ask(Array.isArray(keys) && keys.length <= 50, 'Too many records')
    return { changes: (await query(`*[_id in $ids]${SHAPE}`, { ids: keys.map((k) => recordId(k.collection, k.itemId)) })).map(unpack) }
  }

  /* Files go up in parts and come down as one. */

  const partUrl = (u) => { const url = new URL(u); if (env.SANITY_API_HOST ? url.origin !== new URL(base).origin : url.protocol !== 'https:' || url.hostname !== 'cdn.sanity.io') throw new Refused(502, 'failed', 'Unexpected file address'); return url }
  async function putPart(ref, n, data) {
    fileId(ref)
    ask(Number.isInteger(n) && n >= 0 && n < 200 && data.length > 0 && data.length <= PART, 'Wrong part')
    // Always as a plain file. Sanity then keeps the exact bytes, also of pictures.
    const { document: d } = await call(`assets/files/${dataset}?filename=${encodeURIComponent(`canvio-${ref}-${n}.bin`)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data })
    return { asset: d._id, url: d.url, size: d.size }
  }
  async function commitFile({ ref, name, mime, size, parts }) {
    const id = fileId(ref)
    ask(Array.isArray(parts) && parts.length > 0 && parts.reduce((s, p) => s + p.size, 0) === size, 'The file is not complete')
    await mutate([{ createOrReplace: { _id: id, _type: 'canvioFile', ref, name: String(name ?? '').slice(0, 300), mime: String(mime ?? ''), size, parts: parts.map((p, i) => ({ _key: `p${i}`, _type: 'object', url: partUrl(p.url).href, size: p.size, asset: { _type: 'reference', _ref: String(p.asset) } })) } }])
    return { ok: true }
  }
  const haveFiles = async (refs) => { ask(Array.isArray(refs) && refs.length <= 200, 'Too many files'); return { refs: await query('*[_id in $ids].ref', { ids: refs.map(fileId) }) } }
  async function openFile(ref) {
    const f = (await query('*[_id == $id][0]', { id: fileId(ref) }))
    if (!f) throw new Refused(404, 'no-file', 'This file is not in the cloud library')
    return { mime: f.mime, size: f.size, async *read() {
      for (const p of f.parts) {
        const r = await fetcher(partUrl(p.url), { redirect: 'error' })
        if (!r.ok || !r.body) throw new Refused(502, 'failed', 'Part of this file could not be read')
        yield* r.body
      }
    } }
  }
  /** Bytes go once no file entry needs them. Sanity itself refuses to delete what is still referenced. */
  async function dropFile(ref) {
    if (await query('count(*[_type == "canvioRecord" && collection == "assets" && gone != true && (fileRef == $ref || thumbRef == $ref)])', { ref })) return
    const f = await query('*[_id == $id][0]', { id: fileId(ref) })
    if (!f) return
    await mutate([{ delete: { id: f._id } }])
    for (const p of f.parts) await mutate([{ delete: { id: p.asset._ref } }]).catch(() => undefined)
  }

  async function status() {
    if (!configured) return { configured: false }
    const facts = { configured: true, project, dataset }
    try {
      const n = await query('{"records": count(*[_type == "canvioRecord" && gone != true]), "files": count(*[_type == "canvioFile"]), "bytes": math::sum(*[_type == "canvioFile"].size)}')
      // A dry run checks the right to write without writing.
      await post(`data/mutate/${dataset}?dryRun=true`, { mutations: [{ createOrReplace: { _id: 'canvio.check', _type: 'canvioCheck' } }] })
      return { ...facts, ok: true, ...n, bytes: n.bytes ?? 0 }
    } catch (e) { return { ...facts, ok: false, code: e.code ?? 'failed', message: e instanceof Refused ? e.message : 'Sanity could not be checked.' } }
  }
  return { configured, status, push, changes, records, putPart, commitFile, haveFiles, openFile }
}

/* The door for the browser */

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
/** Only pages of this app on this computer get in: not other machines, and not other websites open in the browser. */
export function allowed(req) {
  const from = req.socket?.remoteAddress ?? ''
  if (!/^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(from) || !LOCAL.test(req.headers.host ?? '')) return false
  if (req.headers['x-canvio'] !== '1') return false
  const { origin } = req.headers
  return !origin || origin === `http://${req.headers.host}`
}
async function body(req, limit) {
  const parts = []
  let n = 0
  for await (const c of req) { n += c.length; if (n > limit) throw new Refused(413, 'too-large', 'That is too much for one request'); parts.push(c) }
  return Buffer.concat(parts)
}

export function cloudHandler(readEnv, fetcher) {
  return async (req, res) => {
    const reply = (status, data) => { if (res.headersSent) return res.destroy(); res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)) }
    try {
      if (!allowed(req)) return reply(403, { code: 'not-allowed', message: 'The cloud library answers only to CANVIO on this computer.' })
      const url = new URL(req.url ?? '/', 'http://localhost'), at = `${req.method} ${url.pathname.replace(/\/$/, '')}`, p = url.searchParams
      const cloud = sanity(readEnv(), fetcher)
      if (at === 'GET /status') return reply(200, await cloud.status())
      if (!cloud.configured) return reply(409, { code: 'not-configured', message: 'No Sanity project is set up yet.' })
      const json = async () => { try { return JSON.parse((await body(req, BODY_LIMIT)).toString()) } catch (e) { if (e instanceof Refused) throw e; throw new Refused(400, 'bad-request', 'Not valid JSON') } }
      if (at === 'POST /push') return reply(200, await cloud.push((await json()).changes))
      if (at === 'GET /changes') return reply(200, await cloud.changes(p.get('after') ?? '', p.get('afterId') ?? ''))
      if (at === 'POST /records') return reply(200, await cloud.records((await json()).keys))
      if (at === 'POST /files/have') return reply(200, await cloud.haveFiles((await json()).refs))
      if (at === 'POST /files/part') return reply(200, await cloud.putPart(p.get('ref') ?? '', Number(p.get('n')), await body(req, PART)))
      if (at === 'POST /files/commit') return reply(200, await cloud.commitFile(await json()))
      if (at === 'GET /files') {
        const f = await cloud.openFile(p.get('ref') ?? '')
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-File-Type': encodeURIComponent(f.mime), 'X-File-Size': String(f.size), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
        for await (const c of f.read()) if (!res.write(c)) await new Promise((ok, no) => { res.once('drain', ok); res.once('close', () => no(new Error('closed'))) })
        return res.end()
      }
      reply(404, { code: 'not-found', message: 'Unknown request' })
    } catch (e) {
      if (e instanceof Refused) return reply(e.status, { code: e.code, message: e.message })
      // The cause stays in the terminal; it may name things the page has no use for.
      console.error('Cloud library:', e?.message ?? e)
      reply(500, { code: 'failed', message: 'The cloud library had a problem. See the terminal for details.' })
    }
  }
}

/** Adds the cloud library to `npm run dev` and `npm run preview`. */
export function cloudPlugin(readEnv) {
  const mount = (server) => { server.middlewares.use('/api/cloud', cloudHandler(readEnv)) }
  return { name: 'canvio-cloud', configureServer: mount, configurePreviewServer: mount }
}
