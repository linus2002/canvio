import { check, download, equal, media, newDesign, until, upload } from '../helpers.mjs'

const doc = (page) => page.evaluate(async () => (await __mod('/src/features/video/store.ts')).useVideo.getState().doc)
const seek = (page, t) => page.evaluate(async (t) => { (await __mod('/src/features/video/store.ts')).getPlayer().seek(t) }, t)
const load = (page, d) => page.evaluate(async (d) => { const { change } = await __mod('/src/features/video/store.ts'), { normalize } = await __mod('/src/features/video/rows.ts'); change(normalize(d), null) }, d)
const card = (id, color, out) => ({ id, kind: 'color', color, name: id, in: 0, out, sourceDuration: out, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 } })
const long = (d) => d.clips.reduce((n, c) => n + c.out - c.in, 0), near = (a, b, e = 0.15) => Math.abs(a - b) <= e
const tab = (page, name) => page.getByRole('radio', { name, exact: true }).click()

/** Reads a sound file with the browser's own decoder. */
const listen = (page, data) => page.evaluate(async (b64) => {
  const a = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer), d = a.getChannelData(0)
  const loud = (from, to) => { let n = 0; for (let i = Math.floor(from * 48000); i < to * 48000; i++) n = Math.max(n, Math.abs(d[i] ?? 0)); return n }
  return { seconds: a.duration, first: loud(0.2, 1.6), middle: loud(2.4, 3.6), channels: a.numberOfChannels }
}, data.toString('base64'))

