/** An answer that is a refusal. Its message is written for the person using the app. */
export class Refused extends Error {
  constructor(status, message, code = '') { super(message); this.status = status; this.code = code }
}
export const missing = (what = 'This') => new Refused(404, `${what} was not found, or you do not have access to it.`, 'missing')
export const denied = (message = 'You do not have permission to do this.') => new Refused(403, message, 'denied')

/* What comes in is never trusted: every value goes through one of these. */
export const text = (v, label, { min = 0, max = 200, multiline = false } = {}) => {
  if (v === undefined && !min) return ''
  if (typeof v !== 'string') throw new Refused(400, `${label} is missing.`)
  // Control characters have no place in names; line breaks do in longer text.
  const s = v.replace(multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, multiline ? '' : ' ').trim()
  if (s.length < min) throw new Refused(400, min === 1 ? `${label} is missing.` : `${label} needs at least ${min} characters.`)
  if (s.length > max) throw new Refused(400, `${label} can have at most ${max} characters.`)
  return s
}
export const oneOf = (v, list, label) => { if (!list.includes(v)) throw new Refused(400, `${label} is not valid.`); return v }
export const isId = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{8,40}$/.test(v)
export const id = (v, label = 'Id') => { if (!isId(v)) throw new Refused(400, `${label} is not valid.`); return v }
export const num = (v, label, min, max) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Refused(400, `${label} is not valid.`); return v }
export const email = (v) => { const s = text(v, 'Email address', { min: 3, max: 254 }).toLowerCase(); if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(s)) throw new Refused(400, 'Enter a full email address.'); return s }

/** Allows `max` tries per key in each window. Kept in memory: one server process counts for itself. */
export function limiter() {
  const hits = new Map()
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.until < now) hits.delete(k) }, 60_000)
  sweep.unref()
  return {
    take(key, max, seconds) {
      const now = Date.now(), h = hits.get(key)
      if (!h || h.until < now) { hits.set(key, { n: 1, until: now + seconds * 1000 }); return }
      if (++h.n > max) throw Object.assign(new Refused(429, 'Too many tries. Wait a moment, then try again.', 'slow-down'), { retry: Math.ceil((h.until - now) / 1000) })
    },
    clear: (key) => hits.delete(key),
    close: () => clearInterval(sweep),
  }
}

export function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    req.on('data', (d) => { size += d.length; if (size > max) { reject(new Refused(413, 'This is too large to send.', 'too-large')); req.pause() } else parts.push(d) })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}
export async function readJson(req, max = 256 * 1024) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused(415, 'Only JSON is accepted here.')
  const raw = await readBody(req, max)
  try {
    const v = JSON.parse(raw.toString('utf8') || '{}')
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error()
    return v
  } catch { throw new Refused(400, 'The request could not be read.') }
}

export function send(res, status, body, headers = {}) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body ?? {}))
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': raw.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers })
  res.end(raw)
}

export function router() {
  const list = []
  return {
    add(method, path, options, handler) {
      if (typeof options === 'function') { handler = options; options = {} }
      const keys = []
      const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)' })}$`)
      list.push({ method, re, keys, options, handler, path })
    },
    find(method, path) {
      for (const r of list) {
        const m = r.method === method && r.re.exec(path)
        if (!m) continue
        try { return { ...r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) } } catch { return null }
      }
      return null
    },
    list,
  }
}
