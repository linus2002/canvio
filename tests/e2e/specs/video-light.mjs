import { check, equal, near, newDesign, until } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
/** The film the preview has open now. */
const shown = (page) => page.evaluate(async (s) => { const m = await __mod(s), p = m.getPlayer(), el = p?.media.get(m.useVideo.getState().doc.clips[0]?.id), c = p?.canvas; return el && { wide: el.videoWidth, ready: el.readyState, at: el.currentTime, dot: [...c.getContext('2d').getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.5), 1, 1).data] } }, S)
const stored = (page) => page.evaluate(async () => [...(await (await __mod('/src/services/storage.ts')).files.sizes()).keys()].filter((k) => k.startsWith('light-')).length)

export default async function ({ page }, step) {
  const settings = async () => { await page.getByRole('button', { name: 'Preview settings' }).click(); return page.getByRole('switch', { name: 'Light copies of large videos' }).or(page.getByRole('checkbox', { name: 'Light copies of large videos' })) }

  await step('a large film is previewed from a light copy, with the same picture at the same moment', async () => {
    await newDesign(page, 'Landscape video')
    await until(() => page.evaluate(async (s) => { const m = await __mod(s); return !!m.getPlayer() && !!m.useVideo.getState().doc }, S), 'the editor is open', 20000)
    await page.evaluate(async (s) => {
      const { encodeMp4, withFallback } = await __mod('/src/editor/export/movie.ts'), W = 2560, H = 1440
      // The middle changes colour every half second. Thin lines on the left only survive at full size.
      const draw = (g, t) => { g.fillStyle = ['#d02030', '#10b040', '#2050d0', '#e0c020'][Math.floor(t * 2)] ?? '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, H); g.fillStyle = '#000'; for (let x = 0; x < 400; x += 4) g.fillRect(x, 0, 2, H) }
      const f = await withFallback((software) => encodeMp4({ software, width: W, height: H, fps: 20, duration: 2, quality: 'best', signal: new AbortController().signal, onProgress: () => {}, draw }))
      await (await __mod('/src/stores/uploads.ts')).uploadFiles([new File([f], 'large.mp4', { type: 'video/mp4' })])
      const lib = (await __mod('/src/stores/library.ts')).useLibrary
      const a = await new Promise((ok) => { const t = setInterval(() => { const x = lib.getState().assets.find((y) => y.name === 'large.mp4'); if (x) { clearInterval(t); ok(x) } }, 100) })
      ;(await __mod(s)).addMedia([a])
    }, S)
    await page.evaluate(async (s) => { (await __mod(s)).getPlayer().seek(0.75) }, S)
    await until(async () => { const x = await shown(page); return x?.ready >= 2 && near(x.dot, [16, 176, 64], 40) && x.wide === 2560 }, 'the film itself', 20000)
    equal(await stored(page), 0, 'nothing is copied unasked')
    await (await settings()).press('Space')
    await until(async () => { const x = await shown(page); return x?.wide === 1280 && near(x.dot, [16, 176, 64], 40) }, 'the light copy', 60000)
    for (const [t, rgb] of [[1.25, [32, 80, 208]], [0.25, [208, 32, 48]], [1.75, [224, 192, 32]]]) {
      await page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
      await until(async () => near((await shown(page)).dot, rgb, 40), `the picture at ${t}`)
    }
  })

  await step('a download still uses the film itself', async () => {
    const contrast = await page.evaluate(async (s) => {
      const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
      const b = await exportVideo({ doc: { ...doc, clips: [{ ...doc.clips[0], out: 0.3 }] }, width: 2560, height: 1440, fps: 20, format: 'mp4', quality: 'best', onProgress: () => {}, signal: new AbortController().signal }), v = document.createElement('video')
      v.muted = true; v.src = URL.createObjectURL(b); await new Promise((ok) => { v.onloadeddata = ok }); await new Promise((ok) => { v.requestVideoFrameCallback(ok); v.currentTime = 0.1 })
      const c = Object.assign(document.createElement('canvas'), { width: 2560, height: 1440 }), g = c.getContext('2d'); g.drawImage(v, 0, 0)
      const d = g.getImageData(100, 700, 40, 1).data, l = Array.from({ length: 40 }, (_, i) => d[i * 4]); return Math.max(...l) - Math.min(...l)
    }, S)
    check(contrast > 150, `thin lines are still there: ${contrast}`)
  })

  await step('light copies are counted, can be deleted, and the film still plays', async () => {
    equal(await stored(page), 1, 'one copy')
    await page.goto(`${new URL(page.url()).origin}/library?view=storage`)
    const line = page.getByRole('listitem').filter({ hasText: 'Light copies of videos' })
    await line.getByRole('button', { name: 'Delete' }).click()
    await page.getByText('Light copies deleted').waitFor()
    equal(await stored(page), 0, 'gone')
    check(await page.evaluate(async () => { const a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === 'large.mp4'); return !!(await (await __mod('/src/services/assets.ts')).getAsset(a.id)) }), 'the film stays')
  })
}
