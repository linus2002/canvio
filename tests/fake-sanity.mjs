// A stand-in for the parts of Sanity's HTTP API that CANVIO uses, for tests. Queries run through groq-js, Sanity's own
// implementation of the language, so a mistake in a query fails here as well.
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { evaluate, parse } from 'groq-js'

export async function fakeSanity({ project = 'test1234', dataset = 'production', token = 'test-token-123456' } = {}) {
  const docs = new Map(), blobs = new Map(), calls = []
  let clock = Date.parse('2026-01-01T00:00:00Z'), fail = null
  const refsIn = (v) => (v && typeof v === 'object' ? [...(v._ref && !v._weak ? [v._ref] : []), ...Object.values(v).flatMap(refsIn)] : [])
  const server = createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }
    const chunks = []
    for await (const c of req) chunks.push(c)
    const data = Buffer.concat(chunks), url = new URL(req.url, 'http://x'), path = url.pathname
    calls.push(`${req.method} ${path}`)
    if (path.startsWith('/files/')) { const b = blobs.get(path); if (!b) return reply(404, {}); res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(b) }
    if (fail) { const f = fail(req.method, path); if (f) return reply(f, { message: 'forced' }) }
    if (req.headers.authorization !== `Bearer ${token}`) return reply(401, { message: 'Unauthorized' })
    const m = /^\/v\d{4}-\d\d-\d\d\/(data\/query|data\/mutate|assets\/files)\/([^/]+)$/.exec(path)
    if (!m || m[2] !== dataset) return reply(404, { message: 'Dataset not found' })
    if (m[1] === 'data/query') {
      const { query, params } = JSON.parse(data)
      try { return reply(200, { result: await (await evaluate(parse(query, { params }), { dataset: [...docs.values()], params })).get() }) } catch (e) { return reply(400, { error: { description: e.message } }) }
    }
    if (m[1] === 'assets/files') {
      const sha = createHash('sha1').update(data).digest('hex'), file = `/files/${project}/${dataset}/${sha}.bin`, id = `file-${sha}-bin`
      blobs.set(file, data)
      const d = { _id: id, _type: 'sanity.fileAsset', _rev: randomUUID(), _updatedAt: new Date(clock += 1000).toISOString(), url: `http://127.0.0.1:${server.address().port}${file}`, size: data.length, originalFilename: url.searchParams.get('filename') }
      docs.set(id, docs.get(id) ?? d)
      return reply(200, { document: docs.get(id) })
    }
    if (data.length > 4_000_000) return reply(413, { message: 'Request too large' })
    const next = new Map(docs), rev = randomUUID(), time = new Date(clock += 1000).toISOString()
    for (const mu of JSON.parse(data).mutations) {
      const [kind, v] = Object.entries(mu)[0]
      if (kind === 'create' && next.has(v._id)) return reply(409, { error: { description: 'Document already exists' } })
      if (kind === 'create' || kind === 'createOrReplace') next.set(v._id, { ...v, _rev: rev, _updatedAt: time, _createdAt: next.get(v._id)?._createdAt ?? time })
      else if (kind === 'patch') {
        const old = next.get(v.id)
        if (!old || (v.ifRevisionID && old._rev !== v.ifRevisionID)) return reply(409, { error: { description: 'Revision mismatch' } })
        next.set(v.id, { ...old, ...v.set, _rev: rev, _updatedAt: time })
      } else if (kind === 'delete') {
        const d = next.get(v.id)
        next.delete(v.id)
        if ([...next.values()].some((x) => refsIn(x).includes(v.id))) return reply(409, { error: { description: 'Document is referenced' } })
        if (d?.url) blobs.delete(new URL(d.url).pathname)
      } else return reply(400, { message: `Unknown mutation ${kind}` })
    }
    if (url.searchParams.get('dryRun') !== 'true') { docs.clear(); for (const [k, v] of next) docs.set(k, v) }
    reply(200, { transactionId: rev, results: [] })
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const host = `http://127.0.0.1:${server.address().port}`
  return { host, docs, blobs, calls, env: { SANITY_PROJECT_ID: project, SANITY_DATASET: dataset, SANITY_TOKEN: token, SANITY_API_HOST: host }, failWith: (f) => { fail = f }, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok) }) }
}
