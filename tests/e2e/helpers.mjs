import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serveLiveModules } from './live.mjs'

export const BASE = process.env.E2E_URL ?? 'http://localhost:5198'
/** On a computer that is busy with other work, E2E_PATIENCE=3 waits three times as long before giving up. The checks stay the same. */
const PATIENCE = Number(process.env.E2E_PATIENCE) || 1
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p))

export async function open({ width = 1440, height = 900, args = [], without = [], ...rest } = {}) {
  if (!CHROME) throw new Error('Chrome was not found. Set CHROME_PATH.')
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--autoplay-policy=no-user-gesture-required', ...args], ignoreDefaultArgs: without })
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, ...rest })
  await serveLiveModules(ctx)
  const page = await ctx.newPage()
  const errors = []
  const watch = (p) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
    p.on('pageerror', (e) => errors.push(`uncaught: ${(e.stack ?? e.message).slice(0, 500)}`))
    p.setDefaultTimeout(15000 * PATIENCE)
    // The first load after a change has every module of the dev server to fetch.
    p.setDefaultNavigationTimeout(60000 * PATIENCE)
  }
  watch(page)
  return { browser, ctx, page, errors, watch }
}

export function check(value, message) { if (!value) throw new Error(message) }
export function equal(a, b, message) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${message}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }
export async function until(fn, message, ms = 10000) {
  const end = Date.now() + ms * PATIENCE
  let last
  while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise((r) => setTimeout(r, 80)) }
  throw new Error(`Timed out: ${message}`)
}

/* App helpers */

export async function newDesign(page, name, base = BASE) {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create a design' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).first().click()
  await page.waitForURL(/\/(design|video)\//, { timeout: 60000 })
  if (page.url().includes('/design/')) await ready(page, 60000)
}
export const ready = (page, timeout = 15000) => page.waitForFunction(() => window.__editor && document.querySelector('[data-status]') && !window.__editor.loading, null, { timeout })
export const saved = (page) => page.waitForSelector('[data-status="saved"]')
export const state = (page) => page.evaluate(async () => {
  const { useEditor } = await window.__mod('/src/stores/editor.ts')
  const { designId, title, width, height, pages, pageId, selection, canUndo, canRedo, tool, view } = useEditor.getState()
  return { designId, title, width, height, pages, pageId, selection, canUndo, canRedo, tool, view }
})
export const objects = (page) => page.evaluate(() => window.__editor.canvas.getObjects().map((o) => ({ id: o.id, kind: o.kind, type: o.type, left: o.left, top: o.top, width: o.getScaledWidth(), height: o.getScaledHeight(), angle: o.angle, text: o.text, fill: typeof o.fill === 'string' ? o.fill : null, locked: !!o.locked, assetId: o.assetId })))
/** Where a design coordinate is on screen. */
export const screen = (page, x, y) => page.evaluate(([x, y]) => {
  const c = window.__editor.canvas, v = c.viewportTransform, r = c.upperCanvasEl.getBoundingClientRect()
  return { x: r.left + x * v[0] + v[4], y: r.top + y * v[3] + v[5] }
}, [x, y])
export async function drag(page, from, to, steps = 8) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
}
export const panel = (page, name) => page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name }).click()
export async function download(page, act) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), act()])
  const { readFile } = await import('node:fs/promises')
  return { name: d.suggestedFilename(), data: await readFile(await d.path()) }
}

