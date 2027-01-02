import { BASE, check, equal, near, until } from '../helpers.mjs'

const S = '/src/features/video/store.ts'
const doc = (page) => page.evaluate(async (s) => (await __mod(s)).useVideo.getState().doc, S)
const seek = (page, t) => page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
/** What the finished video shows at some moments: the share of light points in each of `rows` strips from top to bottom. */
const look = (page, times, rows = 6) => page.evaluate(async ([s, times, rows]) => {
  const { doc, width, height } = (await __mod(s)).useVideo.getState(), { pictureAt } = await __mod('/src/features/video/exportVideo.ts'), out = []
  for (const t of times) {
    const c = await pictureAt(doc, width, height, t), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, sum = Array(rows).fill(0)
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4] > 150) sum[Math.floor((y * rows) / c.height)]++
    out.push(sum)
  }
  return out
}, [S, times, rows])

/** An animated GIF: red for half a second, then blue for half a second. */
function gif() {
  const u16 = (n) => [n & 255, n >> 8], frame = (i) => {
    // Every pixel the same colour, with a clear code before each so the code size stays three bits.
    const bits = []; for (let k = 0; k < 64; k++) bits.push(4, i); bits.push(5)
    const bytes = []; let acc = 0, n = 0; for (const b of bits) { acc |= b << n; n += 3; while (n >= 8) { bytes.push(acc & 255); acc >>= 8; n -= 8 } } if (n) bytes.push(acc & 255)
    return [0x21, 0xf9, 4, 0, ...u16(50), 0, 0, 0x2c, ...u16(0), ...u16(0), ...u16(8), ...u16(8), 0, 2, bytes.length, ...bytes, 0]
  }
  return Buffer.from([...Buffer.from('GIF89a'), ...u16(8), ...u16(8), 0x91, 0, 0, 220, 20, 30, 20, 40, 220, 0, 0, 0, 0, 0, 0, 0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0, ...frame(0), ...frame(1), 0x3b])
}

