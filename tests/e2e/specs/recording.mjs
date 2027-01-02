import { BASE, check, download, equal, until } from '../helpers.mjs'
import { claps, content, going, options, prepare, session, stored } from '../recorder.mjs'

export { options }
const WHITE = [255, 255, 255], alike = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 32)

export default async function ({ page, ctx }, step) {
  await prepare(ctx, page)

  await step('the recordings page offers seven layouts and nothing is opened by itself', async () => {
    await page.goto(BASE)
    await page.getByRole('link', { name: 'Recordings', exact: true }).first().click()
    await page.getByRole('heading', { name: 'Recordings', level: 1 }).waitFor()
    equal(await page.getByRole('region', { name: 'Start a recording' }).getByRole('link').count(), 7, 'layouts')
    await page.getByText('Nothing recorded yet').waitFor()
    await page.getByRole('link', { name: /Screen with camera/ }).click()
    await page.waitForURL(/\/record\?layout=bubble/)
    check(await page.getByRole('button', { name: 'Start recording' }).isDisabled(), 'cannot start without a screen')
    equal(await page.evaluate(() => window.__streams.length), 0, 'nothing was opened without being asked')
  })

  await step('choose a tab, a camera and a microphone, and place the camera', async () => {
    await page.getByRole('button', { name: 'Choose a tab, window or screen' }).click()
    await page.getByText('A browser tab', { exact: true }).waitFor()
    await page.getByText('Sound from the computer is included').waitFor()
    await page.getByRole('region', { name: 'Camera' }).getByRole('button', { name: 'Turn camera on' }).click()
    await page.getByRole('switch', { name: 'Mirror' }).waitFor()
    await page.getByRole('switch', { name: 'Record my voice' }).dispatchEvent('click')
    await until(() => page.getByRole('region', { name: 'Microphone' }).getByTestId('level').getAttribute('data-heard').then((v) => v === 'true'), 'the microphone is heard')
    await page.getByRole('button', { name: 'Camera top left' }).click()
    let p = (await session(page)).look.camera.place
    check(p.x < 0.3 && p.y < 0.3, 'top left')
    const cam = await page.getByTestId('camera').boundingBox(), stage = await page.getByTestId('stage').boundingBox()
    await page.mouse.move(cam.x + cam.width / 2, cam.y + cam.height / 2); await page.mouse.down(); await page.mouse.move(stage.x + stage.width * 0.8, stage.y + stage.height * 0.7, { steps: 6 }); await page.mouse.up()
    p = (await session(page)).look.camera.place
    check(Math.abs(p.x - 0.8) < 0.02 && Math.abs(p.y - 0.7) < 0.02, `dragged to ${JSON.stringify(p)}`)
    await page.getByRole('button', { name: 'Match the shape of my screen' }).click()
    const { look } = await session(page)
    check(Math.abs(look.height / look.width - 0.625) < 0.01 && !look.camera.place, 'no bars at the sides')
    await page.getByRole('button', { name: 'Camera top right' }).click()
  })

  let made
  await step('count down, record, pause, go on and stop', async () => {
    await page.getByLabel('Name', { exact: true }).fill('First try')
    await page.getByRole('button', { name: 'Start recording' }).click()
    await page.getByText('Starts in 3').waitFor()
    await until(async () => (await session(page)).phase === 'recording', 'it starts after the countdown')
    await until(async () => (await session(page)).seconds > 5, 'five seconds')
    check(/^● 0:0\d Recording/.test(await page.title()), `the tab says so: ${await page.title()}`)
    await page.getByRole('button', { name: 'Pause' }).click()
    const at = (await session(page)).seconds
    await page.waitForTimeout(3000)
    equal((await session(page)).seconds, at, 'the clock stands still')
    await page.getByRole('button', { name: 'Resume' }).click()
    await until(async () => (await session(page)).seconds > at + 4, 'four more seconds')
    const seconds = (await session(page)).seconds
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.getByRole('button', { name: 'Edit in Video Studio' }).waitFor({ timeout: 60000 })
    equal(await going(page), 0, 'screen, camera and microphone are let go')
    const s = await stored(page)
    made = { ...s.designs[0], seconds }
    equal([s.designs.length, s.designs[0].title, s.designs[0].kind, s.drafts, s.pieces], [1, 'First try', 'video', 0, 0], 'one project, and no loose pieces')
    // The cover can be of a moment when both flash white, so its colours are looked at and not its size.
    const cover = await page.evaluate(async () => {
      const b = await createImageBitmap((await __mod('/src/stores/library.ts')).useLibrary.getState().designs.find((d) => d.categoryId === 'recording').thumbnail), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = b.width; c.height = b.height; g.drawImage(b, 0, 0)
      return [[0.3, 0.3], [0.885, 0.19]].map(([x, y]) => [...g.getImageData(c.width * x, c.height * y, 1, 1).data].slice(0, 3))
    })
    check(alike(cover[0], [51, 119, 204]) || alike(cover[0], WHITE), `the cover shows the screen: ${cover}, ${s.designs[0].cover} bytes`); check(alike(cover[1], [204, 51, 119]) || alike(cover[1], WHITE), `the cover shows the camera: ${cover}`)
    equal(s.assets.map((a) => a.type), ['video', 'video'], 'two files')
    check(s.assets.every((a) => a.folderId && a.folderId === s.assets[0].folderId), 'in one folder')
    for (const a of s.assets) check(Math.abs(a.duration - seconds) < 0.9, `${a.name} lasts ${a.duration}, the clock said ${seconds}`)
    made.screen = s.assets.find((a) => a.name.endsWith('screen')); made.camera = s.assets.find((a) => a.name.endsWith('camera'))
  })

  await step('picture and sound belong together, also after the pause', async () => {
    const [c, own] = await Promise.all([claps(page, made.screen.id), claps(page, made.camera.id)])
    check(c.flashes.length >= 6 && c.beeps.length >= 6, `${c.flashes.length} flashes, ${c.beeps.length} beeps`)
    const off = c.flashes.map((f) => Math.min(...c.beeps.map((b) => Math.abs(b - f))))
    console.log('        apart, in ms:', off.map((o) => Math.round(o * 1000)).join(' '))
    check(off.filter((o) => o > 0.15).length <= 1, 'never further apart than 150 ms')
    const d = await content(page, made.id)
    equal([d.clips.length, d.clips[0].assetId, d.overlays.length, d.overlays[0].assetId, d.overlays[0].muted, d.audio.length, d.audio[0].assetId], [1, made.screen.id, 1, made.camera.id, true, 1, made.camera.id], 'screen, camera and voice are apart')
    const [clip, cam] = [d.clips[0], d.overlays[0]]
    const first = (list, cut) => list.map((t) => t - cut).filter((t) => t > 0.3)
    // The same flash, in the screen's file and in the camera's file, has to come at the same moment of the project.
    const a = first(c.flashes, clip.in), b = first(own.flashes, cam.in), gap = a.map((t) => Math.min(...b.map((x) => Math.abs(x - t))))
    console.log('        screen and camera apart, in ms:', gap.map((g) => Math.round(g * 1000)).join(' '))
    check(gap.filter((g) => g > 0.15).length <= 1, 'screen and camera are never further apart than 150 ms')
    const lips = own.flashes.map((f) => Math.min(...own.beeps.map((x) => Math.abs(x - f))))
    console.log('        camera and voice apart, in ms:', lips.map((g) => Math.round(g * 1000)).join(' '))
    check(lips.filter((g) => g > 0.15).length <= 1, 'camera and voice too')
    check(d.overlays[0].x > 0.8 && d.overlays[0].y < 0.3 && d.overlays[0].round === 0.5, 'the camera is where it was put, and round')
  })

  await step('open it in the editor and download it as MP4', async () => {
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await page.waitForURL(/\/video\//)
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    const d = await download(page, () => dialog.getByRole('button', { name: /^Download/ }).last().click())
    check(d.name.endsWith('.mp4'), d.name)
    const out = await page.evaluate(async (b64) => {
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/mp4' }))
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('does not play')) })
      const c = document.createElement('canvas'), g = c.getContext('2d'), seen = []; c.width = v.videoWidth; c.height = v.videoHeight
      const at = (x, y) => [...g.getImageData(c.width * x, c.height * y, 1, 1).data].slice(0, 3)
      // Ten moments of one second, so a flash is among them.
      for (let i = 0; i < 10; i++) {
        // 'seeked' can come before the new picture is there.
        const shown = new Promise((ok) => v.requestVideoFrameCallback(ok))
        await new Promise((ok) => { v.onseeked = ok; v.currentTime = 2.05 + i / 10 })
        await Promise.race([shown, new Promise((ok) => setTimeout(ok, 1500))])
        g.drawImage(v, 0, 0); seen.push([at(0.3, 0.3), at(0.885, 0.19)])
      }
      return { w: v.videoWidth, h: v.videoHeight, d: v.duration, seen }
    }, d.data.toString('base64'))
    check(Math.abs(out.d - made.seconds) < 1, `lasts ${out.d}, recorded ${made.seconds}`)
    for (const [a, b] of out.seen) { check(alike(a, [51, 119, 204]) || alike(a, WHITE), `the screen: ${a}`); check(alike(b, [204, 51, 119]) || alike(b, WHITE), `the camera on top: ${b}`) }
    // One moment may fall on the edge of a flash, where one of them is a picture ahead.
    const both = out.seen.map(([a, b]) => [alike(a, WHITE), alike(b, WHITE)]); check(both.filter(([a, b]) => a !== b).length <= 1 && both.some(([a, b]) => a && b) && both.some(([a, b]) => !a && !b), `both flash together: ${JSON.stringify(both)}`)
  })

  await step('a graphics card that refuses a picture does not stop a video', async () => {
    const r = await page.evaluate(async () => {
      const { withFallback, encodeMp4 } = await __mod('/src/editor/export/movie.ts'), Real = window.VideoEncoder, asked = []
      window.VideoEncoder = class extends Real {
        constructor(o) { super(o); this.say = o.error; this.n = 0 }
        configure(c) { asked.push(c.hardwareAcceleration ?? 'any'); this.soft = c.hardwareAcceleration === 'prefer-software'; super.configure(c) }
        encode(f, o) { if (!this.soft && ++this.n === 5) { this.close(); this.say(new DOMException('Encoding error. (Unexpected frame format.)', 'EncodingError')); return } super.encode(f, o) }
      }
      try {
        const b = await withFallback((software) => encodeMp4({ software, width: 320, height: 180, fps: 15, duration: 2, signal: new AbortController().signal, onProgress: () => {}, draw: (g, t) => { g.fillStyle = `hsl(${t * 100} 80% 45%)`; g.fillRect(0, 0, 320, 180) } }))
        const v = document.createElement('video'); v.src = URL.createObjectURL(b); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('does not play')) })
        return { asked, seconds: v.duration }
      } finally { window.VideoEncoder = Real }
    })
    equal(r.asked, ['any', 'prefer-software'], 'started over once, without the graphics card')
    check(Math.abs(r.seconds - 2) < 0.1, `the whole video is there: ${r.seconds} s`)
  })
}
