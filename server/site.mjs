import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' }
const PACKED = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt', '.wasm'])
const brotli = promisify(brotliCompress), zip = promisify(gzip)

/**
 * What the pages may do. Scripts come only from this server, apart from the one short script in
 * index.html, which is named by its fingerprint. So text that sneaks into a page can never run.
 */
export function policy(html, publicUrl = '', pictures = []) {
  // A browser reads every line ending as a single line feed before it takes the fingerprint.
  const own = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`)
  // Older Safari does not count wss:// as part of 'self'.
  const live = publicUrl ? ` ${publicUrl.replace(/^http/, 'ws')}` : ''
  // Previews and searches of Wikimedia Commons go straight from the browser, as it asks for.
  const commons = 'https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org', seen = [commons, ...pictures].join(' ')
  return [
    "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${own.join(' ')}`.trim(), "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob: ${seen}`, `media-src 'self' data: blob: ${seen}`, "font-src 'self' data: blob:",
    `connect-src 'self' data: blob: ${commons}${live}`, "worker-src 'self' blob:", "frame-src 'self' blob: https://www.youtube-nocookie.com https://player.vimeo.com", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'",
  ].join('; ')
}

/** Serves the built app. Text is compressed once and then kept in memory. */
export function site(dist, { publicUrl = '', secure = false, pictures = [] } = {}) {
  const page = readFileSync(join(dist, 'index.html')), packed = new Map()
  const safe = {
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()', ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
  }
  const html = { ...safe, 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache', 'Content-Security-Policy': policy(page.toString('utf8'), publicUrl, pictures) }

  async function squeeze(key, load, accepts) {
    const how = /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : ''
    const id = `${how}:${key}`
    if (!packed.has(id)) packed.set(id, load().then((raw) => (how === 'br' ? brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }) : how ? zip(raw) : raw)).catch((e) => { packed.delete(id); throw e }))
    return { body: await packed.get(id), headers: { Vary: 'Accept-Encoding', ...(how ? { 'Content-Encoding': how } : {}) } }
  }

  return async function serve(req, res) {
    const say = (status, headers = {}, body) => { res.writeHead(status, { ...safe, ...headers }); res.end(req.method === 'HEAD' ? undefined : body) }
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, { Allow: 'GET, HEAD' })
    let path
    try { path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)) } catch { return say(400) }
    if (path.includes('\0')) return say(400)
    const file = join(dist, path), ext = extname(file), accepts = String(req.headers['accept-encoding'] ?? '')
    if (file.startsWith(dist + sep) && ext && ext !== '.html' && existsSync(file) && statSync(file).isFile()) {
      // File names in assets/ change with their content, so they can be kept for good.
      const headers = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': path.replaceAll('\\', '/').startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }
      if (PACKED.has(ext)) { const p = await squeeze(file, () => readFile(file), accepts); return say(200, { ...headers, ...p.headers, 'Content-Length': p.body.length }, p.body) }
      res.writeHead(200, { ...safe, ...headers, 'Content-Length': statSync(file).size })
      if (req.method === 'HEAD') return void res.end()
      return void createReadStream(file).on('error', () => res.destroy()).pipe(res)
    }
    if (ext && ext !== '.html') return say(404)
    const p = await squeeze('index', async () => page, accepts)
    say(200, { ...html, ...p.headers, 'Content-Length': p.body.length }, p.body)
  }
}