export default async function ({ page }, step) {
  const side = () => page.getByRole('complementary', { name: 'Media' }), set = () => page.getByRole('complementary', { name: /settings/ })
  const tab = (name) => page.getByRole('radiogroup', { name: 'Library' }).getByRole('radio', { name, exact: true }).click()
  await step('a moving GIF moves, in the preview and in the finished video', async () => {
    await page.goto(`${BASE}/videos`)
    await page.getByRole('button', { name: /Landscape/ }).first().click()
    await page.locator('canvas[aria-label="Video preview"]').waitFor()
    await page.locator('input[type=file]').first().setInputFiles({ name: 'blink.gif', mimeType: 'image/gif', buffer: gif() })
    await side().getByRole('button', { name: /blink/ }).first().click()
    await until(async () => (await doc(page)).clips.length === 1, 'the clip')
    const shown = (t) => page.evaluate(async ([s, t]) => { const { getPlayer } = await __mod(s), p = getPlayer(); p.seek(t); return [...p.canvas.getContext('2d').getImageData(p.canvas.width / 2, p.canvas.height / 2, 1, 1).data].slice(0, 3) }, [S, t])
    await until(async () => near(await shown(0.75), [20, 40, 220], 12), 'blue in the second half')
    check(near(await shown(0.25), [220, 20, 30], 12) && near(await shown(1.25), [220, 20, 30], 12) && near(await shown(1.75), [20, 40, 220], 12), 'it starts over')
    const film = await page.evaluate(async (s) => {
      const { doc } = (await __mod(s)).useVideo.getState(), { exportVideo } = await __mod('/src/features/video/exportVideo.ts'), b = await exportVideo({ doc, width: 320, height: 180, fps: 10, format: 'mp4', quality: 'best', onProgress: () => {}, signal: new AbortController().signal })
      const v = document.createElement('video'), c = document.createElement('canvas'), g = c.getContext('2d'), out = []; v.muted = true; v.src = URL.createObjectURL(b); await new Promise((ok) => { v.onloadeddata = ok })
      for (const t of [0.25, 0.75, 1.25, 1.75]) { v.currentTime = t; await new Promise((ok) => { v.onseeked = ok }); g.drawImage(v, 0, 0, 8, 8); out.push(g.getImageData(4, 4, 1, 1).data[0] > 120 ? 'red' : 'blue') }
      return out
    }, S)
    equal(film, ['red', 'blue', 'red', 'blue'], 'in the file')
  })
  const plain = (o) => page.evaluate(async ([s, o]) => {
    const m = await __mod(s), { colorClip } = await __mod('/src/features/video/make.ts'), { doc } = m.useVideo.getState(), t = doc.tracks.find((x) => x.kind === 'text')
    m.change({ ...doc, clips: [{ ...colorClip('#000000'), out: 6, sourceDuration: 6 }], audio: [], overlays: o ? [{ id: 'x', kind: 'text', track: t.id, start: 0, end: 6, x: 0.5, y: 0.5, width: 0.9, opacity: 1, effect: 'none', text: 'One two three', fontFamily: 'Poppins', fontWeight: 700, fontSize: 90, color: '#ffffff', ...o }] : [] }, o ? { type: 'overlay', id: 'x' } : null)
  }, [S, o])
  const total = (r) => r.reduce((a, b) => a + b, 0)
  await step('letters can be spaced, outlined and given a shadow, from the panel', async () => {
    await plain({})
    const [before] = await look(page, [1])
    await set().getByText('Spacing, outline and shadow').click()
    const pull = (name, v) => set().getByRole('slider', { name, exact: true }).fill(String(v))
    await pull('Outline', 0.1); await pull('Letter spacing', 0.3); await pull('Shadow', 0.5)
    const o = (await doc(page)).overlays[0]
    equal([o.outline, o.spacing, o.shade], [{ width: 0.1, color: '#1b1226' }, 0.3, 0.5], 'kept')
    const width = () => page.evaluate(async (s) => { const { doc, width, height } = (await __mod(s)).useVideo.getState(), c = await (await __mod('/src/features/video/exportVideo.ts')).pictureAt(doc, width, height, 1), d = c.getContext('2d').getImageData(0, c.height / 2, c.width, 1).data; let a = c.width, b = 0; for (let x = 0; x < c.width; x++) if (d[x * 4] > 150) { a = Math.min(a, x); b = x } return [a / c.width, b / c.width] }, S)
    const wide = await width()
    await pull('Letter spacing', 0)
    const close = await width()
    check(wide[1] - wide[0] > (close[1] - close[0]) * 1.3 && Math.abs(wide[0] + wide[1] - 1) < 0.03, `wider, and still in the middle: ${wide} ${close}`)
    await set().getByRole('button', { name: 'Outline colour' }).waitFor()
    await plain({ outline: { width: 0.1, color: '#ffffff' } })
    check(total((await look(page, [1]))[0]) > total(before) * 1.3, 'an outline makes the letters heavier')
  })
  await step('words come one by one, and credits roll through the whole picture', async () => {
    await plain({ effect: 'words' })
    const [a, b, c, d] = (await look(page, [0.02, 0.3, 0.45, 2])).map(total)
    check(a < d * 0.1 && b > a && c > b && d > c, `more and more: ${[a, b, c, d]}`)
    await plain(null)
    await tab('Text')
    await side().getByRole('button', { name: 'Add end credits' }).click()
    const v = await doc(page), o = v.overlays.find((x) => x.role === 'credits'), long = o.end - o.start
    check(o.start > 5.9 && v.clips.length === 2, 'after the video')
    const [early, mid, late] = await look(page, [o.start + long * 0.12, o.start + long * 0.5, o.end - long * 0.06])
    check(early[0] + early[1] === 0 && early[5] > 0 && total(mid) > 0 && late[4] + late[5] === 0, `from the bottom to the top: ${JSON.stringify([early, mid, late])}`)
  })
  await step('a speech bubble points where it is told to', async () => {
    await plain({ background: '#ffffff', color: '#000000', fontSize: 60 })
    const box = await look(page, [1], 60)
    await plain({ background: '#ffffff', color: '#000000', fontSize: 60, tail: 'left' })
    const tail = await look(page, [1], 60)
    check(tail[0].filter(Boolean).length > box[0].filter(Boolean).length + 1, 'it has a tail below the box')
  })
  await step('two languages: written in a list, moved, hidden and downloaded on their own', async () => {
    await plain(null); await tab('Text'); await seek(page, 0); await page.getByRole('radiogroup', { name: 'Kind of text' }).getByRole('radio', { name: 'Subtitles' }).click()
    await side().getByRole('button', { name: 'Add subtitle', exact: true }).click()
    await side().getByRole('textbox', { name: 'Subtitle at 0.0 s' }).fill('Hello')
    await page.waitForTimeout(400)
    await side().getByRole('button', { name: 'Add subtitle', exact: true }).click()
    await side().getByRole('textbox', { name: 'Subtitle at 2.0 s' }).fill('How are you?')
    await side().getByRole('button', { name: 'New subtitles in another language' }).click()
    await page.getByRole('dialog').getByRole('textbox').fill('Filipino'); await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
    await seek(page, 0.5)
    await side().getByRole('button', { name: 'Add subtitle', exact: true }).click()
    await side().getByRole('textbox', { name: 'Subtitle at 0.5 s' }).fill('Kumusta')
    await page.waitForTimeout(400)
    const d = await doc(page), sets = d.tracks.filter((t) => t.subtitles).map((t) => t.name)
    equal([sets, d.overlays.map((o) => [o.text, o.start, o.end])], [['Subtitles', 'Filipino'], [['Hello', 0, 2], ['How are you?', 2, 4], ['Kumusta', 0.5, 2.5]]], 'two sets')
    await side().getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('menuitem', { name: 'Move all in time' }).click()
    await page.getByRole('dialog').getByRole('textbox').fill('1,5'); await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click()
    await until(async () => (await doc(page)).overlays.find((o) => o.text === 'Kumusta').start === 2, 'later')
    equal((await doc(page)).overlays[0].start, 0, 'the other language stays')
    await side().getByRole('button', { name: 'Hide Filipino' }).click()
    const down = page.waitForEvent('download')
    await side().getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('menuitem', { name: 'Download SRT' }).click()
    const f = await down, text = (await (await f.createReadStream()).toArray()).join('')
    check(/Filipino\.srt$/.test(f.suggestedFilename()) && text.includes('00:00:02,000 --> 00:00:04,000\nKumusta') && !text.includes('Hello'), `only that one: ${text}`)
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await page.getByRole('radio', { name: 'Subtitles' }).last().click()
    await page.getByText(/^2 subtitles\./).waitFor()
    await page.getByLabel('Which subtitles').selectOption({ label: 'Filipino (hidden)' })
    await page.getByText(/^1 subtitle\./).waitFor()
  })
}
