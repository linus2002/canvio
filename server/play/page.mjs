import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/* The page visitors get. It is small: a player, one script that starts it, and the project as data. */

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const made = (name, player) => { const body = `${player}\n${read('./visitor.js')}`; return { body, name: `${name}-${createHash('sha256').update(body).digest('hex').slice(0, 16)}.js` } }
const clicked = made('play', read('../../shared/player.mjs').replace(/^export (?=const|function)/gm, '')), watched = made('film', read('./film.js'))
export const scripts = [clicked, watched]

const FONTS = ['latin', 'latin-ext'].flatMap((set) => [400, 500, 600].map((w) => ({ w, set, name: `poppins-${set}-${w}.woff2`, file: fileURLToPath(new URL(`../../node_modules/@fontsource/poppins/files/poppins-${set}-${w}-normal.woff2`, import.meta.url)) }))).filter((f) => existsSync(f.file))
const loaded = new Map()
export function font(name) {
  const f = FONTS.find((x) => x.name === name)
  if (!f) return null
  if (!loaded.has(name)) loaded.set(name, readFileSync(f.file))
  return loaded.get(name)
}
const RANGE = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' }
const faces = FONTS.map((f) => `@font-face{font-family:Poppins;font-weight:${f.w};font-display:swap;src:url(/p/-/${f.name}) format("woff2");unicode-range:${RANGE[f.set]}}`).join('')

const STYLE = `${faces}html,body{height:100%;margin:0;background:#150a1c;color:#fff;font:400 15px/1.5 Poppins,system-ui,sans-serif}#play{height:100vh;height:100dvh}
.say{box-sizing:border-box;max-width:420px;min-height:100vh;min-height:100dvh;margin:auto;padding:32px 20px;display:flex;flex-direction:column;justify-content:center;gap:12px}.say h1{margin:0;font-size:22px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}.say p{margin:0;color:#e2d6ec}
.say label{display:grid;gap:6px;font-weight:500}.say input{box-sizing:border-box;width:100%;height:44px;padding:0 12px;border:1px solid #cdbfd8;border-radius:10px;background:#fff;color:#1b1226;font:inherit}
.say button,.say a{align-self:flex-start;box-sizing:border-box;min-height:44px;padding:10px 20px;border:0;border-radius:10px;background:#fff;color:#4b00a8;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.say button:disabled{opacity:.6;cursor:default}
.film{display:flex;flex-direction:column;align-items:center;height:auto!important;min-height:100%;box-sizing:border-box;padding:20px 20px 48px}.film .stage{width:min(100%,1120px,calc(76vh * var(--shape)))}.film video{display:block;width:100%;height:auto;aspect-ratio:var(--shape);background:#000;border-radius:14px}
.film.in{height:100%!important;padding:0}.film.in .stage{width:100%;height:100vh;height:100dvh}.film.in video{height:100%;aspect-ratio:auto;border-radius:0}.film .bad{color:#ffb4ab}
.film .info{width:min(100%,1120px);box-sizing:border-box;padding-top:16px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 20px;align-items:start}.film h1{margin:0;font-size:20px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}.film h2{grid-column:1/-1;margin:12px 0 0;font-size:15px;font-weight:600}.film .tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:14px}
.film select{height:40px;padding:0 10px;border:1px solid #6b5a78;border-radius:10px;background:#241530;color:#fff;font:inherit}.film .tools a{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:10px;background:#fff;color:#4b00a8;font-weight:600;text-decoration:none}
.film .about{grid-column:1/-1;margin:0;max-width:75ch;color:#d9cfe2;white-space:pre-wrap;overflow-wrap:anywhere}.film ol{grid-column:1/-1;margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:6px}
.film ol button{width:100%;min-height:44px;display:flex;gap:12px;align-items:center;padding:8px 14px;border:0;border-radius:10px;background:#241530;color:#fff;font:inherit;font-size:14px;text-align:left;cursor:pointer}.film ol button:hover{background:#33203f}.film ol button[aria-current]{background:#4b00a8}.film ol span{color:#d9cfe2;font-variant-numeric:tabular-nums}
.film :focus-visible{outline:3px solid #ff4fcb;outline-offset:2px}@media(max-width:600px){.film{padding:0 0 32px}.film video{border-radius:0}.film .info{padding:16px;grid-template-columns:minmax(0,1fr)}}
.say .bad{color:#ffb4ab}.say :focus-visible{outline:3px solid #ff4fcb;outline-offset:2px}`

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** `<` is written as an escape, so words in the project cannot end the element that holds them. */
const inert = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)

const SHUT = {
  gone: ['This page is not here', 'It was taken offline, or the address is not complete. Ask whoever sent it to you.'],
  people: ['You do not have access to this page', 'It is only for people its project was shared with. Ask its maker to add you.'],
  'sign-in': ['Sign in to see this page', 'It is only for people its project was shared with.'],
}
export function page({ door, boot, film, address }) {
  const nonce = randomBytes(16).toString('base64'), { p, shut } = door, embed = !!p?.embed, script = film ? watched : clicked, title = shut ? (shut === 'password' ? 'Password needed' : SHUT[shut][0]) : boot.title || (film ? 'Video' : 'Interactive project'), open = !shut && p.mode === 'public'
  const inside = shut === 'password'
    ? `<main class="say" id="door"><h1>This page has a password</h1><p>Ask whoever sent you the address.</p><form id="ask" style="display:grid;gap:12px"><label>Password<input id="word" type="password" autocomplete="off" required maxlength="200"></label><p class="bad" id="bad" role="alert" hidden></p><button id="go">Open</button></form></main><div id="play" hidden></div>`
    : shut ? `<main class="say"><h1>${SHUT[shut][0]}</h1><p>${SHUT[shut][1]}</p>${shut === 'sign-in' ? `<a href="/signin?next=${encodeURIComponent(new URL(address).pathname)}">Sign in</a>` : ''}</main>` : '<div id="play"></div>'
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="/brand/favicon.png">
${open ? `<link rel="canonical" href="${esc(address)}"><meta property="og:title" content="${esc(title)}"><meta property="og:type" content="${film ? 'video.other' : 'website'}">${film && boot.show.film.poster && boot.files[boot.show.film.poster] ? `<meta property="og:image" content="${esc(new URL(boot.files[boot.show.film.poster], address))}">` : ''}<meta property="og:url" content="${esc(address)}">` : '<meta name="robots" content="noindex">'}
<style>${STYLE}</style>
</head>
<body>
${inside}
<noscript><p style="padding:24px">This page needs JavaScript to be shown.</p></noscript>
${shut && shut !== 'password' ? '' : `<script type="application/json" id="boot">${inert(boot ?? { slug: p.slug, locked: true })}</script>
<script type="module" nonce="${nonce}" src="/p/-/${script.name}"></script>`}
</body>
</html>
`
  // Only the script named here may run, and the page may only talk to this server.
  const rules = ["default-src 'none'", `script-src 'nonce-${nonce}'`, "style-src 'unsafe-inline'", "font-src 'self'", "img-src 'self' data:", "media-src 'self'", "connect-src 'self'", 'frame-src https://www.youtube-nocookie.com https://player.vimeo.com', "base-uri 'none'", "form-action 'none'", `frame-ancestors ${embed ? '*' : "'self'"}`].join('; ')
  return {
    html,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': rules, 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      ...(embed ? {} : { 'X-Frame-Options': 'SAMEORIGIN' }), ...(open ? {} : { 'X-Robots-Tag': 'noindex' }),
    },
  }
}
