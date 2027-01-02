import { BASE, check, equal, near, until } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
const doc = (page) => page.evaluate(async (s) => (await __mod(s)).useVideo.getState().doc, S)
const assets = (page) => page.evaluate(async () => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.filter((a) => !a.hidden).map(({ name, type, mime, duration, width }) => ({ name, type, mime, duration, width })))
const put = (page, d) => page.evaluate(async ([s, d]) => { const m = await __mod(s); m.change({ ...m.useVideo.getState().doc, clips: [], overlays: [], audio: [], ...d }, null) }, [S, d])
const add = (page, name) => page.evaluate(async ([s, name]) => { const m = await __mod(s), a = (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((x) => x.name === name); m.addMedia([a]) }, [S, name])
/** How loud the finished sound is in each tenth of a second, and its very loudest sample. */
const loud = (page) => page.evaluate(async (s) => {
  const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts')
  const b = await exportVideo({ doc, width: 64, height: 64, fps: 10, format: 'wav', quality: 'good', onProgress: () => {}, signal: new AbortController().signal })
  const d = (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await b.arrayBuffer())).getChannelData(0), out = []
  let top = 0
  for (let i = 0; i < d.length; i += 4800) { let m = 0; for (let k = i; k < Math.min(d.length, i + 4800); k++) m = Math.max(m, Math.abs(d[k])); out.push(Math.round(m * 1000) / 1000); top = Math.max(top, m) }
  return { out, top }
}, S)

/** A three second film whose tone grows louder, in every kind of file, and a voice that speaks in the middle second. */
const makeFiles = async (page) => {
  const out = await page.evaluate(async () => {
    const mb = await import(/"([^"]*mediabunny[^"]*)"/.exec(await (await fetch('/src/editor/export/movie.ts')).text())[1])
    const { encodeMp4 } = await __mod('/src/editor/export/movie.ts'), b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
    const tone = (f) => { const a = new AudioBuffer({ length: 48000 * 3, sampleRate: 48000, numberOfChannels: 2 }); for (const ch of [0, 1]) a.getChannelData(ch).forEach((_, i, d) => { d[i] = Math.sin(i * 0.05) * f(i / 48000) }); return a }
    const grow = tone((t) => 0.1 + t * 0.25), base = { width: 320, height: 180, fps: 30, duration: 3, quality: 'best', signal: new AbortController().signal, onProgress: () => {} }
    const mp4 = await encodeMp4({ ...base, audio: grow, draw: (g, t) => { g.fillStyle = t < 1.5 ? '#c02030' : '#2030c0'; g.fillRect(0, 0, 320, 180) } })
    const to = async (src, format, o = {}) => { const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(src) }), output = new mb.Output({ format, target: new mb.BufferTarget() }); const c = await mb.Conversion.init({ input, output, showWarnings: false, ...o }); await c.execute(); return new Blob([output.target.buffer]) }
    const wav = (a) => { const n = a.length, v = new DataView(new ArrayBuffer(44 + n * 4)), w = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 192000, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true); for (let i = 0; i < n; i++) for (const c of [0, 1]) v.setInt16(44 + i * 4 + c * 2, a.getChannelData(c)[i] * 32767, true); return new Blob([v]) }
    const sound = wav(grow), no = { video: { discard: true } }
    return {
      'phone.mov': await b64(await to(mp4, new mb.MovOutputFormat(), { audio: { codec: 'pcm-s16' } })), 'plain.mkv': await b64(await to(mp4, new mb.MkvOutputFormat())), 'camera.ts': await b64(await to(mp4, new mb.MpegTsOutputFormat())), 'small.webm': await b64(await encodeMp4({ ...base, container: 'webm', audio: grow, draw: (g) => { g.fillStyle = '#20c030'; g.fillRect(0, 0, 320, 180) } })),
      'song.aac': await b64(await to(mp4, new mb.AdtsOutputFormat(), no)), 'song.ogg': await b64(await to(sound, new mb.OggOutputFormat(), { audio: { codec: 'opus' } })), 'grow.mp4': await b64(mp4), 'grow.wav': await b64(sound),
      'voice.wav': await b64(wav(tone((t) => (t >= 1 && t < 2 ? 0.3 : 0)))), 'music.wav': await b64(wav(tone(() => 0.5))), 'full.wav': await b64(wav(tone(() => 0.95))),
    }
  })
  return Object.entries(out).map(([name, d]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(d, 'base64') }))
}

