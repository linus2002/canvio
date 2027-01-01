/* Starts the player on a published page. It follows the player in the same file, so `play` is there already. */

const $ = (id) => document.getElementById(id)
const begin = JSON.parse($('boot').textContent)
async function ask(path, o = {}) {
  let r
  try { r = await fetch(`/api/workspace/play/${begin.slug}${path}`, { method: o.method ?? 'POST', keepalive: o.keepalive, headers: { 'x-canvio': '1', ...(o.raw ? {} : { 'Content-Type': 'application/json' }), ...(o.pass ? { 'x-pass': o.pass } : {}), ...o.headers }, body: o.raw ?? JSON.stringify(o.body ?? {}) }) } catch { throw new Error('There is no connection. Check it, then try again.') }
  const said = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(said.error ?? 'Something went wrong. Try again.')
  return said
}

function start(b) {
  const place = `canvio-play:${b.slug}`, send = (path, body, o) => ask(path, { body, pass: b.pass, ...o })
  const keep = { read: () => JSON.parse(localStorage.getItem(place) ?? 'null'), write: (v) => localStorage.setItem(place, JSON.stringify(v)) }

  // What people open and press is counted in small parcels, and never holds anything up.
  let visit = null, going = null, views = {}, clicks = {}, ended = false, news = false
  const flush = (last) => {
    if (!b.counts || !news || (going && !last)) return
    const body = { visit, views, clicks, ended, screen: Math.min(innerWidth, innerHeight) < 600 ? 'phone' : innerWidth < 1100 ? 'tablet' : 'computer' }
    views = {}; clicks = {}; news = false
    going = send('/visit', body, { keepalive: last }).then((r) => { visit = r.visit ?? visit }, () => undefined).finally(() => { going = null })
  }
  const on = (kind, d) => {
    if (kind === 'view') views[d.page] = (views[d.page] ?? 0) + 1
    else if (kind === 'click') clicks[d.id] = (clicks[d.id] ?? 0) + 1
    else if (kind === 'end' || kind === 'finish') ended = true
    else return
    news = true
  }
  setInterval(flush, 4000)
  setTimeout(flush, 300)
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true) })
  addEventListener('pagehide', () => flush(true))

  const until = b.keepDays ? ` They are deleted after ${b.keepDays === 365 ? 'a year' : `${b.keepDays} days`}.` : ''
  play($('play'), b.show, {
    files: b.files, wide: true, keep, on,
    collect: b.collect ? { notice: b.notice, line: `Your answers go to the maker of this page.${until}`, agree: b.agree } : null,
    closed: b.closed,
    send: async (answers) => { flush(); await going; return send('/answers', { ...answers, visit, version: b.version }) },
    upload: b.collect ? (question, file) => ask(`/files/${question}`, { method: 'PUT', raw: file, pass: b.pass, headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-name': encodeURIComponent(file.name) } }) : null,
  })
}

if (!begin.locked) start(begin)
else {
  const word = $('word'), bad = $('bad'), go = $('go')
  word.focus()
  $('ask').addEventListener('submit', async (e) => {
    e.preventDefault()
    go.disabled = true; bad.hidden = true
    try {
      const b = await ask('/open', { body: { password: word.value } })
      document.title = b.title || document.title
      $('door').remove()
      $('play').hidden = false
      start(b)
    } catch (x) { bad.textContent = x.message; bad.hidden = false; go.disabled = false; word.select() }
  })
}
