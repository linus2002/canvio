import source from '@shared/player.mjs?raw'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { embeddedFontCss } from '@/services/fonts'
import { blobToDataUrl } from '@/utils'
import type { Compiled } from './compile'

/* A project as a web page of its own. The player is ours and is written out as it is; everything from the project
   is data next to it, which the page reads but never runs. */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** `<` is written as an escape, so words in the project cannot end the element that holds them. */
export const inert = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)
const ENDINGS: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/webm': 'weba' }

export function pageHtml(c: Pick<Compiled, 'show'>, files: Record<string, string>, fonts: string): string {
  const nonce = crypto.randomUUID().replaceAll('-', '')
  // Only the script with this mark may run, and the page may talk to nobody.
  const rules = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob: file:; media-src 'self' data: blob: file:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; base-uri 'none'; form-action 'none'`
  const player = source.replace(/^export (?=const|function)/gm, '')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${rules}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(c.show.title)}</title>
<style>${fonts}html,body{height:100%;margin:0;background:#150a1c}#play{height:100vh;height:100dvh}</style>
</head>
<body>
<div id="play"></div>
<noscript><p style="color:#fff;font-family:sans-serif;padding:24px">This page needs JavaScript to be shown.</p></noscript>
<script type="application/json" id="show">${inert(c.show)}</script>
<script type="application/json" id="files">${inert(files)}</script>
<script type="module" nonce="${nonce}">
${player}
const read = (id) => JSON.parse(document.getElementById(id).textContent)
const place = 'canvio-play:' + location.pathname
const keep = { read: () => JSON.parse(localStorage.getItem(place) ?? 'null'), write: (v) => localStorage.setItem(place, JSON.stringify(v)) }
play(document.getElementById('play'), read('show'), { files: read('files'), keep, note: 'Your answers stay on this device. They are not sent to anybody.' })
</script>
</body>
</html>
`
}
const poppins = () => embeddedFontCss(['400', '500', '600'].map((weight) => ({ family: 'Poppins', weight, style: 'normal' as const, text: '' })))

/** One file with everything inside. */
export async function asHtml(c: Compiled): Promise<Blob> {
  const files: Record<string, string> = {}
  for (const [key, blob] of c.files) files[key] = await blobToDataUrl(blob)
  return new Blob([pageHtml(c, files, await poppins())], { type: 'text/html' })
}
/** The page with its pictures and sounds next to it, for a website. */
export async function asZip(c: Compiled): Promise<Blob> {
  const files: Record<string, string> = {}, packed: Zippable = {}
  let n = 0
  for (const [key, blob] of c.files) {
    const name = `files/${String(++n).padStart(3, '0')}.${ENDINGS[blob.type.split(';')[0]] ?? 'bin'}`
    files[key] = name
    packed[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
  }
  packed['index.html'] = strToU8(pageHtml(c, files, await poppins()))
  return new Blob([zipSync(packed) as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
}
export const weightOf = (c: Compiled): number => [...c.files.values()].reduce((n, b) => n + b.size, 0)