export default async function ({ page }, step) {
  let files
  await step('films and sounds of every kind go in', async () => {
    await page.goto(`${BASE}/videos`)
    await page.getByRole('button', { name: /Landscape/ }).first().click()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
    files = await makeFiles(page)
    await page.locator('input[type=file]').first().setInputFiles(files)
    const list = await until(async () => { const l = await assets(page); return l.length >= files.length && l }, 'all in the library', 60000)
    const of = (n) => list.find((a) => a.name.startsWith(n)) ?? {}
    equal([of('phone').mime, of('plain').mime, of('camera').mime, of('song.m4a').mime, of('song.weba').mime], ['video/mp4', 'video/mp4', 'video/mp4', 'audio/mp4', 'audio/webm'], 'kinds')
    for (const n of ['phone', 'plain', 'camera', 'song.m4a', 'song.weba']) check(Math.abs(of(n).duration - 3) < 0.12, `${n} is three seconds: ${of(n).duration}`)
    equal(of('phone').width, 320, 'size')
  })
  await step('the sound of a film is still there after it was turned into another kind', async () => {
    for (const n of ['phone.mp4', 'plain.mp4', 'camera.mp4']) { await put(page, {}); await add(page, n); const { out } = await loud(page); check(near([out[5], out[15], out[25]], [0.24, 0.49, 0.74], 0.06), `${n}: ${out.join(' ')}`) }
  })
  await step('a film turned around keeps all of its sound', async () => {
    await put(page, {}); await add(page, 'grow.mp4')
    await page.getByRole('button', { name: 'Reverse', exact: true }).click()
    await until(async () => (await doc(page)).clips[0].reversed, 'turned around', 60000)
    const { out } = await loud(page)
    check(near([out[5], out[15], out[25]], [0.74, 0.49, 0.24], 0.07), `loud to quiet: ${out.join(' ')}`)
  })
  await step('loud sounds together do not clip, and quiet parts stay as they are', async () => {
    await put(page, {}); for (const n of ['full.wav', 'voice.wav']) { await page.evaluate(async (s) => { (await __mod(s)).getPlayer().seek(0) }, S); await add(page, n) }
    await page.evaluate(async (s) => { const m = await __mod(s), { doc } = m.useVideo.getState(); m.change({ ...doc, audio: doc.audio.map((a) => ({ ...a, start: 0, volume: 1 })) }) }, S)
    const { out, top } = await loud(page)
    check(top <= 0.985, `never above the top: ${top}`); check(out[5] > 0.93 && out[25] > 0.93, `as loud as before where there is room: ${out.join(' ')}`)
  })
  await step('music goes down for a voice', async () => {
    await put(page, {}); await add(page, 'voice.wav'); await add(page, 'music.wav')
    await page.evaluate(async (s) => { const m = await __mod(s), { doc } = m.useVideo.getState(); m.change({ ...doc, audio: doc.audio.map((a) => ({ ...a, start: 0, volume: a.name.startsWith('music') ? 1 : 0.2, ...(a.name.startsWith('music') ? { duck: 0.8 } : {}) })) }) }, S)
    const { out } = await loud(page)
    check(out[3] > 0.45 && out[28] > 0.45, `at its own volume before and after: ${out.join(' ')}`); check(Math.max(...out.slice(11, 19)) < 0.2, `quiet while someone speaks: ${out.join(' ')}`)
  })
}
