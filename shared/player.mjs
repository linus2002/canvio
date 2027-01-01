/**
 * Plays an interactive project. Used as it is by the preview, by published pages and by downloaded HTML files, so it
 * imports nothing. Everything from the project is shown as a picture or as plain text, and links are checked:
 * nothing a person typed is ever read as HTML or run as code.
 */
export const STYLE = `
:host,.play{display:block;position:relative;width:100%;height:100%}
.play{display:flex;flex-direction:column;overflow:hidden;background:#150a1c;color:#fff;font:500 14px/1.4 Poppins,system-ui,sans-serif;outline:none;-webkit-tap-highlight-color:transparent}
.play *{box-sizing:border-box}
.room{position:relative;flex:1;min-height:0;overflow:hidden}
.stage{position:absolute;overflow:hidden;background:#fff}
.page{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden}
.page>img.back{position:absolute;left:0;top:0;width:100%;height:100%}
.layer{position:absolute;pointer-events:none}
.layer .move,.layer img{display:block;width:100%;height:100%}
.layer img{user-select:none;-webkit-user-drag:none}
.layer.acts,.layer.block{pointer-events:auto}
.layer.acts{cursor:pointer;border-radius:8px}
.layer.acts:hover .move{filter:brightness(1.06)}
.off{visibility:hidden;pointer-events:none!important}
:focus-visible{outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 6px #7100d6}
.bar{display:flex;align-items:center;gap:6px;height:48px;padding:0 10px;background:#1f1029}
.bar button,.tool{display:inline-grid;place-items:center;min-width:36px;height:36px;padding:0 9px;border:0;border-radius:9px;background:none;color:#fff;font:inherit;font-size:13px;cursor:pointer}
.bar button:hover:not(:disabled){background:#ffffff26}
.bar button:disabled{opacity:.4;cursor:default}
.bar svg{width:18px;height:18px}
.count{min-width:58px;text-align:center;font-size:13px;font-variant-numeric:tabular-nums}
.meter{flex:1;height:5px;border-radius:3px;background:#ffffff33;overflow:hidden}
.meter i{display:block;height:100%;border-radius:3px;background:#ff4fcb;transition:width .3s}
.gap{flex:1}
.menu{position:absolute;left:10px;bottom:54px;z-index:30;width:min(300px,calc(100% - 20px));max-height:min(420px,70%);overflow:auto;padding:6px;border-radius:12px;background:#fff;color:#2a1140;box-shadow:0 12px 40px #0007}
.menu h3{margin:10px 10px 4px;font-size:12px;font-weight:600;color:#6b5a7a}
.menu button{display:block;width:100%;padding:8px 10px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer}
.menu button:hover{background:#f6eefb}.menu button[aria-current]{background:#f0e2fa;color:#5a00b0;font-weight:600}
.over{position:absolute;inset:0;z-index:20;display:grid}
.over>.shade{position:absolute;inset:0;border:0;background:#000}
.sheet{position:absolute;overflow:hidden;background:#fff;box-shadow:0 20px 60px #0008}
.cross{position:absolute;right:10px;top:10px;z-index:5;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:50%;background:#1f1029d9;color:#fff;cursor:pointer}
.cross svg{width:18px;height:18px}
.zoom{position:absolute;inset:24px;margin:auto;max-width:calc(100% - 48px);max-height:calc(100% - 48px);object-fit:contain;border-radius:8px}
.tip{position:absolute;z-index:40;max-width:280px;padding:8px 12px;border-radius:9px;background:#1f1029;color:#fff;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 6px 24px #0006;pointer-events:none}
.ask{position:relative;margin:auto;width:min(380px,calc(100% - 32px));padding:22px;border-radius:16px;background:#fff;color:#2a1140;box-shadow:0 20px 60px #0008}
.ask p{margin:0 0 18px;white-space:pre-wrap;overflow-wrap:anywhere}
.ask div{display:flex;justify-content:flex-end;gap:8px}
.ask button{height:38px;padding:0 16px;border:1px solid #cdbfd8;border-radius:10px;background:#fff;color:#2a1140;font:inherit;cursor:pointer}
.ask button.yes{border-color:#7100d6;background:#7100d6;color:#fff}
.media{position:relative;width:100%;height:100%;overflow:hidden}
.media video,.media iframe{display:block;width:100%;height:100%;border:0;object-fit:cover;background:#000}
.sound{display:flex;align-items:center;gap:4%;width:100%;height:100%;padding:0 4%}
.sound button{flex:none;display:grid;place-items:center;border:0;border-radius:50%;color:#fff;cursor:pointer}
.sound button svg{width:45%;height:45%}
.sound span{flex:1;min-width:0}
.sound b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sound input{display:block;width:100%;margin:2% 0 0;cursor:pointer}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.meter i{transition:none}}
`