export default async function ({ page }, step) {
  let sound
  await step('a video with a sound, a title and three cards', async () => {
    await newDesign(page, 'TikTok video')
    const files = await media(page)
    await tab(page, 'Media')
    await upload(page, [files['photo.png'], files['tone.wav']])
    const ids = await until(() => page.evaluate(async () => { const { useLibrary } = await __mod('/src/stores/library.ts'), a = useLibrary.getState().assets, s = a.find((x) => x.type === 'audio'), p = a.find((x) => x.name === 'photo.png'); return s && p && { s: s.id, p: p.id } }), 'both files')
    sound = ids
    await load(page, {
      background: '#000000', clips: [card('A', '#7100d6', 4), card('B', '#ffd84d', 4), card('C', '#3377cc', 4)],
      overlays: [{ id: 'T', kind: 'text', text: 'Hello', start: 9, end: 11, x: 0.5, y: 0.5, width: 0.5, fontFamily: 'Poppins', fontSize: 60, fontWeight: 700, color: '#ffffff', align: 'center', opacity: 1, effect: 'none' }],
      audio: [{ id: 'S', assetId: ids.s, name: 'tone', start: 0, in: 0, out: 2, sourceDuration: 2, volume: 1, fadeIn: 0, fadeOut: 0 }],
    })
    equal(long(await doc(page)), 12, 'twelve seconds')
  })

  await step('cut out a part, with the mouse-free way, and take it back', async () => {
    await seek(page, 3)
    await page.getByRole('button', { name: 'Cut out a part' }).click()
    const bar = page.getByRole('group', { name: 'Cut out a part' })
    await bar.waitFor()
    await seek(page, 3)
    await bar.getByRole('button', { name: 'Start at playhead' }).click()
    await seek(page, 6)
    await bar.getByRole('button', { name: 'End at playhead' }).click()
    equal([await bar.getByTestId('cut-from').textContent(), await bar.getByTestId('cut-to').textContent()], ['0:03.0', '0:06.0'], 'what goes')
    await page.getByRole('slider', { name: 'End of the part' }).press('Shift+ArrowRight')
    equal(await bar.getByTestId('cut-to').textContent(), '0:07.0', 'moved with the keys')
    await bar.getByRole('button', { name: 'Cut out', exact: true }).click()
    const d = await doc(page)
    check(near(long(d), 8), `eight seconds left: ${long(d)}`)
    check(near(d.overlays[0].start, 5) && near(d.overlays[0].end, 7), `the title moved along: ${d.overlays[0].start}`)
    equal(await bar.count(), 0, 'the bar is gone')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    check(near(long(await doc(page)), 12), 'undone')
  })

  await step('drag the edges of the part', async () => {
    await seek(page, 1)
    await page.getByRole('button', { name: 'Cut out a part' }).click()
    const edge = await page.getByRole('slider', { name: 'End of the part' }).boundingBox(), was = Number(await page.getByRole('slider', { name: 'End of the part' }).getAttribute('aria-valuenow'))
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 60); await page.mouse.down(); await page.mouse.move(edge.x + 60, edge.y + 60, { steps: 5 }); await page.mouse.up()
    check(Number(await page.getByRole('slider', { name: 'End of the part' }).getAttribute('aria-valuenow')) > was + 0.3, 'it followed the mouse')
    await page.getByRole('group', { name: 'Cut out a part' }).getByRole('button', { name: 'Cancel' }).click()
    check(near(long(await doc(page)), 12), 'cancelling changes nothing')
  })

  await step('an intro and an outro', async () => {
    await tab(page, 'Text')
    await page.getByRole('button', { name: 'Add intro' }).click()
    let d = await doc(page)
    check(near(long(d), 15) && d.clips[0].name === 'Intro', 'three seconds in front')
    check(near(d.overlays.find((o) => o.id === 'T').start, 12), 'the title waits for it')
    check(near(d.audio[0].start, 3), 'the sound too')
    await page.getByRole('button', { name: 'Add outro' }).click()
    d = await doc(page)
    check(near(long(d), 18) && d.clips.at(-1).name === 'Outro', 'three at the end')
    check(d.overlays.some((o) => o.text === 'Thank you for watching' && near(o.start, 15)), 'with words on it')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click()
    check(near(long(await doc(page)), 12), 'both undone')
  })

  await step('a picture as a watermark', async () => {
    await page.evaluate(async (id) => {
      const { change, useVideo } = await __mod('/src/features/video/store.ts'), { normalize } = await __mod('/src/features/video/rows.ts'), { doc } = useVideo.getState()
      change(normalize({ ...doc, overlays: [...doc.overlays, { id: 'P', kind: 'image', assetId: id, name: 'photo.png', start: 2, end: 4, x: 0.5, y: 0.5, width: 0.6, ratio: 0.625, opacity: 1, effect: 'fade' }] }), { type: 'overlay', id: 'P' })
    }, sound.p)
    await page.getByRole('button', { name: 'Use as a watermark' }).click()
    const o = (await doc(page)).overlays.find((x) => x.id === 'P')
    check(o.start === 0 && near(o.end, 12) && o.x > 0.8 && o.y < 0.2 && o.width <= 0.15, `small, in the corner, all the time: ${JSON.stringify(o)}`)
  })

  await step('download only the sound, as M4A and as WAV', async () => {
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Sound only' }).click()
    equal(await dialog.getByLabel('Resolution').count(), 0, 'no picture settings')
    const m4a = await download(page, () => dialog.getByRole('button', { name: 'Download M4A' }).click())
    check(m4a.name.endsWith('.m4a') && m4a.data.subarray(4, 8).toString() === 'ftyp', m4a.name)
    const a = await listen(page, m4a.data)
    check(near(a.seconds, 12, 0.2) && a.first > 0.1 && a.middle < 0.02, `m4a ${JSON.stringify(a)}`)
    if (!(await dialog.count())) await page.getByRole('button', { name: 'Download', exact: true }).click()
    await dialog.getByRole('radio', { name: 'Sound only' }).click()
    await dialog.getByRole('radio', { name: 'WAV' }).click()
    const wav = await download(page, () => dialog.getByRole('button', { name: 'Download WAV' }).click())
    check(wav.name.endsWith('.wav') && wav.data.subarray(0, 4).toString() === 'RIFF', wav.name)
    const b = await listen(page, wav.data)
    check(near(b.seconds, 12, 0.1) && b.first > 0.1 && b.middle < 0.005, `wav ${JSON.stringify(b)}`)
  })

  await step('subtitles out, and in again', async () => {
    await page.evaluate(async () => { const { addHeard } = await __mod('/src/features/video/store.ts'); addHeard([{ start: 1, end: 2.5, text: 'First words' }, { start: 3, end: 4.25, text: 'Then <these> & those' }]) })
    if (!(await page.getByRole('dialog').count())) await page.getByRole('button', { name: 'Download', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Subtitles' }).click()
    const srt = await download(page, () => dialog.getByRole('button', { name: 'Download SRT' }).click()), vtt = await download(page, () => dialog.getByRole('button', { name: 'Download VTT' }).click())
    check(srt.data.toString().includes('00:00:01,000 --> 00:00:02,500') && srt.data.toString().includes('First words'), srt.data.toString())
    check(vtt.data.toString().startsWith('WEBVTT') && vtt.data.toString().includes('00:00:03.000 --> 00:00:04.250'), vtt.data.toString())
    const cues = await page.evaluate(async (t) => (await __mod('/src/features/video/subtitles.ts')).parseSubtitles(t), vtt.data.toString())
    equal(cues.map((c) => [c.start, c.end, c.text]), [[1, 2.5, 'First words'], [3, 4.25, 'Then <these> & those']], 'the same when read back')
    await page.keyboard.press('Escape')
  })

  await step('subtitles from speech: says so without a service, and sends only the voice to one', async () => {
    await tab(page, 'Text')
    await page.getByRole('radiogroup', { name: 'Kind of text' }).getByRole('radio', { name: 'Subtitles' }).click()
    await page.getByText('Subtitles from speech need a speech service').waitFor()
    const got = await page.evaluate(async () => {
      const { hear } = await __mod('/src/features/video/speech.ts'), { useVideo } = await __mod('/src/features/video/store.ts')
      const sent = [], ai = { transcribe: async (b) => { const d = new DataView(await b.arrayBuffer()); sent.push({ type: b.type, rate: d.getUint32(24, true), channels: d.getUint16(22, true), seconds: (b.size - 44) / 2 / d.getUint32(24, true) }); return [{ start: 0.5, end: 1.5, text: 'Heard' }, { start: 500, end: 501, text: 'Too late' }] } }
      return { cues: await hear(useVideo.getState().doc, ai, new AbortController().signal), sent }
    })
    equal(got.cues, [{ start: 0.5, end: 1.5, text: 'Heard' }], 'only lines inside the sound')
    check(got.sent.length === 1 && got.sent[0].type === 'audio/wav' && got.sent[0].channels === 1 && near(got.sent[0].seconds, 12, 0.1), JSON.stringify(got.sent))
  })
}