/** Test media, made in the browser so nothing has to be stored in the repository. */
export async function media(page) {
  const out = await page.evaluate(async () => {
    const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
    const make = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return c }
    const scene = (g, w, h) => { g.fillStyle = '#3377cc'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcc33'; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.fill() }
    const blob = (c, t) => new Promise((r) => c.toBlob(r, t, 0.9))
    const photo = make(640, 400, scene)
    const files = { 'photo.png': await blob(photo, 'image/png'), 'photo.jpg': await blob(photo, 'image/jpeg'), 'photo.webp': await blob(photo, 'image/webp'), 'plain.png': await blob(make(300, 300, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 300); g.fillStyle = '#c22'; g.fillRect(100, 100, 100, 100) }), 'image/png') }
    files['mark.svg'] = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#0b7a5b"/><circle cx="20" cy="20" r="10" fill="#fff"/></svg>'])
    const rate = 22050, n = rate * 2, wav = new DataView(new ArrayBuffer(44 + n * 2))
    const tag = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)))
    tag(0, 'RIFF'); wav.setUint32(4, 36 + n * 2, true); tag(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); tag(36, 'data'); wav.setUint32(40, n * 2, true)
    for (let i = 0; i < n; i++) wav.setInt16(44 + i * 2, Math.sin(i * 0.12) * 9000, true)
    files['tone.wav'] = new Blob([wav])
    const { encodeMp4 } = await window.__mod('/src/editor/export/movie.ts')
    const audio = new AudioBuffer({ length: 48000 * 3, sampleRate: 48000, numberOfChannels: 2 })
    for (const ch of [0, 1]) audio.getChannelData(ch).forEach((_, i, a) => { a[i] = Math.sin(i * 0.05) * 0.3 })
    files['clip.mp4'] = await encodeMp4({ width: 320, height: 180, fps: 15, duration: 3, audio, signal: new AbortController().signal, onProgress: () => {}, draw: (g, t) => { g.fillStyle = `hsl(${t * 100} 80% 45%)`; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fff'; g.fillRect(t * 100, 60, 40, 40) } })
    return Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, v]) => [k, await b64(v)])))
  })
  const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', wav: 'audio/wav', mp4: 'video/mp4' }
  return Object.fromEntries(Object.entries(out).map(([name, d]) => [name, { name, mimeType: mime[name.split('.').pop()], buffer: Buffer.from(d, 'base64') }]))
}
export const upload = async (page, files) => {
  const input = page.locator('[data-testid="upload-input"]').first()
  await input.setInputFiles(files)
}

/** Opens a studio from its own page with a blank design of the named size. */
export async function startStudio(page, id, size) {
  await page.goto(`${BASE}/studio/${id}`)
  await page.getByRole('button', { name: new RegExp(`^${size}`) }).first().click()
  await ready(page)
}
/** Downloads through the dialog. `set` can change options first. */
export async function exportAs(page, format, set) {
  await page.getByRole('button', { name: 'Download', exact: true }).first().click()
  const d = page.getByRole('dialog')
  await d.getByRole('radio', { name: new RegExp(`^${format}`) }).click()
  await set?.(d)
  const f = await download(page, () => d.getByRole('button', { name: `Download ${format}` }).click())
  await d.waitFor({ state: 'detached' })
  return f
}
/** Size and chosen pixels (as shares of the width and height) of a picture. */
export const pixels = (page, data, type, at) => page.evaluate(async ([b, type, at]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
  const c = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height }), g = c.getContext('2d')
  g.drawImage(bmp, 0, 0)
  return { width: bmp.width, height: bmp.height, at: at.map(([x, y]) => [...g.getImageData(Math.floor(x * (bmp.width - 1)), Math.floor(y * (bmp.height - 1)), 1, 1).data]) }
}, [data.toString('base64'), type, at])
/** Length and size of a film, and one pixel at each time. */
export const film = (page, data, type, times, [x, y] = [0.5, 0.5]) => page.evaluate(async ([b, type, times, x, y]) => {
  const v = document.createElement('video')
  v.muted = true
  v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This film does not play')) })
  const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight }), g = c.getContext('2d'), at = []
  for (const t of times) {
    // 'seeked' can come before the new picture is there, so wait until that frame is really shown. No frame comes when it is the one already on screen.
    const shown = new Promise((ok) => v.requestVideoFrameCallback(ok))
    await new Promise((ok) => { v.onseeked = ok; v.currentTime = t })
    await Promise.race([shown, new Promise((ok) => setTimeout(ok, 1500))])
    g.drawImage(v, 0, 0)
    at.push([...g.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data])
  }
  return { width: v.videoWidth, height: v.videoHeight, duration: v.duration, at }
}, [data.toString('base64'), type, times, x, y])
export const near = (a, b, by = 24) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= by)
