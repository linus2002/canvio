import { check, download, equal, newDesign, saved, until } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
/** What is really inside a video file. */
const inside = (page, buf) => page.evaluate(async (b64) => {
  const mb = await import(/"([^"]*mediabunny[^"]*)"/.exec(await (await fetch('/src/editor/export/movie.ts')).text())[1]), u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(new Blob([u])) }), v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack()
  const name = (at) => String.fromCharCode(...u.subarray(at, at + 4)), boxes = []
  if (name(4) === 'ftyp') for (let at = 0; at + 8 <= u.length;) { const d = new DataView(u.buffer, at); let n = d.getUint32(0); boxes.push(name(at + 4)); if (n === 1) n = Number(d.getBigUint64(8)); if (!n) break; at += n }
  return { codec: await v.getCodec(), width: v.displayWidth, height: v.displayHeight, sound: a && (await a.getCodec()), seconds: await input.computeDuration(), boxes }
}, buf.toString('base64'))

export default async function ({ page }, step) {
  const dialog = page.getByRole('dialog'), open = async () => { await page.getByRole('button', { name: 'Download', exact: true }).click(); await dialog.getByLabel('Resolution').waitFor() }
  const more = async () => { if (!(await dialog.getByLabel('Video codec').isVisible())) await dialog.locator('summary', { hasText: 'More settings' }).click(); await until(async () => (await dialog.getByLabel('Video codec').locator('option').count()) > 2, 'the codecs are known') }
  const make = async () => { const f = await download(page, () => dialog.getByRole('button', { name: /^Download (MP4|WebM)$/ }).click()); await dialog.waitFor({ state: 'hidden' }); return f.data }
  const shot = async (name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/video-${name}.png` }) }

  await step('sizes up to 4K, and a file has the size that was chosen', async () => {
    await newDesign(page, 'Landscape video')
    await until(() => page.evaluate(async (s) => { const m = await __mod(s); return !!m.getPlayer() && !!m.useVideo.getState().doc }, S), 'the editor is open', 20000)
    // A picture that is never the same twice needs every bit it can get, and a tone gives it sound.
    await page.evaluate(async (s) => {
      const { encodeMp4 } = await __mod('/src/editor/export/movie.ts'), a = new AudioBuffer({ length: 48000, sampleRate: 48000, numberOfChannels: 2 })
      for (const c of [0, 1]) a.getChannelData(c).forEach((_, i, d) => { d[i] = Math.sin(i / 20) * 0.4 })
      const noise = (g) => { const d = g.createImageData(640, 360); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255 } g.putImageData(d, 0, 0) }
      const f = await encodeMp4({ software: true, width: 640, height: 360, fps: 30, duration: 1, quality: 'best', audio: a, signal: new AbortController().signal, onProgress: () => {}, draw: noise })
      await (await __mod('/src/stores/uploads.ts')).uploadFiles([new File([f], 'noise.mp4', { type: 'video/mp4' })])
      const a1 = await new Promise((ok) => { const t = setInterval(async () => { const x = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((y) => y.name === 'noise.mp4'); if (x) { clearInterval(t); ok(x) } }, 100) })
      ;(await __mod(s)).addMedia([a1])
    }, S)
    await open()
    await until(async () => (await dialog.getByLabel('Resolution').locator('option').allTextContents()).some((t) => t.startsWith('2160p')), '4K is offered')
    await dialog.getByLabel('Resolution').selectOption('2160')
    await dialog.getByText('Larger than the video itself').waitFor()
    const got = await inside(page, await make())
    equal([got.codec, got.width, got.height, got.sound], ['avc', 3840, 2160, 'aac'], '4K')
    check(Math.abs(got.seconds - 1) < 0.1, `it is ${got.seconds} s long`)
  })

  await step('a codec and a bitrate are what the file gets', async () => {
    await open(); await dialog.getByLabel('Resolution').selectOption('480'); await more()
    await dialog.getByLabel('Video codec').selectOption('vp9'); await dialog.getByLabel('Sound codec').selectOption('opus'); await dialog.getByLabel('Bitrate').selectOption('1')
    await dialog.getByText('The quality above now only counts for the sound').waitFor()
    await shot('download')
    const small = await make(), a = await inside(page, small)
    equal([a.codec, a.sound, a.height], ['vp9', 'opus', 480], 'as chosen')
    await open(); await more()
    equal([await dialog.getByLabel('Video codec').inputValue(), await dialog.getByLabel('Bitrate').inputValue()], ['vp9', '1'], 'remembered')
    await dialog.getByLabel('Bitrate').selectOption('12')
    const large = await make()
    check(large.length > small.length * 3, `12 Mbps gives ${large.length} bytes, 1 Mbps ${small.length}`)
    await open(); await dialog.getByRole('radio', { name: 'WebM' }).click(); await more()
    check(!(await dialog.getByLabel('Video codec').locator('option').allTextContents()).some((t) => t.includes('H.264')), 'WebM has no H.264')
    await dialog.getByLabel('Video codec').selectOption('vp8')
    equal((await inside(page, await make())).codec, 'vp8', 'WebM')
  })

  await step('a large file is put together in parts and is complete', async () => {
    const b = await page.evaluate(async (s) => {
      const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
      const f = await exportVideo({ doc, width: 1280, height: 720, fps: 30, format: 'mp4', quality: 'best', inParts: true, onProgress: () => {}, signal: new AbortController().signal }), u = new Uint8Array(await f.arrayBuffer())
      let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t)
    }, S)
    const got = await inside(page, Buffer.from(b, 'base64'))
    equal([got.codec, got.width, got.boxes.at(-1)], ['avc', 1280, 'moov'], 'in parts')
    check(Math.abs(got.seconds - 1) < 0.1, `it is ${got.seconds} s long`)
  })

  await step('earlier downloads are listed, and a kept one can be had again', async () => {
    await open(); await dialog.getByRole('radio', { name: 'MP4' }).click(); await dialog.getByText('Keep a copy in the media library').click()
    const first = await make()
    await until(() => page.evaluate(async (s) => { const id = (await __mod(s)).useVideo.getState().id; return !!(await __mod('/src/stores/library.ts')).useLibrary.getState().designs.find((d) => d.id === id).exports[0].assetId }, S), 'written down')
    await saved(page); await page.reload(); await open()
    await dialog.locator('summary', { hasText: 'Earlier downloads' }).click()
    const list = dialog.getByRole('list', { name: 'Earlier downloads' })
    await until(async () => (await list.getByRole('listitem').count()) === 5, 'five downloads'); equal(await list.getByText('No copy kept').count(), 4, 'without a copy')
    await shot('earlier')
    const again = (await download(page, () => list.getByRole('button', { name: /again$/ }).click())).data
    check(first.equals(again), 'the same file')
    await page.keyboard.press('Escape')
  })

  await step('a download that was cut off is offered again', async () => {
    await page.evaluate(async (s) => { const m = await __mod(s); m.addColorClip('#102030'); m.patchClip(m.useVideo.getState().doc.clips[1].id, { out: 300 }); m.commit() }, S)
    await saved(page); await open(); await dialog.getByLabel('Resolution').selectOption('480')
    await dialog.getByRole('button', { name: 'Download MP4' }).click()
    await dialog.getByText(/^Frame \d+/).waitFor()
    // The browser asks first. Then it goes anyway.
    let asked = 0
    page.once('dialog', (d) => { asked++; void d.accept() })
    await page.reload()
    equal(asked, 1, 'the browser asks before the page closes')
    await page.getByText('The last download stopped when this page was closed').waitFor()
    await page.evaluate(async (s) => { const m = await __mod(s); m.patchClip(m.useVideo.getState().doc.clips[1].id, { out: 1 }); m.commit() }, S)
    const f = await download(page, () => page.getByRole('button', { name: 'Start again' }).click())
    equal((await inside(page, f.data)).height, 480, 'with the same settings')
    await until(() => page.evaluate(() => localStorage.getItem('canvio-export') === null), 'forgotten')
    await saved(page); await page.reload(); await page.getByTestId('time').waitFor(); await page.waitForTimeout(800)
    equal([asked, await page.getByText('The last download stopped').count()], [1, 0], 'only once')
  })
}
