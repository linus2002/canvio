import { check, download, drag, equal, media, newDesign, until, upload } from '../helpers.mjs'
import { serveLiveModules } from '../live.mjs'

const near = (a, b, e = 0.12) => Math.abs(a - b) <= e
const doc = (page) => page.evaluate(async () => { const { useVideo } = await __mod('/src/features/video/store.ts'); const { doc, status, selected } = useVideo.getState(); return { ...doc, status, selected } })
const seek = (page, t) => page.evaluate(async (t) => { const { getPlayer } = await __mod('/src/features/video/store.ts'); getPlayer().seek(t) }, t)
const pixel = (page, fx, fy) => page.evaluate(([fx, fy]) => { const c = document.querySelector('canvas[aria-label="Video preview"]'); return [...c.getContext('2d').getImageData(c.width * fx, c.height * fy, 1, 1).data].slice(0, 3) }, [fx, fy])
const like = (a, b, e = 24) => a.every((v, i) => Math.abs(v - b[i]) <= e)
const centre = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, ...{ w: b.width, h: b.height } } }
const tab = (page, name) => page.getByRole('radio', { name, exact: true }).click()
const item = (page, id) => page.locator(`[data-id="${id}"]`)
/** Replaces the open video with a known one. */
const load = (page, d) => page.evaluate(async (d) => { const { change } = await __mod('/src/features/video/store.ts'); const { normalize } = await __mod('/src/features/video/rows.ts'); change(normalize(d), null) }, d)
const PURPLE = [113, 0, 214], LEMON = [255, 216, 77], BLUE = [51, 119, 204]
const card = (id, color, out, extra = {}) => ({ id, kind: 'color', color, name: 'Card', in: 0, out, sourceDuration: out, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...extra })

/** Opens an exported file with the browser's player and a decoder that had no part in making it. */
const inspect = (page, data, mime, times = []) => page.evaluate(async ([b64, mime, times]) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), blob = new Blob([bytes], { type: mime })
  const v = document.createElement('video')
  v.muted = true
  v.src = URL.createObjectURL(blob)
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('the exported file does not play')) })
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })
  c.width = v.videoWidth
  c.height = v.videoHeight
  const pixels = []
  for (const [t, x, y] of times) {
    // 'seeked' can come before the new picture is there, so wait until that frame is really shown.
    const shown = new Promise((ok) => v.requestVideoFrameCallback(ok))
    await new Promise((ok) => { v.onseeked = ok; v.currentTime = t })
    await Promise.race([shown, new Promise((ok) => setTimeout(ok, 1500))])
    g.drawImage(v, 0, 0)
    pixels.push([...g.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data].slice(0, 3))
  }
  // The address the app itself uses, so the library is not loaded a second time.
  const mb = await import(/"([^"]*mediabunny[^"]*)"/.exec(await (await fetch('/src/editor/export/movie.ts')).text())[1])
  let fps
  { const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) }); fps = (await (await input.getPrimaryVideoTrack()).computePacketStats()).averagePacketRate; input.dispose() }
  let sound = null
  try {
    const a = (await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer.slice(0))).getChannelData(0)
    // Loudness and pitch for every quarter second.
    sound = Array.from({ length: Math.floor(a.length / 12000) }, (_, i) => { const s = a.subarray(i * 12000, (i + 1) * 12000); let e = 0, z = 0; for (let k = 1; k < s.length; k++) { e += s[k] ** 2; if (s[k - 1] < 0 && s[k] >= 0) z++ } return [Math.sqrt(e / s.length), z * 4] })
  } catch { /* No sound track. */ }
  return { w: v.videoWidth, h: v.videoHeight, d: v.duration, fps, pixels, sound }
}, [data.toString('base64'), mime, times])

const exportAs = async (page, { format, size, fps, quality }) => {
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await page.getByRole('radio', { name: format }).click()
  await page.getByLabel('Resolution').selectOption(String(size))
  await page.getByRole('radio', { name: String(fps), exact: true }).click()
  if (quality) await page.getByRole('radio', { name: quality }).click()
  const f = await download(page, () => page.getByRole('button', { name: `Download ${format}` }).click())
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  return f
}

