import { check, drag, equal, film, near, newDesign, until, upload } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
const doc = (page) => page.evaluate(async (s) => (await __mod(s)).useVideo.getState().doc, S)
const seek = (page, t) => page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
const dot = (page, x, y) => page.evaluate(([x, y]) => { const c = document.querySelector('canvas[aria-label="Video preview"]'); return [...c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data] }, [x, y])
const shows = (page, x, y, rgb, what, by = 45) => until(async () => near(await dot(page, x, y), rgb, by), `${what}: ${rgb}`, 12000)
const add = (page, name) => page.evaluate(async ([s, name]) => { const m = await __mod(s); m.change({ ...m.useVideo.getState().doc, clips: [], overlays: [], audio: [] }, null); m.addMedia([(await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((a) => a.name === name)]) }, [S, name])
const RED = [208, 32, 48], BLUE = [32, 80, 208], DARK = [16, 24, 32]
const made = (page, o = {}) => page.evaluate(async ([s, o]) => {
  const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
  const b = await exportVideo({ doc, width: 640, height: 360, fps: 30, format: 'mp4', quality: 'good', onProgress: () => {}, signal: new AbortController().signal, ...o }), u = new Uint8Array(await b.arrayBuffer())
  let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t)
}, [S, o]).then((b) => Buffer.from(b, 'base64'))

/** A ball that crosses the picture in four seconds while a tone gets louder, and two recordings of the same claps. */
const makeFilms = async (page) => {
  const out = await page.evaluate(async () => {
    const { encodeMp4 } = await __mod('/src/editor/export/movie.ts'), b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
    const sound = (seconds, f) => { const a = new AudioBuffer({ length: 48000 * seconds, sampleRate: 48000, numberOfChannels: 2 }); for (const ch of [0, 1]) a.getChannelData(ch).forEach((_, i, d) => { d[i] = f(i / 48000) }); return a }
    const base = { width: 640, height: 360, fps: 30, quality: 'best', signal: new AbortController().signal, onProgress: () => {} }, plain = (color) => (g) => { g.fillStyle = color; g.fillRect(0, 0, 640, 360) }
    const claps = [0.9, 1.7, 2.1, 3.4, 4.3, 4.6, 5.8, 6.4], room = (t) => claps.reduce((n, c) => n + (t > c && t < c + 0.2 ? Math.exp((c - t) * 30) * Math.sin(t * 4000) : 0), 0)
    const ball = await encodeMp4({ ...base, duration: 4, audio: sound(4, (t) => Math.sin(t * 2500) * t * 0.2), draw: (g, t) => { plain('#2050d0')(g); g.fillStyle = '#d02030'; g.beginPath(); g.arc(80 + t * 120, 180, 50, 0, 7); g.fill() } })
    return { 'ball.mp4': await b64(ball), 'one.mp4': await b64(await encodeMp4({ ...base, duration: 7, audio: sound(7, (t) => room(t) * 0.8), draw: plain('#2050d0') })), 'two.mp4': await b64(await encodeMp4({ ...base, duration: 5, audio: sound(5, (t) => room(t + 1.3) * 0.3), draw: plain('#d02030') })) }
  })
  return Object.entries(out).map(([name, d]) => ({ name, mimeType: 'video/mp4', buffer: Buffer.from(d, 'base64') }))
}