const ICONS = {
  prev: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6', menu: 'M4 6h16M4 12h16M4 18h16', full: 'M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5', small: 'M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3',
  cross: 'M6 6l12 12M18 6L6 18', back: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3', play: 'M7 4l13 8-13 8z', pause: 'M7 5v14M17 5v14',
}

/** An address that may be opened, or null. Only the web, email and phone: never `javascript:` or `data:`. */
export function safeUrl(v) {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!s) return null
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); return ['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol) && (u.protocol.length < 6 || u.protocol === 'https:' ? u.hostname || !u.protocol.startsWith('http') : true) ? u.href : null } catch { return null }
}

/** The player address of a YouTube or Vimeo video, or null. No other site is ever put in a frame. */
export function videoFrame(v) {
  const s = safeUrl(v)
  if (!s) return null
  const u = new URL(s), host = u.hostname.replace(/^(www|m|music)\./, '')
  const tube = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com' ? u.searchParams.get('v') ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[1] : null
  if (tube && /^[\w-]{6,20}$/.test(tube)) return `https://www.youtube-nocookie.com/embed/${tube}`
  const reel = host === 'vimeo.com' || host === 'player.vimeo.com' ? /^\/(?:video\/)?(\d{5,12})/.exec(u.pathname)?.[1] : null
  return reel ? `https://player.vimeo.com/video/${reel}` : null
}

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'text') n.textContent = v
    else if (k === 'style') Object.assign(n.style, v)
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : String(v))
  }
  n.append(...kids.filter(Boolean))
  return n
}
const icon = (name, solid) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: solid ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  p.setAttribute('d', ICONS[name])
  s.append(p)
  return s
}
const px = (n) => `${n}px`
const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * Starts a project inside `host`. Returns a handle with `go(pageId)`, `state()` and `destroy()`.
 * `opts.files` turns a file's key into an address; `opts.on(kind, data)` hears what people do; `opts.wide` listens for
 * keys on the whole document; `opts.start` is the page to begin with.
 */
