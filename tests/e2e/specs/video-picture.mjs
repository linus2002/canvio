import { check, equal, film, near, newDesign, until, upload } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
const doc = (page) => page.evaluate(async (s) => (await __mod(s)).useVideo.getState().doc, S)
const seek = (page, t) => page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
/** A point of the preview, once the player has drawn the frame it was asked for. */
const dot = (page, x, y) => page.evaluate(([x, y]) => { const c = document.querySelector('canvas[aria-label="Video preview"]'); return [...c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data] }, [x, y])
const shows = (page, x, y, rgb, what, by = 40) => until(async () => near(await dot(page, x, y), rgb, by), `${what}: ${rgb}`, 12000).catch(async (e) => {
  e.message += `, but ${await dot(page, x, y)}. ${await page.evaluate(async (s) => (await __mod(s)).getPlayer()?.report() ?? 'no player', S)}`
  throw e
})
const pick = async (page, name) => { const d = page.getByRole('dialog'); await d.getByRole('button', { name: new RegExp(name) }).first().click(); await d.getByRole('button', { name: 'Use', exact: true }).click() }

/** A red ball that crosses a green screen in three seconds, while a tone climbs. */
const makeFilms = async (page) => {
  const out = await page.evaluate(async () => {
    const { encodeMp4 } = await __mod('/src/editor/export/movie.ts'), b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
    const audio = new AudioBuffer({ length: 48000 * 3, sampleRate: 48000, numberOfChannels: 2 })
    // Quiet at first and loud at the end, so the direction can be heard.
    for (const ch of [0, 1]) audio.getChannelData(ch).forEach((_, i, a) => { a[i] = Math.sin(i * 0.05) * 0.5 * (i / a.length) })
    const base = { width: 640, height: 360, fps: 30, duration: 3, quality: 'best', signal: new AbortController().signal, onProgress: () => {} }
    const green = await encodeMp4({ ...base, audio, draw: (g, t) => { g.fillStyle = '#10b040'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#d02030'; g.beginPath(); g.arc(80 + t * 160, 180, 60, 0, 7); g.fill() } })
    const sky = await encodeMp4({ ...base, duration: 1, draw: (g) => { g.fillStyle = '#2050d0'; g.fillRect(0, 0, 640, 360) } })
    return { 'green.mp4': await b64(green), 'sky.mp4': await b64(sky) }
  })
  return Object.entries(out).map(([name, d]) => ({ name, mimeType: 'video/mp4', buffer: Buffer.from(d, 'base64') }))
}

export default async function ({ page }, step) {
  const shot = async (name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/video-${name}.png` }) }
  await step('a film of a ball in front of a green screen', async () => {
    await newDesign(page, 'Landscape video')
    await page.getByRole('radio', { name: 'Media', exact: true }).click()
    await upload(page, await makeFilms(page))
    await until(() => page.evaluate(async () => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.filter((a) => a.type === 'video').length === 2), 'two films', 30000)
    await page.evaluate(async (s) => { const { addMedia } = await __mod(s), a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === 'green.mp4'); addMedia([a]) }, S)
    await seek(page, 0.5)
    await shows(page, 0.25, 0.5, [208, 32, 48], 'the ball on the left'); await shows(page, 0.9, 0.1, [16, 176, 64], 'the screen')
  })

  await step('the preview comes back when the browser drops the film', async () => {
    await page.evaluate(async (s) => { const m = await __mod(s), p = m.getPlayer(); p.media.get(m.useVideo.getState().doc.clips[0].id).src = URL.createObjectURL(new Blob(['not a film'])); p.canvas.getContext('2d').fillRect(0, 0, 9999, 9999) }, S)
    await shows(page, 0.25, 0.5, [208, 32, 48], 'the ball again')
    // Without an address the browser does not even say that something is wrong.
    await page.evaluate(async (s) => { const m = await __mod(s), p = m.getPlayer(), el = p.media.get(m.useVideo.getState().doc.clips[0].id); el.removeAttribute('src'); el.load(); p.seek(0.5) }, S)
    await shows(page, 0.25, 0.5, [208, 32, 48], 'the ball without an address')
  })

  await step('a filter changes the picture, and its strength matters', async () => {
    await page.locator('summary', { hasText: 'Filters and colour' }).click()
    await page.getByLabel('Kind of filter').selectOption({ label: 'Black and white' })
    await page.getByRole('group', { name: 'Clip settings' }).or(page.getByRole('complementary', { name: 'Clip settings' })).locator('button[aria-pressed]').filter({ has: page.locator('canvas') }).first().click()
    const grey = await until(async () => { const c = await dot(page, 0.9, 0.1); return Math.max(...c.slice(0, 3)) - Math.min(...c.slice(0, 3)) < 12 && c }, 'grey')
    check(grey, 'black and white')
    await page.getByRole('slider', { name: 'Filter strength' }).fill('40')
    await until(async () => { const c = await dot(page, 0.9, 0.1); return c[1] - c[0] > 30 }, 'green comes back')
    await shot('filter')
    await page.getByRole('button', { name: 'Back to how it was filmed' }).click()
    await shows(page, 0.9, 0.1, [16, 176, 64], 'as it was')
    equal((await doc(page)).clips[0].look, undefined, 'nothing left behind')
  })

  await step('sliders and effects', async () => {
    await page.getByRole('radio', { name: 'Adjust', exact: true }).click()
    await page.getByRole('slider', { name: 'Brightness' }).fill('-60')
    await until(async () => (await dot(page, 0.9, 0.1))[1] < 130, 'darker')
    await page.getByRole('radio', { name: 'Effects', exact: true }).click()
    await page.getByRole('slider', { name: 'Vignette' }).fill('80')
    await until(async () => (await dot(page, 0.02, 0.03))[1] < (await dot(page, 0.5, 0.15))[1] - 15, 'dark corners')
    await page.getByRole('button', { name: 'Back to how it was filmed' }).click()
  })

  await step('green screen finds its colour and shows what is behind', async () => {
    await page.locator('summary', { hasText: 'Green screen' }).click()
    await page.getByRole('switch', { name: 'Take a colour out' }).press('Space')
    // Focusing the switch once pushed the whole editor out of view.
    check(await page.evaluate(() => [...document.querySelectorAll('*')].every((e) => getComputedStyle(e).overflowY !== 'hidden' || e.scrollTop === 0)), 'the editor stays in place')
    const key = await until(async () => (await doc(page)).clips[0].key, 'a key')
    check(near([1, 3, 5].map((i) => parseInt(key.color.slice(i, i + 2), 16)), [16, 176, 64], 14), `found ${key.color}`)
    await shows(page, 0.9, 0.1, [0, 0, 0], 'the background of the video'); await shows(page, 0.25, 0.5, [208, 32, 48], 'the ball stays')
    await page.getByLabel('Behind it').selectOption('color')
    await shows(page, 0.9, 0.1, [255, 255, 255], 'white behind it')
    await shot('key')
  })

  await step('pick the colour from the picture', async () => {
    // Changes this close together are one undo step, so this one gets a step of its own.
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: 'Pick from the picture' }).click()
    await shows(page, 0.9, 0.1, [16, 176, 64], 'the screen is back while picking')
    const over = page.getByRole('button', { name: 'Click the colour to take out' }), box = await over.boundingBox()
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5)
    const c = (await doc(page)).clips[0].key.color
    check(near([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), [208, 32, 48], 16), `the ball's red: ${c}`)
    await shows(page, 0.25, 0.5, [255, 255, 255], 'now the ball is gone'); await shows(page, 0.9, 0.1, [16, 176, 64], 'and the screen stays')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
  })

  await step('put a film behind it, which plays again until the end', async () => {
    await page.evaluate(async (s) => { const m = await __mod(s); m.useVideo.setState({ selected: { type: 'clip', id: m.useVideo.getState().doc.clips[0].id } }) }, S)
    await page.locator('summary', { hasText: 'Green screen' }).click()
    await page.getByRole('button', { name: 'Put a picture or video behind it' }).click()
    await pick(page, 'sky')
    const d = await until(async () => { const d = await doc(page); return d.overlays.length === 1 && d }, 'the ball on top')
    equal(d.clips.map((c) => c.name.slice(0, 3)), ['sky', 'sky', 'sky'], 'three times one second')
    check(Math.abs(d.overlays[0].width - 1) < 0.01 && d.overlays[0].key, 'the same size, still keyed')
    for (const t of [0.5, 2.4]) { await seek(page, t); await shows(page, 0.9, 0.1, [32, 80, 208], `blue at ${t}`); await shows(page, (80 + t * 160) / 640, 0.5, [208, 32, 48], `the ball at ${t}`) }
    await shot('behind')
  })

  let file
  await step('the exported film has both layers', async () => {
    file = await page.evaluate(async (s) => {
      const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
      const b = await exportVideo({ doc, width: 640, height: 360, fps: 30, format: 'mp4', quality: 'good', onProgress: () => {}, signal: new AbortController().signal }), u = new Uint8Array(await b.arrayBuffer())
      let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t)
    }, S)
    const ball = (await film(page, Buffer.from(file, 'base64'), 'video/mp4', [2], [0.625, 0.5])).at[0], sky = (await film(page, Buffer.from(file, 'base64'), 'video/mp4', [2], [0.9, 0.1])).at[0]
    check(near(ball, [208, 32, 48], 40), `the ball in the file: ${ball}`); check(near(sky, [32, 80, 208], 40), `the sky in the file: ${sky}`)
  })

  await step('reverse turns the picture around, and back again', async () => {
    await page.evaluate(async (s) => { const m = await __mod(s); m.change({ ...m.useVideo.getState().doc, clips: [], overlays: [] }, null); const a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === 'green.mp4'); m.addMedia([a]) }, S)
    await page.getByRole('button', { name: 'Reverse', exact: true }).click()
    const c = await until(async () => { const c = (await doc(page)).clips[0]; return c.reversed && c }, 'turned around', 60000)
    check(Math.abs(c.out - c.in - 3) < 0.15, `as long as before: ${c.out - c.in}`)
    await seek(page, 0.5); await shows(page, 0.75, 0.5, [208, 32, 48], 'the ball starts on the right', 50)
    await seek(page, 2.5); await shows(page, 0.25, 0.5, [208, 32, 48], 'and ends on the left', 50)
    const loud = await page.evaluate(async (id) => { const a = await (await __mod('/src/services/assets.ts')).getAsset(id), b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await a.blob.arrayBuffer()), d = b.getChannelData(0), top = (x, y) => { let n = 0; for (let i = x * 48000 | 0; i < y * 48000; i++) n = Math.max(n, Math.abs(d[i] ?? 0)); return n }; return [top(0.1, 0.6), top(2.3, 2.8)] }, c.assetId)
    check(loud[0] > loud[1] * 2, `the sound runs backwards too: ${loud}`)
    await page.evaluate(async (s) => { const m = await __mod(s), c = m.useVideo.getState().doc.clips[0]; m.patchClip(c.id, { in: 1, out: 2.5 }); m.commit() }, S)
    await page.getByRole('button', { name: 'Forwards', exact: true }).click()
    const b = (await doc(page)).clips[0]
    check(!b.reversed && Math.abs(b.in - 0.5) < 0.01 && Math.abs(b.out - 2) < 0.01, `the same moments: ${b.in} to ${b.out}`)
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
  })

  await step('freeze frame holds the picture and moves the rest along', async () => {
    await page.evaluate(async (s) => { const m = await __mod(s); m.change({ ...m.useVideo.getState().doc, clips: [], overlays: [] }, null); const a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === 'green.mp4'); m.addMedia([a]) }, S)
    await seek(page, 1)
    await page.getByRole('button', { name: 'Freeze frame' }).click()
    const d = await until(async () => { const d = await doc(page); return d.clips.length === 3 && d }, 'three parts')
    equal(d.clips.map((c) => c.kind), ['video', 'image', 'video'], 'film, still, film')
    check(Math.abs(d.clips[2].in - 1) < 0.05, 'it goes on where it stopped')
    for (const t of [1.2, 2.8]) { await seek(page, t); await shows(page, 0.375, 0.5, [208, 32, 48], `the ball stands still at ${t}`) }
    await seek(page, 4); await shows(page, 0.625, 0.5, [208, 32, 48], 'and rolls on')
  })

  await step('save the frame, and put another file in the place of a clip', async () => {
    const before = await page.evaluate(async () => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.length)
    await page.getByRole('button', { name: 'Save this frame' }).click()
    await page.getByRole('menuitem', { name: 'Save to your library' }).click()
    const a = await until(() => page.evaluate(async (n) => { const l = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets; return l.length > n && { w: l[0].width, h: l[0].height, type: l[0].type } }, before), 'one more file', 20000)
    equal(a, { w: 1920, h: 1080, type: 'image' }, 'the size of the video')
    await page.evaluate(async (s) => { const m = await __mod(s); m.useVideo.setState({ selected: { type: 'clip', id: m.useVideo.getState().doc.clips[2].id } }) }, S)
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await pick(page, 'sky')
    const c = await until(async () => { const c = (await doc(page)).clips[2]; return c.name.startsWith('sky') && c }, 'the other film')
    check(Math.abs(c.out - c.in - 1) < 0.1, 'as long as it can be')
  })

  await step('a transition comes from the side that was chosen', async () => {
    await page.getByLabel('Transition in').selectOption('wipe')
    await page.getByLabel('Comes from').selectOption('right')
    const c = (await doc(page)).clips[2], start = 3 - c.transition.duration
    equal(c.transition.from, 'right', 'kept')
    await seek(page, start + c.transition.duration / 2)
    await shows(page, 0.95, 0.1, [32, 80, 208], 'the new clip on the right'); await shows(page, 0.05, 0.1, [16, 176, 64], 'the old one on the left')
    await page.getByLabel('Transition in').selectOption('blur')
    await until(async () => { const c = await dot(page, 0.5, 0.1); return c[2] > 60 && c[1] > 60 }, 'both in the middle of the blur')
  })

  await step('play slower, over and over, and sharper', async () => {
    await page.getByRole('button', { name: 'Play over and over' }).click()
    await page.getByRole('button', { name: 'Preview settings' }).click()
    await page.getByLabel('Playing speed').selectOption('2')
    await page.getByRole('radio', { name: 'Sharp' }).click()
    equal(await page.evaluate(() => document.querySelector('canvas[aria-label="Video preview"]').width), 1920, 'full size')
    await page.getByRole('radio', { name: 'Fast' }).click()
    await page.keyboard.press('Escape')
    const long = await page.evaluate(async (s) => (await __mod(s)).getPlayer().length, S)
    await seek(page, long - 0.4)
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await until(() => page.evaluate(async () => { const { time, playing } = (await __mod('/src/features/video/player.ts')).usePlayback.getState(); return playing && time > 0.2 && time < 3 }), 'it started again')
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
  })

  await step('it is all there after opening it again', async () => {
    const was = await doc(page)
    await page.waitForSelector('[data-status="saved"]')
    await page.reload()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
    equal((await doc(page)).clips.map((c) => [c.kind, c.name, c.transition.kind]), was.clips.map((c) => [c.kind, c.name, c.transition.kind]), 'the same clips')
  })

  await step('the Video Studio page lists it and starts new ones', async () => {
    await page.goto(new URL('/studio/video', page.url()).href)
    await page.getByRole('heading', { name: 'Video Studio', level: 1 }).waitFor()
    check(page.url().endsWith('/videos'), 'its own page')
    await page.getByRole('region', { name: 'Your latest footage' }).getByRole('button', { name: /Edit sky/ }).waitFor()
    await page.locator('#splash').waitFor({ state: 'detached' }); await page.waitForTimeout(400)
    await shot('page')
    const view = page.viewportSize()
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); await shot('page-dark')
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone'); await shot('page-phone')
    await page.setViewportSize(view); await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
    await page.getByLabel('Show', { exact: true }).selectOption('recording')
    await page.getByText('No videos here').waitFor()
    await page.getByLabel('Show', { exact: true }).selectOption('')
    await page.getByRole('region', { name: 'Your latest footage' }).getByRole('button', { name: /Edit sky/ }).click()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
    equal((await doc(page)).clips.length, 1, 'a new video with that film')
  })
}