export default async function ({ page }, step) {
  const set = page.getByRole('complementary', { name: /settings/ }), part = (name) => set.locator('summary', { hasText: name }).click()
  const shot = async (name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/video-${name}.png` }) }

  await step('something moves between two places, the same in the file', async () => {
    await newDesign(page, 'Landscape video')
    // Nothing is uploaded first here, so wait until the project has really opened.
    await until(() => page.evaluate(async (s) => { const m = await __mod(s); return !!m.getPlayer() && !!m.useVideo.getState().doc }, S), 'the video editor is open', 20000)
    await page.evaluate(async (s) => { const m = await __mod(s); m.addColorClip('#101820'); m.patchClip(m.useVideo.getState().doc.clips[0].id, { out: 4 }); m.commit(); m.addOverlay({ kind: 'shape', shape: 'square', color: '#d02030', width: 0.1, ratio: 1, x: 0.2, y: 0.5, effect: 'none' }); const o = m.useVideo.getState().doc.overlays[0]; m.patchOverlay(o.id, { start: 0, end: 4 }); m.commit() }, S)
    await seek(page, 0)
    await part('Movement')
    await set.getByRole('button', { name: 'Add a place at the playhead' }).click()
    await seek(page, 2)
    const o = page.locator('[data-overlay]'), r = await o.boundingBox(), f = await page.locator('[data-frame]').boundingBox()
    await drag(page, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: r.x + r.width / 2 + f.width * 0.5, y: r.y + r.height / 2 })
    const d = (await doc(page)).overlays[0]
    check(d.stops.length === 2 && Math.abs(d.stops[1].x - 0.7) < 0.02 && d.stops[1].at === 2 && d.x === 0.2, `two places: ${JSON.stringify(d.stops)}`)
    await set.getByLabel(/How it gets to the place at 2.0/).selectOption({ label: 'Evenly' })
    for (const [t, x] of [[0, 0.2], [1, 0.45], [3, 0.7]]) { await seek(page, t); await shows(page, x, 0.5, RED, `there at ${t}`) }
    await shows(page, 0.2, 0.5, DARK, 'and gone from where it was')
    const file = await made(page)
    const seen = [[1, 0.45], [2.5, 0.7]]
    for (const [t, x] of seen) { const c = (await film(page, file, 'video/mp4', [t], [x, 0.5])).at[0]; check(near(c, RED, 45), `in the file at ${t}: ${c}`) }
    await shot('moving')
  })

  await step('places can be taken along, sized, turned and removed', async () => {
    await seek(page, 2)
    await set.getByRole('slider', { name: 'Size', exact: true }).fill('3')
    await shows(page, 0.58, 0.5, RED, 'three times as large')
    await page.waitForTimeout(450)
    equal((await doc(page)).overlays[0].stops.map((s) => s.size), [1, 3], 'only at the second place')
    const mark = page.locator('[data-stop]').nth(1), m = await mark.boundingBox(), scale = await page.locator('[data-item="overlay"]').first().boundingBox()
    await drag(page, { x: m.x + 5, y: m.y + 5 }, { x: m.x + 5 + scale.width / 4, y: m.y + 5 })
    check(Math.abs((await doc(page)).overlays[0].stops[1].at - 3) < 0.1, 'the second place is a second later')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    check((await doc(page)).overlays[0].stops[1].at === 2, 'undone')
    await page.locator('[data-item="overlay"]').first().click()
    await part('Movement'); await set.getByRole('button', { name: 'Stop moving' }).click()
    const o = (await doc(page)).overlays[0]
    check(!o.stops && o.x > 0.19, `it stays where it was seen: ${o.x}`)
  })

  await step('a film that gets faster shows and sounds right at every moment', async () => {
    await upload(page, await makeFilms(page))
    await until(() => page.evaluate(async () => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.filter((a) => a.type === 'video').length === 3), 'three films', 30000)
    await add(page, 'ball.mp4')
    await part('Speed over time'); await set.getByRole('button', { name: 'Gets faster' }).click()
    const long = (4 * Math.log(3)) / 2, at = (t) => 2 * (Math.exp(t / 2) - 1), x = (t) => (80 + at(t) * 120) / 640
    const clip = await page.evaluate(async (s) => { const { doc } = (await __mod(s)).useVideo.getState(); return (await __mod('/src/features/video/timeline.ts')).duration(doc) }, S)
    check(Math.abs(clip - long) < 0.05, `as long as it should be: ${clip}, not ${long}`)
    for (const t of [0.5, 1.2, 2]) { await seek(page, t); await shows(page, x(t), 0.5, RED, `the ball at ${t}`); await shows(page, x(t) - 0.14, 0.5, BLUE, 'and not behind it') }
    const file = await made(page), got = await film(page, file, 'video/mp4', [0.5], [x(0.5), 0.5])
    for (const t of [0.5, 1.2, 2]) { const c = (await film(page, file, 'video/mp4', [t], [x(t), 0.5])).at[0]; check(near(c, RED, 45), `the ball in the file at ${t}: ${c}`) }
    check(Math.abs(got.duration - long) < 0.1, `the file lasts ${got.duration}`)
    const loud = await page.evaluate(async (b64) => { const u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(u.buffer), d = b.getChannelData(0); return [0.5, 1.2, 2].map((t) => { let n = 0; for (let i = (t - 0.03) * 48000 | 0; i < (t + 0.03) * 48000; i++) n = Math.max(n, Math.abs(d[i])); return n }) }, file.toString('base64'))
    // The tone is as loud as the moment of the film it belongs to.
    for (const [i, t] of [0.5, 1.2, 2].entries()) check(Math.abs(loud[i] - at(t) * 0.2) < 0.05, `the sound at ${t}: ${loud[i].toFixed(3)}, not ${(at(t) * 0.2).toFixed(3)}`)
    await shot('faster')
    await set.getByRole('button', { name: 'One speed for all of it' }).click()
    check(!(await doc(page)).clips[0].ramp, 'even again')
  })

  await step('a mask shows only a shape, hard or soft, or everything around it', async () => {
    await seek(page, 0.05)
    await part('Mask'); await set.getByLabel('Shape', { exact: true }).selectOption({ label: 'Circle' })
    await shows(page, 0.5, 0.2, BLUE, 'inside'); await until(async () => !near(await dot(page, 0.05, 0.9), BLUE, 60), 'nothing outside')
    await set.getByRole('slider', { name: 'Soft edge' }).fill('0.6')
    await until(async () => { const c = await dot(page, 0.5, 0.09); return c[2] > 40 && c[2] < 190 }, 'a soft edge')
    await shows(page, 0.5, 0.5, BLUE, 'the middle stays')
    await set.getByText('Show what is around it').click()
    await shows(page, 0.05, 0.9, BLUE, 'the corner')
    const c = (await film(page, await made(page), 'video/mp4', [0.1], [0.5, 0.5])).at[0]
    check(!near(c, BLUE, 60), `the middle is cut out of the file: ${c}`)
    await shot('mask')
    await set.getByText('Show what is around it').click()
    const soft = (await film(page, await made(page), 'video/mp4', [0.1], [0.5, 0.5])).at[0]
    check(near(soft, BLUE, 45), `the middle of the soft shape is in the file: ${soft}`)
  })

  await step('a second camera is lined up by what both heard', async () => {
    await add(page, 'one.mp4')
    await page.evaluate(async (s) => { const m = await __mod(s), a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === 'two.mp4'); m.getPlayer().seek(0); m.addAssetOverlay(a) }, S)
    await set.getByRole('button', { name: 'Line up by sound' }).click()
    const o = await until(async () => { const o = (await doc(page)).overlays[0]; return o.start > 0.5 && o }, 'moved', 30000)
    check(Math.abs(o.start - 1.3) < 0.02 && Math.abs(o.end - o.start - 5) < 0.1, `it starts at ${o.start}, which should be 1.3`)
  })

  await step('into a corner, and over everything', async () => {
    await seek(page, 3)
    await set.getByRole('button', { name: 'Top right corner' }).click()
    await shows(page, 0.9, 0.12, RED, 'in the corner'); await shows(page, 0.3, 0.7, BLUE, 'the rest stays')
    await set.getByRole('button', { name: 'Fill the picture' }).click()
    await shows(page, 0.02, 0.97, RED, 'everywhere')
  })
}