export function play(host, show, opts = {}) {
  const view = host.ownerDocument.defaultView, doc = host.ownerDocument
  const file = (key) => (typeof key === 'string' ? opts.files?.[key] : undefined), tell = (kind, data = {}) => { try { opts.on?.(kind, data) } catch { /* Counting must never stop the show. */ } }
  const calm = () => view.matchMedia('(prefers-reduced-motion: reduce)').matches
  const spec = show.play ?? {}, pages = new Map(show.pages.map((p) => [p.id, p])), run = show.pages.filter((p) => !p.popup && !p.hidden)
  if (!run.length) run.push(...show.pages.filter((p) => !p.popup).slice(0, 1))
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  const off = [], listen = (target, type, fn, o) => { target.addEventListener(type, fn, o); off.push(() => target.removeEventListener(type, fn, o)) }

  const live = el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' })
  const stage = el('div', { class: 'stage' }), room = el('div', { class: 'room' }, stage)
  const root = el('div', { class: 'play', tabindex: -1, role: 'region', 'aria-label': show.title || 'Interactive project', 'aria-roledescription': 'interactive project' }, room, live)
  shadow.replaceChildren(el('style', { text: STYLE }), root)

  let at = -1, node = null, began = false, gone = false, hold = 0, sound = null, tip = null
  const trail = [], nodes = new Map(), overs = []

  /* Pages */

  /** One page with its elements. It is kept, so answers and played videos are still there when people come back. */
  function build(p) {
    const made = nodes.get(p.id)
    if (made) return made
    const box = el('div', { class: 'page', 'data-page': p.id, style: { width: px(p.w), height: px(p.h), background: p.color || '#fff' } }), layers = new Map()
    if (file(p.back)) box.append(el('img', { class: 'back', src: file(p.back), alt: p.alt ?? '', draggable: 'false' }))
    const n = { page: p, box, layers, runs: [] }
    for (const l of p.layers) layers.set(l.id, layer(n, l))
    for (const l of layers.values()) box.append(l.box)
    nodes.set(p.id, n)
    return n
  }

  function layer(n, l) {
    const acts = l.act ?? [], click = acts.filter((a) => a.on === 'click'), hover = acts.filter((a) => a.on === 'hover'), move = el('div', { class: 'move', style: { transformOrigin: `${px(l.cx)} ${px(l.cy)}` } }), loop = el('div', { class: 'move', style: { transformOrigin: `${px(l.cx)} ${px(l.cy)}` } })
    const box = el('div', { class: 'layer', 'data-id': l.id, style: { left: px(l.x), top: px(l.y), width: px(l.w), height: px(l.h) } }, move)
    const item = { l, n, box, move, loop, media: null, shown: !l.hidden, anims: [] }
    move.append(loop)
    const make = l.block && CONTROLS[l.block.kind]
    if (make) { box.classList.add('block'); loop.append(make(item, l.block)) } else if (file(l.pic)) loop.append(el('img', { src: file(l.pic), alt: click.length || hover.length ? '' : l.alt ?? '', draggable: 'false' }))
    if (!make && (click.length || hover.length)) {
      const link = click.length === 1 && click[0].do === 'url' && !click[0].ask
      box.classList.add('acts')
      for (const [k, v] of Object.entries({ tabindex: 0, role: link ? 'link' : 'button', 'aria-label': l.alt || l.name || LABELS[(click[0] ?? hover[0]).do] || 'Button' })) box.setAttribute(k, v)
      const press = () => { if (click.length) for (const a of click) act(a, item); else for (const a of hover) flip(a, item) }
      // What only answers to hovering does nothing more when a mouse clicks it; screen readers and keys have no other way.
      box.addEventListener('click', (e) => { e.stopPropagation(); if (!e.detail || click.length) press() })
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); press() } })
    }
    if (hover.length) {
      let over = false
      const enter = () => { if (!over) { over = true; for (const a of hover) act(a, item) } }, leave = () => { if (over) { over = false; for (const a of hover) undo(a, item) } }
      box.addEventListener('pointerenter', (e) => { touched = e.pointerType === 'touch'; if (!touched) enter() })
      box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') leave() })
      // On a touch screen there is nothing to hover with, so a tap does it and a second tap takes it back.
      if (!click.length) box.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') { touched = true; if (over) leave(); else enter() } })
      box.addEventListener('focus', () => { if (box.matches(':focus-visible')) enter() })
      box.addEventListener('blur', leave)
    }
    return item
  }
  let touched = false
  const flip = (a, item) => { if (item.flipped) undo(a, item); else act(a, item); item.flipped = !item.flipped }

  /* Movement. Each list holds evenly spaced moments: across, down, size, turn, and how solid it is. */

  const frames = (m, back) => { const f = m.f.map(([x, y, s, r, o]) => ({ transform: `translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`, opacity: o })); return back ? f.reverse() : f }
  function move(item, which, done) {
    const m = item.l[which]
    if (calm() || !m) { done?.(); return }
    const a = item.move.animate(frames(m), { duration: m.ms, fill: 'both' })
    item.anims.push(a)
    a.onfinish = () => { if (which === 'out') a.cancel(); done?.() }
  }
  function loop(item) {
    const m = item.l.loop
    if (!m || calm()) return
    item.anims.push(item.loop.animate(frames(m), { duration: m.ms, delay: m.wait ?? 0, iterations: Infinity }))
  }
  function still(item) { for (const a of item.anims.splice(0)) a.cancel() }

  function set(item, on, quiet) {
    if (item.shown === on) return
    item.shown = on
    still(item)
    if (on) {
      item.box.classList.remove('off')
      if (!quiet) { if (item.l.in) move(item, 'in', () => did(item)); else if (!calm()) item.move.animate([{ opacity: 0 }, { opacity: 1 }], 180); loop(item) }
    } else {
      item.media?.pause?.()
      const end = () => { if (!item.shown) item.box.classList.add('off') }
      if (quiet || calm()) end(); else if (item.l.out) move(item, 'out', end); else item.move.animate([{ opacity: 1 }, { opacity: 0 }], 150).finished.then(end, end)
    }
  }

  /** Puts a page back to how it starts, and sets it going. */
  function start(n, wait = 0) {
    for (const item of n.layers.values()) {
      still(item)
      item.flipped = false
      item.move.style.opacity = ''
      item.shown = !item.l.hidden
      item.box.classList.toggle('off', !item.shown)
      if (!item.shown) continue
      if (item.l.in && !calm()) { item.move.style.opacity = '0'; n.runs.push(view.setTimeout(() => { item.move.style.opacity = ''; move(item, 'in', () => did(item)) }, wait)) }
      loop(item)
    }
    n.runs.push(view.setTimeout(() => {
      const acts = [...n.layers.values()].flatMap((i) => (i.l.act ?? []).filter((a) => a.on === 'enter' || (a.on === 'load' && !began)).map((a) => [a, i]))
      began = true
      for (const [a, i] of acts) act(a, i)
      for (const i of n.layers.values()) if (i.shown) i.media?.begin?.()
    }, wait))
  }
  function rest(n) {
    for (const t of n.runs.splice(0)) view.clearTimeout(t)
    for (const i of n.layers.values()) { still(i); i.media?.pause?.() }
  }

  /* What elements do */

  function did(item) { for (const a of item.l.act ?? []) if (a.on === 'done') act(a, item) }
  const about = (a, item) => (a.ids?.length ? a.ids.map((i) => item.n.layers.get(i)).filter(Boolean) : [item])

  function act(a, item, sure) {
    if (gone) return
    if (a.ask && !sure) return ask(a.ask, () => act(a, item, true))
    if (a.on === 'click') tell('click', { page: item.n.page.id, id: item.l.id, do: a.do })
    hush()
    switch (a.do) {
      case 'next': closeAll(); return step(1)
      case 'prev': closeAll(); return step(-1)
      case 'first': closeAll(); return go(0)
      case 'back': closeAll(); return back()
      case 'restart': closeAll(); return restart()
      case 'page': { const i = run.findIndex((p) => p.id === a.page); if (i >= 0) { closeAll(); go(i) } else if (pages.get(a.page)?.popup) popup(a.page); else if (pages.has(a.page)) { closeAll(); aside(pages.get(a.page)) } return }
      case 'section': { const i = run.findIndex((p) => p.section && p.section === a.section); if (i >= 0) { closeAll(); go(i) } return }
      case 'url': { const u = safeUrl(a.url); if (u) view.open(u, /^https?:/.test(u) ? '_blank' : '_self', 'noopener,noreferrer'); return }
      case 'show': return about(a, item).forEach((i) => set(i, true))
      case 'hide': return about(a, item).forEach((i) => set(i, false))
      case 'toggle': return about(a, item).forEach((i) => set(i, !i.shown))
      case 'sound': return hear(a)
      case 'video': return about(a, item).forEach((i) => { if (i.media?.toggle) { set(i, true); i.media.toggle() } })
      case 'play': return about(a, item).forEach((i) => { set(i, true, true); still(i); move(i, 'in', () => { if (i !== item) did(i) }); loop(i) })
      case 'stop': return about(a, item).forEach(still)
      case 'tip': return hint(a.text, item.box)
      case 'popup': return popup(a.page)
      case 'zoom': return about(a, item).slice(0, 1).forEach((i) => enlarge(i))
      case 'close': return shut()
    }
  }
  /** Leaving an element takes back what hovering over it did. */
  function undo(a, item) {
    if (a.do === 'tip') hush()
    else if (a.do === 'show' || a.do === 'hide') about(a, item).forEach((i) => set(i, a.do === 'hide'))
    else if (a.do === 'toggle') act({ ...a, on: 'hover' }, item)
    else if (a.do === 'play') about(a, item).forEach((i) => { if (!i.l.loop) still(i) })
  }
  function hear(a) {
    const url = file(a.assetId), same = sound?.key === a.assetId && !sound?.el.paused
    sound?.el.pause()
    sound = null
    if (!url || same) return
    const s = new view.Audio(url)
    sound = { key: a.assetId, el: s }
    // A browser may refuse sound until the page has been clicked once.
    s.play().catch(() => undefined)
  }
  function hint(text, near) {
    if (!text) return
    tip = el('div', { class: 'tip', role: 'tooltip', text })
    root.append(tip)
    const r = near.getBoundingClientRect(), b = root.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight
    const top = r.top - b.top - h - 10
    Object.assign(tip.style, { left: px(Math.max(8, Math.min(b.width - w - 8, r.left - b.left + r.width / 2 - w / 2))), top: px(top < 8 ? Math.min(b.height - h - 8, r.bottom - b.top + 10) : top) })
    live.textContent = text
  }
  function hush() { tip?.remove(); tip = null }

  /* On top of the page */

  function raise(name, o = {}) {
    const from = shadow.activeElement, over = el('div', { class: 'over', role: o.alert ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-label': name, tabindex: -1 }), shade = el('div', { class: 'shade', style: { opacity: o.shade ?? 0.6 } })
    const entry = { over, close: () => { const i = overs.indexOf(entry); if (i < 0) return; overs.splice(i, 1); o.onClose?.(); over.remove(); from?.focus?.({ preventScroll: true }) } }
    if (o.outside !== false) shade.addEventListener('click', entry.close)
    over.append(shade)
    over.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return
      const all = [...over.querySelectorAll('button,a[href],input,select,textarea,video,iframe,[tabindex="0"]')].filter((x) => !x.disabled && !x.closest('.off')), i = all.indexOf(shadow.activeElement)
      if (!all.length) e.preventDefault()
      else if (e.shiftKey && i <= 0) { e.preventDefault(); all.at(-1).focus() } else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus() }
    })
    overs.push(entry)
    room.append(over)
    return entry
  }
  const shut = () => overs.at(-1)?.close(), closeAll = () => { while (overs.length) shut() }
  const cross = (entry) => el('button', { class: 'cross', type: 'button', 'aria-label': 'Close', onclick: entry.close }, icon('cross'))

  function popup(id) {
    const p = pages.get(id)
    if (!p || overs.some((o) => o.id === id)) return
    const s = p.popup ?? {}, n = build(p), entry = raise(p.name || 'Popup', { shade: s.shade, outside: s.outside, onClose: () => { rest(n); n.box.remove(); fits.delete(fit) } })
    entry.id = id
    const sheet = el('div', { class: 'sheet', style: { borderRadius: s.place === 'full' ? '0' : px(s.radius ?? 16) } }, n.box)
    entry.over.append(sheet)
    if (s.cross !== false) sheet.append(cross(entry))
    const fit = () => {
      const r = room.getBoundingClientRect(), full = s.place === 'full', pad = full ? 0 : Math.min(24, r.width * 0.04), base = size.k || 1
      const k = Math.min((r.width - pad * 2) / p.w, (r.height - pad * 2) / p.h, full ? Infinity : Math.max(base, Math.min(1, (r.width * 0.9) / p.w))), w = p.w * k, h = p.h * k, mid = (a, b) => (a - b) / 2
      const x = s.place === 'left' ? 0 : s.place === 'right' ? r.width - w : mid(r.width, w), y = s.place === 'top' ? 0 : s.place === 'bottom' ? r.height - h : mid(r.height, h)
      Object.assign(sheet.style, { left: px(x), top: px(y), width: px(w), height: px(h) })
      n.box.style.transform = `scale(${k})`
    }
    fits.add(fit)
    fit()
    if (!calm() && s.move !== 'none') {
      const far = { left: 'translateX(-100%)', right: 'translateX(100%)', top: 'translateY(-100%)' }[s.place] ?? 'translateY(60%)'
      sheet.animate([{ opacity: 0, transform: s.move === 'pop' ? 'scale(.85)' : s.move === 'slide' ? far : 'none' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' })
    }
    start(n)
    entry.over.focus({ preventScroll: true })
    tell('view', { page: id, popup: true })
  }
  function enlarge(item) {
    if (!file(item.l.pic)) return
    const entry = raise(item.l.alt || 'Picture', { shade: 0.85 }), img = el('img', { class: 'zoom', src: file(item.l.pic), alt: item.l.alt ?? '', onclick: entry.close })
    entry.over.append(img, cross(entry))
    if (!calm()) img.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 200)
    entry.over.focus({ preventScroll: true })
  }
  function ask(text, yes) {
    const entry = raise('Please confirm', { alert: true }), ok = el('button', { class: 'yes', type: 'button', text: 'Continue', onclick: () => { entry.close(); yes() } })
    entry.over.append(el('div', { class: 'ask' }, el('p', { text }), el('div', {}, el('button', { type: 'button', text: 'Cancel', onclick: entry.close }), ok)))
    ok.focus()
  }

  /* Going from page to page */

  const size = { k: 1 }, fits = new Set()
  function fitStage() {
    if (!node) return
    const r = room.getBoundingClientRect(), { w, h } = node.page, k = Math.min(r.width / w, r.height / h) || 1
    size.k = k
    Object.assign(stage.style, { left: px((r.width - w * k) / 2), top: px((r.height - h * k) / 2), width: px(w * k), height: px(h * k) })
    for (const n of nodes.values()) if (n.box.parentNode === stage) n.box.style.transform = `scale(${n === node ? k : Math.min((w * k) / n.page.w, (h * k) / n.page.h)})`
    for (const f of fits) f()
  }
  const step = (d) => { if (at < 0) return d < 0 ? back() : go(0); const i = at + d; if (i >= 0 && i < run.length) go(i); else if (i >= run.length) finish() }
  function back() { const last = trail.pop(); if (last === undefined) return at > 0 ? go(at - 1, { keep: true }) : undefined; turn(pages.get(last), run.findIndex((p) => p.id === last), -1) }
  function go(i, o = {}) { const p = run[i]; if (!p || (i === at && node)) return; if (node && !o.keep) trail.push(node.page.id); turn(p, i, at < 0 || i >= at ? 1 : -1) }
  /** A hidden page that something leads to, as in a story with side paths. */
  function aside(p) { if (node) trail.push(node.page.id); turn(p, -1, 1) }
  function restart() {
    for (const n of nodes.values()) { rest(n); n.box.remove() }
    nodes.clear()
    trail.length = 0
    began = ended = false
    at = -1
    node = null
    turn(run[0], 0, 1)
  }
  let ended = false
  function finish() { if (!ended) { ended = true; tell('end') } }

  function turn(p, i, way) {
    view.clearTimeout(hold)
    hush()
    const from = node, n = build(p), ms = Math.round((p.seconds ?? 0.6) * 1000), kind = from && from !== n && !calm() ? p.transition : 'none'
    if (from) rest(from)
    node = n
    at = i
    for (const x of [...stage.children]) if (x !== from?.box) x.remove()
    stage.append(n.box)
    fitStage()
    const end = () => { if (node !== n) return; for (const x of [...stage.children]) if (x !== n.box) x.remove() }
    if (!kind || kind === 'none') end()
    else {
      const o = { duration: ms, easing: 'cubic-bezier(.65,0,.35,1)' }, side = way < 0 ? '-100%' : '100%', other = way < 0 ? '100%' : '-100%'
      const run = (e, f) => e.animate(f, o)
      const into = {
        fade: () => run(n.box, [{ opacity: 0 }, { opacity: 1 }]),
        dip: () => { run(from.box, [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }]); stage.style.background = '#000'; return run(n.box, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }]) },
        slide: () => run(n.box, [{ translate: `${side} 0` }, { translate: '0 0' }]),
        push: () => { run(from.box, [{ translate: '0 0' }, { translate: `${other} 0` }]); return run(n.box, [{ translate: `${side} 0` }, { translate: '0 0' }]) },
        wipe: () => run(n.box, way < 0 ? [{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0)' }] : [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }]),
        zoom: () => run(n.box, [{ opacity: 0, scale: 0.8, translate: '10% 10%' }, { opacity: 1, scale: 1, translate: '0 0' }]),
      }[kind]
      const a = into?.()
      if (a) a.finished.then(end, end); else end()
    }
    start(n, kind && kind !== 'none' ? ms * 0.6 : 0)
    drawBar()
    live.textContent = i < 0 ? p.name : `${p.name || 'Page'}, ${i + 1} of ${run.length}`
    tell('view', { page: p.id, at: i })
    if (i === run.length - 1) finish()
    for (const next of [run[i + 1], run[i - 1]]) if (next && file(next.back)) new view.Image().src = file(next.back)
    if (spec.auto && i >= 0 && i < run.length - 1) hold = view.setTimeout(() => { if (!overs.length) step(1) }, (p.stay ?? 5) * 1000)
  }

  /* The bar under the page */

  const bar = el('div', { class: 'bar', role: 'group', 'aria-label': 'Controls' })
  const tool = (name, label, fn) => el('button', { type: 'button', 'aria-label': label, title: label, onclick: fn }, icon(name))
  const free = spec.nav !== 'buttons', prev = tool('prev', 'Previous page', () => step(-1)), next = tool('next', 'Next page', () => step(1)), returns = tool('back', 'Back to where you were', back), full = tool('full', 'Full screen', () => toggleFull()), count = el('span', { class: 'count' }), fill = el('i'), meter = el('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 1, 'aria-valuemax': run.length }, fill)
  const list = tool('menu', 'All pages', () => (menu ? closeMenu() : openMenu()))
  let menu = null
  const closeMenu = () => { menu?.remove(); menu = null; list.setAttribute('aria-expanded', 'false') }
  function openMenu() {
    menu = el('div', { class: 'menu', role: 'navigation', 'aria-label': 'All pages' })
    let section
    run.forEach((p, i) => {
      if (p.section && p.section !== section) menu.append(el('h3', { text: p.section }))
      section = p.section
      menu.append(el('button', { type: 'button', text: p.name || `Page ${i + 1}`, 'aria-current': i === at ? 'page' : null, onclick: () => { closeMenu(); closeAll(); go(i); root.focus({ preventScroll: true }) } }))
    })
    root.append(menu)
    list.setAttribute('aria-expanded', 'true')
    ;(menu.querySelector('[aria-current]') ?? menu.querySelector('button'))?.focus()
  }
  const several = run.length > 1
  bar.append(...[spec.menu && free && several ? list : null, free && several ? prev : null, several && spec.progress !== 'none' ? count : null, free && several ? next : null, several && spec.progress === 'bar' ? meter : el('span', { class: 'gap' }), several ? returns : null, full].filter(Boolean))
  function drawBar() {
    count.textContent = at < 0 ? '' : `${at + 1} / ${run.length}`
    fill.style.width = `${((at < 0 ? 0 : at + 1) / run.length) * 100}%`
    meter.setAttribute('aria-valuenow', at + 1)
    prev.disabled = at === 0
    next.disabled = at === run.length - 1
    returns.disabled = !trail.length
  }
  const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen)
  function toggleFull() { const on = doc.fullscreenElement || doc.webkitFullscreenElement; if (on) (doc.exitFullscreen ?? doc.webkitExitFullscreen).call(doc); else { const p = (host.requestFullscreen ?? host.webkitRequestFullscreen)?.call(host); p?.catch?.(() => undefined) } }
  if (!canFull) full.remove()
  if (opts.bar !== false) root.append(bar)
  listen(doc, 'fullscreenchange', () => full.replaceChildren(icon(doc.fullscreenElement ? 'small' : 'full')))

  /* Keys and swiping */

  const typing = (e) => { const t = e.composedPath?.()[0]; return t?.closest?.('input,textarea,select,video,iframe,[contenteditable]') }
  listen(opts.wide ? doc : root, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') { if (tip) hush(); else if (menu) { closeMenu(); list.focus() } else if (overs.length) { e.preventDefault(); e.stopPropagation(); shut() } return }
    if (typing(e) || !free || overs.length) return
    const on = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]
    if (on) { e.preventDefault(); step(on) } else if (e.key === 'Home') { e.preventDefault(); go(0) } else if (e.key === 'End') { e.preventDefault(); go(run.length - 1) }
  })
  let down = null
  listen(stage, 'pointerdown', (e) => { down = e.pointerType === 'touch' && !typing(e) ? { x: e.clientX, y: e.clientY } : null })
  let swiped = 0
  listen(stage, 'pointerup', (e) => { if (!down || !free) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.6) { swiped = e.timeStamp; step(dx < 0 ? 1 : -1) } })
  // The end of a swipe is not a press on what was under the finger.
  listen(stage, 'click', (e) => { if (swiped && e.timeStamp - swiped < 80) e.stopPropagation() }, true)
  stage.style.touchAction = 'pan-y pinch-zoom'
  listen(root, 'pointerdown', (e) => { const path = e.composedPath(); if (menu && !path.includes(menu) && !path.includes(list)) closeMenu(); if (tip && e.pointerType !== 'touch') hush() })

  const watch = new view.ResizeObserver(fitStage)
  watch.observe(room)
  off.push(() => watch.disconnect())

  /* Blocks: working controls in the place of their drawing */

  const CONTROLS = {
    video(item, b) {
      const box = el('div', { class: 'media', style: { borderRadius: px(b.radius ?? 0), background: '#000' } }), src = file(b.assetId), frame = src ? null : videoFrame(b.link)
      if (src) {
        const v = el('video', { src, poster: file(b.still), controls: b.controls !== false, loop: b.loop, playsinline: true, preload: 'metadata', 'aria-label': b.title || 'Video' })
        v.muted = !!b.muted
        v.addEventListener('ended', () => done(item))
        // Started by itself, a browser may only allow a film without its sound.
        item.media = { pause: () => v.pause(), toggle: () => (v.paused ? v.play().catch(() => undefined) : v.pause()), begin: () => { if (b.auto) v.play().catch(() => { v.muted = true; v.play().catch(() => undefined) }) } }
        box.append(v)
        return box
      }
      // Nothing is asked of the other site until somebody presses play.
      const start = () => {
        if (!frame) return
        box.replaceChildren(el('iframe', { src: `${frame}?autoplay=1`, title: b.title || 'Video', allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups' }))
      }
      const cover = () => {
        const r = Math.min(b.w, b.h) * 0.13
        box.replaceChildren(el('button', { type: 'button', 'aria-label': frame ? `Play ${b.title || 'video'}, from ${new URL(frame).hostname.includes('vimeo') ? 'Vimeo' : 'YouTube'}` : 'This video is not available', disabled: !frame, onclick: start, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', padding: '0', color: b.ink, background: b.fill, font: 'inherit', fontSize: px(b.h * 0.065), cursor: 'pointer', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: px(b.h * 0.05) } },
          el('span', { style: { display: 'grid', placeItems: 'center', width: px(r * 2), height: px(r * 2), borderRadius: '50%', background: b.color, color: '#fff' } }, Object.assign(icon('play', true), {})), el('span', { text: b.title })))
        const s = box.querySelector('svg')
        s.style.width = s.style.height = px(r)
      }
      cover()
      item.media = { pause: cover, toggle: start, begin: () => undefined }
      return box
    },
    audio(item, b) {
      const a = new view.Audio(), src = file(b.assetId), d = b.h * 0.64, time = el('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': `Place in ${b.title || 'the sound'}`, style: { accentColor: b.color, height: px(b.h * 0.2) } })
      const knob = el('button', { type: 'button', 'aria-label': `Play ${b.title || 'sound'}`, disabled: !src, style: { width: px(d), height: px(d), background: b.color } }, icon('play', true))
      a.preload = 'metadata'
      if (src) a.src = src
      a.loop = !!b.loop
      const toggle = () => (a.paused ? a.play().catch(() => undefined) : a.pause()), look = () => { knob.replaceChildren(icon(a.paused ? 'play' : 'pause', a.paused)); knob.setAttribute('aria-label', `${a.paused ? 'Play' : 'Pause'} ${b.title || 'sound'}`) }
      for (const k of ['play', 'pause', 'ended']) a.addEventListener(k, look)
      a.addEventListener('ended', () => done(item))
      a.addEventListener('timeupdate', () => { if (a.duration > 0) { time.value = (a.currentTime / a.duration) * 1000; time.setAttribute('aria-valuetext', `${clockOf(a.currentTime)} of ${clockOf(a.duration)}`) } })
      time.addEventListener('input', () => { if (a.duration > 0) a.currentTime = (time.value / 1000) * a.duration })
      knob.addEventListener('click', toggle)
      item.media = { pause: () => a.pause(), toggle, begin: () => { if (b.auto) a.play().catch(() => undefined) } }
      return el('div', { class: 'sound', role: 'group', 'aria-label': b.title || 'Sound', style: { background: b.fill, color: b.ink, borderRadius: px(b.radius ?? 0), fontSize: px(b.h * 0.24) } }, knob, el('span', {}, el('b', { text: b.title }), time))
    },
  }
  /** A film or sound that ended, or a question that was answered. */
  function done(item) { tell('done', { page: item.n.page.id, id: item.l.id }); did(item) }

  const first = Math.max(0, run.findIndex((p) => p.id === opts.start))
  const handle = {
    go(id) { const i = run.findIndex((p) => p.id === id); if (i >= 0) go(i); else if (pages.get(id)?.popup) popup(id) },
    state: () => ({ page: node?.page.id, at, of: run.length, over: overs.at(-1)?.id ?? null, shown: node ? [...node.layers.values()].filter((i) => i.shown).map((i) => i.l.id) : [] }),
    destroy() { gone = true; view.clearTimeout(hold); for (const n of nodes.values()) rest(n); sound?.el.pause(); closeAll(); for (const f of off.splice(0)) f(); shadow.replaceChildren() },
  }
  tell('start')
  turn(run[first], first, 1)
  if (opts.start && pages.get(opts.start)?.popup) popup(opts.start)
  return handle
}

const LABELS = { next: 'Next page', prev: 'Previous page', first: 'First page', back: 'Back', restart: 'Start again', url: 'Open link', popup: 'Open', close: 'Close', zoom: 'Enlarge', sound: 'Play sound', video: 'Play video', tip: 'More information' }
