/* The player of a recorded video. It goes by the same name as the player of interactive projects, so visitor.js starts
   either of them. The controls are the browser's own: they work with a keyboard, a screen reader and on a phone. */

// oxlint-disable-next-line no-unused-vars
function play(box, show, o) {
  const f = show.film, el = (tag, set = {}, ...inside) => { const e = Object.assign(document.createElement(tag), set); e.append(...inside); return e }
  const clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(Math.floor(s % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}` }
  // Inside another website only the video is shown.
  const inside = window.self !== window.top, url = o.files[f.video]
  const v = el('video', { controls: true, playsInline: true, preload: 'metadata', poster: (f.poster && o.files[f.poster]) || '', src: url, width: f.w, height: f.h })
  v.setAttribute('aria-label', show.title || 'Video')
  if (!f.download) v.setAttribute('controlslist', 'nodownload')
  if (f.words.length) {
    const t = v.addTextTrack('subtitles', 'Subtitles')
    for (const w of f.words) t.addCue(new VTTCue(w.start, w.end, w.text))
    t.mode = 'showing'
  }
  const wrong = el('p', { className: 'bad', hidden: true, textContent: 'This video cannot be played here. Reload the page, or try another browser.' })
  wrong.setAttribute('role', 'alert')
  v.addEventListener('error', () => { wrong.hidden = false })

  // How far people watched, each part once a visit. Jumping to the end is not watching it.
  const marks = [['quarter', 0.25], ['half', 0.5], ['most', 0.75], ['end', 0.97]], told = new Set()
  let seen = 0, last = 0
  const tell = (id) => { if (!told.has(id)) { told.add(id); o.on('view', { page: id }); if (id === 'end') o.on('end', {}) } }
  v.addEventListener('playing', () => tell('start'))
  v.addEventListener('timeupdate', () => {
    const d = v.currentTime - last
    last = v.currentTime
    if (d > 0 && d < 2.5) seen += d
    for (const [id, share] of marks) if (seen >= (v.duration || f.seconds) * (share - 0.02) && v.currentTime >= (v.duration || f.seconds) * (share - 0.02)) tell(id)
  })

  box.className = inside ? 'film in' : 'film'
  const stage = el('div', { className: 'stage' }, v)
  stage.style.setProperty('--shape', f.w / f.h)
  box.append(stage, wrong)
  if (inside) return
  const speed = el('select', {}, ...[0.5, 0.75, 1, 1.25, 1.5, 2].map((x) => el('option', { value: x, textContent: x === 1 ? 'Normal' : `${x}×`, selected: x === 1 })))
  speed.addEventListener('change', () => { v.playbackRate = Number(speed.value) })
  const info = el('div', { className: 'info' }, el('h1', { textContent: show.title || 'Video' }), el('div', { className: 'tools' }, el('label', {}, 'Speed ', speed), ...(f.download ? [el('a', { href: `${url}${url.includes('?') ? '&' : '?'}save`, download: '', textContent: 'Download' })] : [])))
  if (f.about) info.append(el('p', { className: 'about', textContent: f.about }))
  if (f.parts.length > 1) {
    const list = el('ol', {}, ...f.parts.map((p) => { const b = el('button', { type: 'button' }, el('span', { textContent: clock(p.at) }), p.name); b.addEventListener('click', () => { v.currentTime = p.at + 0.02; void v.play().catch(() => undefined) }); return el('li', {}, b) }))
    v.addEventListener('timeupdate', () => { const at = f.parts.findLastIndex((p) => p.at <= v.currentTime + 0.01); [...list.children].forEach((li, i) => { if (i === at) li.firstChild.setAttribute('aria-current', 'true'); else li.firstChild.removeAttribute('aria-current') }) })
    info.append(el('h2', { textContent: 'In this video' }), list)
  }
  box.append(info)
}
