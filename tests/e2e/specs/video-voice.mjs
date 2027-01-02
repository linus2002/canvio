import { BASE, check, equal, near, until } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
const doc = (page) => page.evaluate(async (s) => (await __mod(s)).useVideo.getState().doc, S)
const seek = (page, t) => page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
/** How loud the finished sound is in each twentieth of a second. */
const loud = (page) => page.evaluate(async (s) => {
  const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
  const b = await exportVideo({ doc, width: 64, height: 64, fps: 10, format: 'wav', quality: 'good', onProgress: () => {}, signal: new AbortController().signal })
  const d = (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await b.arrayBuffer())).getChannelData(0), out = []
  for (let i = 0; i < d.length; i += 2400) { let m = 0; for (let k = i; k < Math.min(d.length, i + 2400); k++) m = Math.max(m, Math.abs(d[k])); out.push(Math.round(m * 1000) / 1000) }
  return out
}, S)
/** A film of four seconds with an even tone, and a sound file with another. */
const makeFiles = async (page) => {
  const out = await page.evaluate(async () => {
    const { encodeMp4 } = await __mod('/src/editor/export/movie.ts'), b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
    const tone = (v) => { const a = new AudioBuffer({ length: 48000 * 4, sampleRate: 48000, numberOfChannels: 2 }); for (const ch of [0, 1]) a.getChannelData(ch).forEach((_, i, d) => { d[i] = Math.sin(i * 0.05) * v }); return a }
    const base = { width: 320, height: 180, fps: 30, duration: 4, quality: 'best', signal: new AbortController().signal, onProgress: () => {}, draw: (g, t) => { g.fillStyle = `hsl(${t * 80} 70% 45%)`; g.fillRect(0, 0, 320, 180) } }
    const wav = (a) => { const n = a.length, v = new DataView(new ArrayBuffer(44 + n * 2)), w = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 48000, true); v.setUint32(28, 96000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true); const d = a.getChannelData(0); for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, d[i] * 32767, true); return new Blob([v]) }
    return { 'film.mp4': await b64(await encodeMp4({ ...base, audio: tone(0.4) })), 'silent.mp4': await b64(await encodeMp4(base)), 'music.wav': await b64(wav(tone(0.5))) }
  })
  return Object.entries(out).map(([name, d]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(d, 'base64') }))
}