export default async function ({ page }, step) {
  await serveLiveModules(page)
  let f
  const shot = (name) => process.env.E2E_SHOTS && page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` })

  await step('import a video, picture and sound, and place them', async () => {
    await newDesign(page, 'Landscape video').catch(() => newDesign(page, 'TikTok video'))
    f = await media(page)
    await upload(page, [f['clip.mp4'], f['photo.png'], f['tone.wav']])
    await page.getByRole('button', { name: 'Add clip.mp4' }).click()
    await page.getByRole('button', { name: 'Add photo.png' }).click()
    await seek(page, 0)
    await tab(page, 'On top')
    await page.getByRole('button', { name: 'Add clip.mp4' }).click()
    await page.getByRole('button', { name: 'Add tone.wav' }).click()
    const d = await until(async () => { const d = await doc(page); return d.audio.length === 1 && d.overlays.length === 1 && d }, 'an overlay video and sound')
    equal([d.clips.map((c) => c.kind), d.overlays[0].kind], [['video', 'image'], 'video'], 'kinds')
    check(d.tracks.find((t) => t.id === d.overlays[0].track).kind === 'video' && d.tracks.find((t) => t.id === d.audio[0].track).kind === 'audio', 'items sit on tracks of their kind')
  })

  await step('titles, lower thirds, typed text, shapes and stickers', async () => {
    await seek(page, 0)
    await tab(page, 'Text')
    for (const n of ['title', 'name and role', 'typewriter']) await page.getByRole('button', { name: `Add ${n}`, exact: true }).click()
    await tab(page, 'Elements')
    await page.getByRole('button', { name: 'Add Star', exact: true }).click()
    await page.getByPlaceholder('Search shapes and stickers').fill('smiley')
    await page.getByRole('button', { name: 'Add Smiley' }).click()
    const { overlays } = await doc(page)
    equal(overlays.map((o) => o.kind), ['video', 'text', 'text', 'text', 'shape', 'image'], 'overlay kinds')
    check(overlays[2].role === 'lower-third' && overlays[3].effect === 'typewriter' && overlays[4].shape === 'star' && overlays[5].art === 'st-smile', JSON.stringify(overlays.slice(2)))
    for (const a of overlays) for (const b of overlays) check(a === b || a.track !== b.track || a.end <= b.start + 0.01 || b.end <= a.start + 0.01, `${a.name ?? a.text} and ${b.name ?? b.text} overlap on one track`)
    await shot('studio-full')
  })

  await step('subtitles from an .srt file', async () => {
    await tab(page, 'Text')
    await page.getByRole('radiogroup', { name: 'Kind of text' }).getByRole('radio', { name: 'Subtitles' }).click()
    await page.getByTestId('subtitle-input').setInputFiles({ name: 'talk.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:00,500 --> 00:00:01,500\nFirst line\n\n2\n00:00:02,000 --> 00:00:03,000\nSecond line\n\n3\n00:09:00,000 --> 00:09:02,000\nToo late\n') })
    const subs = await until(async () => { const s = (await doc(page)).overlays.filter((o) => o.role === 'subtitle'); return s.length === 2 && s }, 'two subtitles inside the video')
    equal(subs.map((o) => [o.start, o.end, o.text]), [[0.5, 1.5, 'First line'], [2, 3, 'Second line']], 'cues')
    await item(page, subs[0].id).click()
    await page.getByRole('slider', { name: 'Size' }).fill('70')
    await page.getByRole('button', { name: 'Use this look for all subtitles' }).click()
    equal((await doc(page)).overlays.filter((o) => o.role === 'subtitle').map((o) => o.fontSize), [70, 70], 'subtitle sizes')
  })

  await step('add, rename, mute, hide, lock, move and delete tracks', async () => {
    await load(page, { background: '#000000', clips: [card('c', '#7100d6', 6)], audio: [], overlays: [{ id: 's', kind: 'shape', shape: 'square', color: '#ffd84d', start: 0, end: 4, x: 0.5, y: 0.5, width: 0.4, ratio: 1, opacity: 1, effect: 'none' }] })
    await seek(page, 2)
    check(like(await pixel(page, 0.5, 0.5), LEMON), `the shape shows, ${await pixel(page, 0.5, 0.5)}`)
    await page.getByRole('button', { name: 'Track', exact: true }).click()
    await page.getByRole('menuitem', { name: /^Image track/ }).click()
    await page.getByRole('button', { name: 'Options for Image 1' }).click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Photos')
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    await page.getByRole('button', { name: 'Hide Overlay 1' }).click()
    check(like(await pixel(page, 0.5, 0.5), PURPLE), 'a hidden track is not drawn')
    await page.getByRole('button', { name: 'Show Overlay 1' }).click()
    await page.getByRole('button', { name: 'Options for Overlay 1' }).click()
    await page.getByRole('menuitem', { name: 'Lock' }).click()
    await item(page, 's').click({ force: true })
    await page.keyboard.press('Delete')
    check((await doc(page)).overlays.length === 1, 'locked items cannot be deleted')
    const b = await centre(item(page, 's'))
    await drag(page, b, { x: b.x + 90, y: b.y })
    equal((await doc(page)).overlays[0].start, 0, 'locked items cannot be moved')
    await page.getByRole('button', { name: 'Unlock Overlay 1' }).click()
    const names = async () => (await doc(page)).tracks.filter((t) => t.kind !== 'audio').map((t) => t.name)
    const before = await names()
    await page.getByRole('button', { name: 'Options for Photos' }).click()
    await page.getByRole('menuitem', { name: 'Move down' }).click()
    const after = await names()
    equal(after.indexOf('Photos'), before.indexOf('Photos') - 1, 'the track moved back')
    await page.getByRole('button', { name: 'Options for Photos' }).click()
    await page.getByRole('menuitem', { name: 'Delete track' }).click()
    check(!(await names()).includes('Photos'), 'deleted')
    await page.keyboard.press('Control+z')
    check((await names()).includes('Photos'), 'undo brings the track back')
  })

  await step('drag items along, between tracks, and on and off the main track', async () => {
    const assetId = await page.evaluate(async () => { const { useLibrary } = await __mod('/src/stores/library.ts'); return useLibrary.getState().assets.find((a) => a.name === 'photo.png').id })
    const pic = (id, start, track) => ({ id, kind: 'image', assetId, start, end: start + 2, x: 0.5, y: 0.5, width: 0.4, opacity: 1, effect: 'none', track, name: id })
    await load(page, { background: '#000000', clips: [card('c', '#7100d6', 3), card('e', '#ffd84d', 3)], audio: [], overlays: [pic('p', 0, 'A'), pic('q', 0, 'B')], tracks: [{ id: 'A', kind: 'image', name: 'Low' }, { id: 'B', kind: 'overlay', name: 'High' }, { id: 'T', kind: 'text', name: 'Words' }] })
    await seek(page, 5.5)
    const row = (id) => page.locator(`[data-track="${id}"]`)
    let p = await centre(item(page, 'p'))
    // 178 pixels is a little short of 3 seconds, where the clips meet, so it snaps there.
    await drag(page, p, { x: p.x + 178, y: p.y })
    let o = (await doc(page)).overlays[0]
    equal([o.start, o.end, o.track], [3, 5, 'A'], 'snapped to the join')
    p = await centre(item(page, 'p'))
    await drag(page, p, { x: p.x, y: (await centre(row('B'))).y })
    equal((await doc(page)).overlays.find((x) => x.id === 'p').track, 'B', 'moved up a track')
    p = await centre(item(page, 'p'))
    await drag(page, p, { x: p.x, y: (await centre(row('T'))).y })
    equal((await doc(page)).overlays.find((x) => x.id === 'p').track, 'B', 'a text track does not take pictures')
    p = await centre(item(page, 'p'))
    await drag(page, p, { x: p.x - 178, y: p.y })
    o = (await doc(page)).overlays
    check(o.find((x) => x.id === 'p').track !== o.find((x) => x.id === 'q').track && o.find((x) => x.id === 'p').start === 0, `two items never share a place ${JSON.stringify(o)}`)
    p = await centre(item(page, 'q'))
    await drag(page, p, { x: p.x + 10, y: (await centre(row('main'))).y })
    equal((await doc(page)).clips.map((c) => c.id), ['q', 'c', 'e'], 'joined the main track')
    p = await centre(item(page, 'q'))
    await drag(page, p, { x: p.x + 30, y: (await centre(row('B'))).y })
    let d = await doc(page)
    check(d.clips.length === 2 && d.overlays.find((x) => x.id === 'q').track === 'B', 'left the main track')
    await page.keyboard.press('Control+z')
    equal((await doc(page)).clips.length, 3, 'one undo step')
  })

  await step('move, scale, stretch and turn on the preview', async () => {
    await load(page, { background: '#000000', clips: [card('c', '#7100d6', 4)], audio: [], overlays: [{ id: 's', kind: 'shape', shape: 'square', color: '#ffd84d', start: 0, end: 4, x: 0.5, y: 0.5, width: 0.3, ratio: 1, opacity: 1, effect: 'none' }] })
    await seek(page, 1)
    const get = async () => (await doc(page)).overlays[0], box = page.locator('[data-overlay="s"]'), grip = (n) => box.locator(`[data-grip="${n}"]`)
    const frame = await page.locator('[data-frame]').boundingBox()
    let c = await centre(box)
    await drag(page, c, { x: c.x - frame.width * 0.2, y: c.y + frame.height * 0.1 })
    let s = await get()
    check(near(s.x, 0.3, 0.02) && near(s.y, 0.6, 0.02), `moved to ${s.x}, ${s.y}`)
    check(like(await pixel(page, s.x, s.y), LEMON), 'drawn where it was dropped')
    c = await centre(box)
    let g = await centre(grip('corner-3'))
    await drag(page, g, { x: c.x + (g.x - c.x) * 1.5, y: c.y + (g.y - c.y) * 1.5 })
    s = await get()
    check(near(s.width, 0.45, 0.02) && near(s.ratio, 1, 0.01), `scaled to ${s.width}`)
    g = await centre(grip('e'))
    c = await centre(box)
    await drag(page, g, { x: c.x + (g.x - c.x) / 2, y: g.y })
    s = await get()
    check(near(s.width, 0.225, 0.02) && near(s.ratio, 2, 0.1), `narrower, same height ${s.width} ${s.ratio}`)
    c = await centre(box)
    await drag(page, await centre(grip('rotate')), { x: c.x + 100, y: c.y })
    equal((await get()).angle, 90, 'angle')
    for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z')
    equal([(await get()).x, (await get()).width], [0.5, 0.3], 'four undo steps')
  })

  await step('crop, zoom, flip, speed, fades and transitions change the picture', async () => {
    const assets = await page.evaluate(async () => { const { useLibrary } = await __mod('/src/stores/library.ts'); return Object.fromEntries(useLibrary.getState().assets.map((a) => [a.name, a.id])) })
    const film = { id: 'v', kind: 'video', assetId: assets['clip.mp4'], name: 'clip.mp4', in: 0, out: 3, sourceDuration: 3, volume: 1, fit: 'contain', transition: { kind: 'none', duration: 0.6 } }
    await load(page, { background: '#000000', clips: [film], audio: [], overlays: [] })
    await item(page, 'v').click()
    await page.getByLabel('Speed').selectOption('2')
    check(near((await page.getByTestId('time').textContent()).split('/ 0:')[1] * 1, 1.5, 0.05), 'twice the speed takes half the time')
    await page.getByText('Fades', { exact: true }).click()
    await page.getByRole('slider', { name: 'Fade in' }).fill('0.5')
    await page.getByText('Size and position', { exact: true }).click()
    await page.getByRole('button', { name: 'Flip horizontally' }).click()
    await page.getByRole('slider', { name: 'Zoom' }).fill('1.5')
    await page.getByText('Crop', { exact: true }).click()
    await page.getByRole('slider', { name: 'Crop top' }).fill('0.25')
    await shot('studio-clip')
    const { clips: [c] } = await doc(page)
    check(c.speed === 2 && c.flipX && c.zoom === 1.5 && c.fadeIn === 0.5 && c.crop.top === 0.25, JSON.stringify(c))
    await page.getByRole('checkbox', { name: 'Mute' }).or(page.getByRole('switch', { name: 'Mute' })).first().focus()
    await page.keyboard.press('Space')
    check((await doc(page)).clips[0].muted, 'muted')
    // A plain picture shows the exact effect of each setting.
    const still = (extra) => ({ background: '#000000', overlays: [], audio: [], clips: [{ id: 'p', kind: 'image', assetId: assets['photo.png'], name: 'p', in: 0, out: 4, sourceDuration: 4, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...extra }] })
    await load(page, still({}))
    await seek(page, 2)
    await until(async () => like(await pixel(page, 0.02, 0.5), BLUE), 'the photo fills the frame')
    await load(page, still({ offsetX: 0.5 }))
    // The preview redraws a moment after each change.
    await until(async () => like(await pixel(page, 0.2, 0.5), [0, 0, 0]) && like(await pixel(page, 0.98, 0.05), BLUE), 'moved across')
    await load(page, still({ fadeIn: 4 }))
    await until(async () => like(await pixel(page, 0.02, 0.5), BLUE.map((v) => v / 2), 8), 'half way through a fade')
    // The photo has a yellow disc in the middle. Cropping most of the left side moves it to the edge.
    await load(page, still({ crop: { left: 0.5, top: 0.4, right: 0, bottom: 0.4 }, fit: 'cover' }))
    await until(async () => like(await pixel(page, 0.02, 0.5), [255, 204, 51]) && like(await pixel(page, 0.98, 0.5), BLUE), 'cropped')
    await load(page, still({ crop: { left: 0.5, top: 0.4, right: 0, bottom: 0.4 }, flipX: true }))
    await until(async () => like(await pixel(page, 0.98, 0.5), [255, 204, 51]), 'flipped')
    const join = async (kind) => { await load(page, { background: '#000000', overlays: [], audio: [], clips: [card('a', '#7100d6', 3), card('b', '#ffd84d', 3, { transition: { kind, duration: 1 } })] }); await seek(page, 2.5); return Promise.all([pixel(page, 0.1, 0.5), pixel(page, 0.9, 0.5)]) }
    const [dip] = await join('dip')
    check(like(dip, [0, 0, 0], 12), `Fade goes through black ${dip}`)
    const [mix] = await join('fade')
    check(like(mix, PURPLE.map((v, i) => (v + LEMON[i]) / 2), 12), `Dissolve mixes ${mix}`)
    const [l, r] = await join('wipe')
    check(like(l, LEMON) && like(r, PURPLE), `Wipe ${l} ${r}`)
    const [sl, sr] = await join('slide')
    check(like(sl, PURPLE) && like(sr, LEMON), `Slide ${sl} ${sr}`)
  })

  await step('videos made before tracks open unchanged', async () => {
    const url = page.url()
    const id = await page.evaluate(async () => {
      const { createDesign } = await __mod('/src/stores/library.ts')
      const text = (id, t, start, end) => ({ id, kind: 'text', text: t, fontFamily: 'Poppins', fontWeight: 700, fontSize: 90, color: '#ffffff', start, end, x: 0.5, y: 0.5, width: 0.8, opacity: 1, effect: 'fade' })
      const d = await createDesign({ title: 'Old one', categoryId: 'video-square', width: 1080, height: 1080, kind: 'video', video: { background: '#101814', clips: [{ id: 'c', kind: 'color', color: '#7100d6', name: 'Card', in: 0, out: 4, sourceDuration: 4, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 } }], overlays: [text('1', 'One', 0, 3), text('2', 'Two', 1, 4)], audio: [] } })
      return d.id
    })
    await page.goto(new URL(`/video/${id}`, url).href)
    const d = await until(async () => { const d = await doc(page); return d.clips.length && d }, 'the old video opens')
    equal([d.status, d.overlays.map((o) => o.text), d.overlays[0].track !== d.overlays[1].track], ['saved', ['One', 'Two'], true], 'old document')
    await page.goto(url)
    await until(async () => (await doc(page)).clips.length, 'back in the studio')
  })

  await step('pages of other designs become clips', async () => {
    await page.evaluate(async () => {
      const { createDesign, blankPage } = await __mod('/src/stores/library.ts')
      await createDesign({ title: 'My slides', categoryId: 'presentation', width: 1920, height: 1080, pages: [{ ...blankPage(1), background: { type: 'color', color: '#ff4fcb' } }, { ...blankPage(2), background: { type: 'color', color: '#ffd84d' } }] })
    })
    await load(page, { background: '#000000', clips: [], overlays: [], audio: [] })
    await tab(page, 'Media')
    await tab(page, 'Main track')
    await page.getByRole('button', { name: 'My designs' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'My slides' }).click()
    await page.getByRole('button', { name: 'Add all 2 pages' }).click()
    await until(async () => (await doc(page)).clips.length === 2, 'two clips')
    await seek(page, 5)
    await until(async () => like(await pixel(page, 0.5, 0.5), LEMON), 'the second page is drawn')
  })

  await step('MP4 matches the timeline in picture, length, speed and sound, while the page stays quick', async () => {
    const assets = await page.evaluate(async () => { const { useLibrary } = await __mod('/src/stores/library.ts'); return Object.fromEntries(useLibrary.getState().assets.map((a) => [a.name, a.id])) })
    const base = { kind: 'video', assetId: assets['clip.mp4'], name: 'clip.mp4', in: 0, out: 3, sourceDuration: 3, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 } }
    await load(page, {
      background: '#000000',
      clips: [{ ...base, id: 'v', speed: 2 }, card('p', '#7100d6', 2), { ...base, id: 'w', out: 2, muted: true }, card('q', '#7100d6', 2.5, { transition: { kind: 'dip', duration: 1 } })],
      overlays: [
        { id: 'o', kind: 'video', assetId: assets['clip.mp4'], name: 'clip.mp4', in: 1, sourceDuration: 3, volume: 0, start: 2, end: 3, x: 0.5, y: 0.25, width: 0.5, opacity: 1, effect: 'none' },
        { id: 's', kind: 'shape', shape: 'square', color: '#ffd84d', start: 1.5, end: 3.5, x: 0.5, y: 0.75, width: 0.3, ratio: 0.5, opacity: 1, effect: 'none' },
        { id: 't', kind: 'text', text: 'WWWW', fontFamily: 'Archivo Black', fontWeight: 400, fontSize: 200, color: '#ffffff', background: '#ff4fcb', start: 5.6, end: 7, x: 0.5, y: 0.5, width: 0.9, opacity: 1, effect: 'typewriter' },
      ],
      audio: [{ id: 'a', assetId: assets['tone.wav'], name: 'tone.wav', start: 2, in: 0, out: 1.5, sourceDuration: 2, volume: 1, fadeOut: 1 }],
    })
    // Watches for pauses in drawing the page while the export runs.
    await page.evaluate(() => { window.__gap = 0; let last = performance.now(); const tick = (n) => { window.__gap = Math.max(window.__gap, n - last); last = n; window.__raf = requestAnimationFrame(tick) }; window.__raf = requestAnimationFrame(tick) })
    const f = await exportAs(page, { format: 'MP4', size: 480, fps: 30 })
    const gap = await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__gap })
    const total = 1.5 + 2 + 2 - 1 + 2.5
    const r = await inspect(page, f.data, 'video/mp4', [[0.75, 0.9, 0.1], [2.5, 0.05, 0.5], [2.5, 0.5, 0.75], [2.5, 0.3, 0.25], [5, 0.1, 0.1], [6.9, 0.05, 0.95]])
    check(Math.min(r.w, r.h) === 480 && near(r.d, total, 0.1), `size and length ${r.w}×${r.h}, ${r.d} s for ${total}`)
    check(near(r.fps, 30, 0.5), `frame rate ${r.fps}`)
    check(like(r.pixels[1], PURPLE) && like(r.pixels[2], LEMON) && like(r.pixels[4], [0, 0, 0]) && like(r.pixels[5], PURPLE), `colours ${JSON.stringify(r.pixels)}`)
    // The test clip turns its hue 100 degrees a second, so its colour tells which moment is on screen.
    const hue = ([R, G, B]) => { const M = Math.max(R, G, B), m = Math.min(R, G, B), d = M - m; const h = M === R ? ((G - B) / d) % 6 : M === G ? (B - R) / d + 2 : (R - G) / d + 4; return (h * 60 + 360) % 360 }
    check(near(hue(r.pixels[0]), 150, 14), `twice as fast shows 1.5 s of the source at 0.75 s: hue ${hue(r.pixels[0])}`)
    check(near(hue(r.pixels[3]), 150, 14), `the overlay shows its own moment: hue ${hue(r.pixels[3])}`)
    const [loud] = r.sound[2]
    check(loud > 0.1 && near(r.sound[2][1], 764, 24), `sped-up sound is loud and higher: ${r.sound[2]}`)
    check(r.sound[9][0] > 0.1 && r.sound[12][0] < r.sound[9][0] * 0.5, `the tone fades out: ${r.sound.slice(8, 14).map((x) => x[0].toFixed(3))}`)
    check(r.sound.slice(16, 26).every((x) => x[0] < 0.004), `muted clips are silent: ${r.sound.slice(15, 26).map((x) => x[0].toFixed(3))}`)
    check(gap < 400, `the page froze for ${Math.round(gap)} ms`)
    // The preview and the file agree, text included.
    await seek(page, 6.8)
    const at = [[0.5, 0.5], [0.5, 0.42], [0.3, 0.5], [0.7, 0.52]], preview = []
    for (const [x, y] of at) preview.push(await pixel(page, x, y))
    const again = await inspect(page, f.data, 'video/mp4', at.map(([x, y]) => [6.8, x, y]))
    check(preview.filter((p, i) => like(p, again.pixels[i], 40)).length >= 3, `preview ${JSON.stringify(preview)}, file ${JSON.stringify(again.pixels)}`)
  })

  await step('the export runs in a worker, and falls back to the page without one', async () => {
    const r = await page.evaluate(async () => {
      const { exportVideo } = await window.__mod('/src/features/video/exportVideo.ts'), { useVideo } = await window.__mod('/src/features/video/store.ts')
      const { doc } = useVideo.getState(), made = [], Real = window.Worker, Decoder = window.VideoDecoder
      window.Worker = class extends Real { constructor(...a) { super(...a); made.push(String(a[0])) } }
      const go = () => exportVideo({ doc, width: 480, height: 270, fps: 10, format: 'mp4', quality: 'good', signal: new AbortController().signal, onProgress: () => {} })
      try {
        await go()
        // No worker and no decoder: every frame then comes from the browser's own player.
        window.Worker = undefined
        window.VideoDecoder = undefined
        const u = new Uint8Array(await (await go()).arrayBuffer())
        let b = ''
        for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode(...u.subarray(i, i + 8192))
        return { made, file: btoa(b) }
      } finally { window.Worker = Real; window.VideoDecoder = Decoder }
    })
    check(r.made.length === 1 && r.made[0].includes('exportWorker'), `workers ${r.made}`)
    const f = await inspect(page, Buffer.from(r.file, 'base64'), 'video/mp4', [[0.7, 0.9, 0.1], [2.5, 0.05, 0.5]])
    check(near(f.d, 7, 0.15) && near(f.pixels[0][1] - f.pixels[0][0], 200, 60) && like(f.pixels[1], PURPLE, 30) && f.sound[2][0] > 0.1, JSON.stringify({ ...f, sound: f.sound?.[2] }))
  })

  await step('settings are remembered, and WebM and quality work', async () => {
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    equal([await page.getByLabel('Resolution').inputValue(), await page.getByRole('radio', { name: 'MP4' }).getAttribute('aria-checked')], ['480', 'true'], 'remembered')
    await page.getByRole('button', { name: 'Close' }).click()
    const small = await exportAs(page, { format: 'WebM', size: 480, fps: 24, quality: 'Small file' })
    const best = await exportAs(page, { format: 'WebM', size: 480, fps: 24, quality: 'Best' })
    check(small.name.endsWith('.webm') && small.data.readUInt32BE(0) === 0x1a45dfa3, small.name)
    check(best.data.length > small.data.length * 1.3, `best ${best.data.length}, small ${small.data.length}`)
    const r = await inspect(page, small.data, 'video/webm', [[2.5, 0.05, 0.5]])
    check(Math.min(r.w, r.h) === 480 && near(r.d, 7, 0.15) && near(r.fps, 24, 0.5) && like(r.pixels[0], PURPLE, 30) && r.sound?.[2][0] > 0.05, JSON.stringify({ ...r, sound: r.sound?.[2] }))
  })

  await step('GIF', async () => {
    const f = await exportAs(page, { format: 'GIF', size: 240, fps: 10, quality: 'Small file' })
    const r = await page.evaluate(async (b64) => {
      const d = new ImageDecoder({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), type: 'image/gif' })
      await d.tracks.ready
      await d.completed
      const n = d.tracks.selectedTrack.frameCount
      let time = 0
      for (let i = 0; i < n; i++) { const { image } = await d.decode({ frameIndex: i }); time += image.duration / 1e6; image.close() }
      const { image } = await d.decode({ frameIndex: 25 })
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), g = c.getContext('2d')
      g.drawImage(image, 0, 0)
      return { n, time, w: c.width, h: c.height, p: [...g.getImageData(8, c.height / 2, 1, 1).data].slice(0, 3) }
    }, f.data.toString('base64'))
    check(r.n === 70 && near(r.time, 7, 0.05) && Math.min(r.w, r.h) === 240 && like(r.p, PURPLE, 30), JSON.stringify(r))
  })

  await step('cancel an export, keep editing during one, and see clear errors', async () => {
    await load(page, { background: '#000000', clips: [card('a', '#7100d6', 40)], overlays: [{ id: 's', kind: 'shape', shape: 'star', color: '#ffd84d', start: 0, end: 40, x: 0.5, y: 0.5, width: 0.4, ratio: 1, opacity: 1, effect: 'none', loop: 'spin' }], audio: [] })
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await page.getByRole('radio', { name: 'MP4' }).click()
    await page.getByLabel('Resolution').selectOption('1080')
    await page.getByRole('button', { name: 'Download MP4' }).click()
    await until(async () => Number(await page.getByRole('progressbar').getAttribute('aria-valuenow')) >= 1, 'progress moves', 30000)
    await shot('studio-exporting')
    await page.getByRole('button', { name: 'Keep editing' }).click()
    await item(page, 's').click()
    await page.getByRole('slider', { name: 'Across' }).fill('0.3')
    equal((await doc(page)).overlays[0].x, 0.3, 'edited during the export')
    await page.getByRole('button', { name: /^Exporting/ }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByText('Export cancelled').waitFor()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await load(page, { background: '#000000', clips: [{ ...card('v', '', 2), kind: 'video', assetId: 'gone', name: 'lost.mp4' }], overlays: [], audio: [] })
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await page.getByRole('button', { name: 'Download MP4' }).click()
    check((await page.getByRole('alert').first().textContent()).includes('lost.mp4 is missing from your uploads'), 'the error names the file')
    await page.getByRole('button', { name: 'Close' }).click()
  })

  await step('outlines, new videos from files, and adding to a saved video', async () => {
    const r = await page.evaluate(async () => {
      const { STARTERS, videoFromAssets } = await __mod('/src/features/video/starters.tsx'), { appendToVideo } = await __mod('/src/features/video/bridge.ts')
      const { useLibrary, loadContent } = await __mod('/src/stores/library.ts')
      const get = (n) => useLibrary.getState().assets.find((a) => a.name === n), paths = []
      for (const s of STARTERS) await s.start((p) => { paths.push(p) })
      const made = useLibrary.getState().designs.slice(0, STARTERS.length)
      const d = await videoFromAssets('From files', [get('clip.mp4'), get('photo.png'), get('tone.wav')])
      await appendToVideo(d.id, [get('photo.png'), get('tone.wav')])
      const { video } = await loadContent(d.id)
      return { starters: STARTERS.length, groups: [...new Set(STARTERS.map((s) => s.group))], paths, covers: made.every((m) => m.thumbnail?.size > 500), size: [d.width, d.height], clips: video.clips.map((c) => c.kind), audio: video.audio.map((a) => a.start), media: useLibrary.getState().designs.find((x) => x.id === d.id).media.length }
    })
    check(r.starters === 6 && r.paths.every((p) => p.startsWith('/video/')) && r.covers && r.groups.length === 3, JSON.stringify(r))
    equal([r.size, r.clips, r.audio.map(Math.round), r.media], [[1920, 1080], ['video', 'image', 'image'], [0, 2], 3], 'videos from files')
    await page.goto(new URL('/studio/video', page.url()).href)
    await page.getByRole('button', { name: 'Channel intro, Titles' }).waitFor()
    const blank = await until(() => page.evaluate(() => { const all = [...document.querySelectorAll('button[aria-label$="Titles"] canvas, button[aria-label$="Promo"] canvas, button[aria-label$="Social"] canvas')]; return all.length === 6 && all.every((c) => new Set(new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)).size > 20) }), 'every outline draws a real frame')
    check(blank, 'previews')
    await page.getByRole('button', { name: 'Channel intro, Titles' }).scrollIntoViewIfNeeded()
    await shot('studio-outlines')
    await page.getByRole('button', { name: 'Channel intro, Titles' }).click()
    await page.waitForURL(/\/video\//)
    await until(async () => (await doc(page)).overlays.length === 4, 'the outline opens in the editor')
  })

  await step('fits a phone', async () => {
    await page.setViewportSize({ width: 375, height: 812 })
    await seek(page, 2)
    await page.waitForTimeout(400)
    await shot('studio-phone')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth)
    check(wide <= 375, `the page is ${wide} wide`)
    const c = await page.locator('canvas[aria-label="Video preview"]').boundingBox()
    check(c.width > 180 && c.height > 100, `preview ${JSON.stringify(c)}`)
  })
}