export default async function ({ page }, step) {
  const side = () => page.getByRole('complementary', { name: 'Media' }), set = () => page.getByRole('complementary', { name: /settings/ }), item = (t) => page.locator(`[data-item="${t}"]`)
  const tab = (name) => page.getByRole('radiogroup', { name: 'Library' }).getByRole('radio', { name, exact: true }).click()
  await step('sound can be seen on the timeline', async () => {
    await page.goto(`${BASE}/videos`)
    await page.getByRole('button', { name: /Landscape/ }).first().click()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
    await page.locator('input[type=file]').first().setInputFiles(await makeFiles(page))
    await side().getByRole('button', { name: /film\.mp4/ }).first().click()
    await until(async () => (await doc(page)).clips.length === 1, 'the clip')
    await item('clip').locator('[data-wave]').waitFor()
    await tab('Audio')
    await seek(page, 0)
    await side().getByRole('button', { name: /music\.wav/ }).first().click()
    await until(async () => (await doc(page)).audio.length === 1, 'the music')
    await item('audio').locator('[data-wave]').waitFor()
  })
  await step('the volume follows points, set in the panel or pulled on the timeline', async () => {
    await item('clip').click({ position: { x: 20, y: 10 } })
    await set().locator('label', { hasText: 'Mute' }).getByRole('switch').press('Space')
    await item('audio').click({ position: { x: 20, y: 10 } })
    await set().getByText('Volume over time').click()
    for (const t of [1, 2]) { await seek(page, t); await set().getByRole('button', { name: 'Add a point at the playhead' }).click() }
    equal((await doc(page)).audio[0].line.map((p) => [Math.round(p.at * 100) / 100, p.v]), [[1, 1], [2, 1]], 'two points')
    // Down to nothing with the mouse.
    const dot = item('audio').locator('[data-point]').nth(1), b = await dot.boundingBox(), r = await item('audio').boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, r.y + r.height + 6, { steps: 5 }); await page.mouse.up()
    const line = (await doc(page)).audio[0].line
    check(line[1].v === 0 && Math.abs(line[1].at - 2) < 0.05, `the second point is down: ${JSON.stringify(line)}`)
    const out = await loud(page)
    check(near([out[10], out[30], out[60]], [0.4, 0.2, 0], 0.03), `steady, then going down, then silent: ${out.join(' ')}`)
    // Pulling the line makes a point of its own.
    const svg = await item('audio').boundingBox(), x = svg.x + svg.width * 0.125
    await page.mouse.move(x, svg.y + svg.height / 2); await page.mouse.down(); await page.mouse.move(x, svg.y + 2, { steps: 5 }); await page.mouse.up()
    const three = (await doc(page)).audio[0].line
    check(three.length === 3 && Math.abs(three[0].at - 0.5) < 0.05 && three[0].v > 1.7, `a third point, louder: ${JSON.stringify(three)}`)
    await item('audio').locator('[data-point]').first().press('Delete')
    await until(async () => (await doc(page)).audio[0]?.line.length === 2, 'the key only removes the point')
  })
  await step('a sound can be played faster, and its volume line goes along', async () => {
    await set().getByLabel('Speed').selectOption('2')
    await until(async () => (await doc(page)).audio[0].speed === 2, 'speed')
    const out = await loud(page)
    check(near([out[5], out[15], out[30]], [0.4, 0.2, 0], 0.05), `all of it in half the time: ${out.join(' ')}`)
    await set().getByLabel('Speed').selectOption('1')
  })
  await step('a switch makes music go down for other sound', async () => {
    await item('audio').click({ position: { x: 20, y: 10 } })
    await page.waitForTimeout(400)
    await set().getByRole('button', { name: /Remove the point/ }).first().click(); await set().getByRole('button', { name: /Remove the point/ }).first().click()
    await item('clip').click({ position: { x: 20, y: 10 } })
    await set().locator('label', { hasText: 'Mute' }).getByRole('switch').press('Space')
    await item('audio').click({ position: { x: 20, y: 10 } })
    await set().getByRole('switch', { name: /Make room for voices/ }).press('Space')
    equal((await doc(page)).audio[0].duck, 0.75, 'how much')
    const out = await loud(page)
    check(Math.abs(out[40] - 0.5) < 0.04, `0.4 of the film and a quarter of the music: ${out[40]}`)
  })
  await step('the sound of a clip moves to its own row, and a silent one says so', async () => {
    await item('audio').click({ position: { x: 20, y: 10 } }); await page.getByRole('button', { name: 'Delete', exact: true }).first().click()
    await item('clip').click({ position: { x: 20, y: 10 } })
    const before = await loud(page)
    await set().getByRole('button', { name: 'Put its sound on its own row' }).click()
    const d = await until(async () => { const d = await doc(page); return d.audio.length === 1 && d }, 'on a row')
    equal([d.clips[0].muted, d.audio[0].name], [true, 'Sound of film.mp4'], 'the clip is silent now')
    check(near(await loud(page), before, 0.02), 'it sounds the same')
    await page.keyboard.press('Control+z')
    await until(async () => { const d = await doc(page); return !d.audio.length && !d.clips[0].muted }, 'one step back')
    await side().getByRole('button', { name: 'Use the sound of a video' }).click()
    const pick = page.getByRole('dialog', { name: 'Take the sound of a video' })
    await pick.getByRole('button', { name: /silent\.mp4/ }).first().click(); await pick.getByRole('button', { name: 'Use', exact: false }).last().click()
    await page.getByText('silent.mp4 has no sound').waitFor()
    equal((await doc(page)).audio.length, 0, 'nothing added')
  })
  await step('a voice-over stays with the picture, and the microphone is let go', async () => {
    // A person who says something the moment the video gets to its second second.
    await page.evaluate(async () => {
      const { usePlayback } = await __mod('/src/features/video/player.ts')
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext(), to = ctx.createMediaStreamDestination(), o = ctx.createOscillator(), g = ctx.createGain()
        g.gain.value = 0; o.connect(g).connect(to); o.start()
        const t = setInterval(() => { const { time, playing } = usePlayback.getState(); if (playing && time >= 1) { clearInterval(t); g.gain.value = 0.6; setTimeout(() => { g.gain.value = 0 }, 300) } }, 4)
        return (window.__mic = to.stream)
      }
    })
    await item('clip').click({ position: { x: 20, y: 10 } }); await set().locator('label', { hasText: 'Mute' }).getByRole('switch').press('Space')
    await page.waitForTimeout(400)
    await seek(page, 0)
    await side().getByRole('button', { name: 'Record a voice-over' }).click()
    await side().getByText('Starts in 3').waitFor()
    await side().getByText('Recording 0:02').waitFor()
    check(await page.evaluate(async () => (await __mod('/src/features/video/player.ts')).usePlayback.getState().muted), 'the video is silent meanwhile')
    await side().getByRole('button', { name: 'Finish' }).click()
    const a = await until(async () => (await doc(page)).audio[0], 'on the timeline', 20000)
    check(a.name === 'Voice-over 1' && a.start === 0 && a.in >= 0 && a.in < 0.4, `at the playhead: ${JSON.stringify(a)}`)
    const out = await loud(page), first = out.findIndex((v) => v > 0.2) / 20
    check(first >= 0.95 && first <= 1.15, `said at one second, heard at ${first}: ${out.join(' ')}`)
    equal(await page.evaluate(async () => [window.__mic.getTracks().every((t) => t.readyState === 'ended'), (await __mod('/src/features/video/player.ts')).usePlayback.getState().muted]), [true, false], 'everything is as before')
  })
  await step('a take can be thrown away, and a refused microphone is explained', async () => {
    await side().getByRole('button', { name: 'Record a voice-over' }).click()
    await side().getByText(/Recording 0:01/).waitFor()
    await side().getByRole('button', { name: 'Discard' }).click()
    await side().getByRole('button', { name: 'Record a voice-over' }).waitFor()
    equal([(await doc(page)).audio.length, await page.evaluate(() => window.__mic.getTracks().every((t) => t.readyState === 'ended'))], [1, true], 'nothing kept')
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
    await side().getByRole('button', { name: 'Record a voice-over' }).click()
    await page.getByText(/may not use your microphone/).waitFor()
  })
}
