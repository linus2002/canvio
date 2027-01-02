import { BASE, check, equal, exportAs, near, objects, panel, newDesign, pixels, ready, saved, state, until } from '../helpers.mjs'

/* The size of a photo: room around it, pixels, enlarging and cropping; and what the finished files say about themselves. */
export default async function ({ page }, step) {
  const lab = page.getByRole('dialog', { name: 'Photo workspace' }), side = page.getByRole('complementary', { name: 'Edit photo' }), press = (name) => lab.getByRole('button', { name, exact: true }).click()
  const open = async () => { if (!(await side.isVisible())) await page.getByRole('button', { name: 'Edit photo' }).first().click(); await side.getByRole('button', { name: 'Size', exact: true }).click(); await lab.getByTestId('photo-bench').waitFor(); await page.waitForTimeout(200) }
  const done = async () => { await press('Done'); await lab.waitFor({ state: 'detached' }); await page.waitForTimeout(500) }
  const idle = () => until(() => page.evaluate(() => !window.__lab.busy), 'the work is done', 90000)
  const size = () => page.evaluate(() => [window.__lab.w, window.__lab.h])
  const field = async (where, name, v) => { const f = where.getByLabel(new RegExp('^' + name)).first(); await f.fill(String(v)); await f.press('Enter') }
  /** A photo of sky, hills and a red ball, with the place it was taken in its camera details. */
  const photo = (w, h) => page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#4f9be8'); s.addColorStop(0.6, '#cfe6fb'); g.fillStyle = s; g.fillRect(0, 0, w, h)
    g.fillStyle = '#4c9a3f'; g.fillRect(0, h * 0.7, w, h * 0.3); let r = 7; for (let i = 0; i < 900; i++) { r = (r * 16807) % 2147483647; g.fillStyle = i % 2 ? '#3f8a35' : '#5cae4c'; g.fillRect(r % w, h * 0.7 + ((r >> 8) % Math.ceil(h * 0.3)), w / 200, h / 60) }
    g.fillStyle = '#d02020'; g.beginPath(); g.arc(w / 2, h * 0.5, h * 0.15, 0, 7); g.fill()
    const b = atob(c.toDataURL('image/jpeg', 0.95).split(',')[1]), note = 'Exif\0\0GPS 52.37 4.89', app = String.fromCharCode(0xff, 0xe1, 0, note.length + 2) + note
    return btoa(b.slice(0, 2) + app + b.slice(2))
  }, [w, h])
  const start = async (name, w, h) => { await page.goto(`${BASE}/photos`); await page.getByTestId('studio-import').setInputFiles([{ name, mimeType: 'image/jpeg', buffer: Buffer.from(await photo(w, h), 'base64') }]); await page.waitForURL(/\/design\//); await ready(page); await side.waitFor() }
  const like = (got, want, what, by = 24) => check(near(got, want, by), `${what}: ${got}, expected ${want}`)
  page.setDefaultTimeout(8000)

  await step('room is filled from the photo, and the page grows with it', async () => {
    await page.goto(`${BASE}/photos`); await start('ball.jpg', 800, 600)
    await open(); await press('16:9'); await press('Add room'); await idle()
    equal(await size(), [1067, 600], 'the shape of a wide screen')
    await done()
    const s = await state(page)
    equal([s.width, s.height], [1067, 600], 'the page'); const [o] = await objects(page); equal([Math.round(o.width), Math.round(o.height)], [1067, 600], 'the photo fills it')
    const f = await exportAs(page, 'PNG'), p = await pixels(page, f.data, 'image/png', [[0.5, 0.5], [0.03, 0.05], [0.97, 0.05], [0.03, 0.9], [0.97, 0.9]])
    like(p.at[0], [208, 32, 32], 'the ball is still in the middle')
    for (const i of [1, 2]) check(p.at[i][2] > 200 && p.at[i][0] < 140, `new sky is blue: ${p.at[i]}`)
    for (const i of [3, 4]) check(p.at[i][1] > p.at[i][2] + 40, `new grass is green: ${p.at[i]}`)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await until(async () => (await state(page)).width === 800 && Math.round((await objects(page))[0].width) === 800, 'one undo brings the page and the photo back')
    await page.getByRole('button', { name: 'Redo', exact: true }).click(); await until(async () => (await state(page)).width === 1067, 'and forth again')
  })

  await step('on a page with more on it, what was there stays in its place', async () => {
    await newDesign(page, 'Social media post'); await panel(page, 'Uploads'); await page.getByRole('button', { name: 'Add ball.jpg', exact: true }).first().click()
    await until(async () => (await objects(page)).length === 1, 'the photo')
    await page.evaluate(() => { const e = window.__editor, o = e.canvas.getObjects()[0]; o.set({ angle: 30 }); o.setCoords(); e.crop({ x: 200, y: 100, width: 400, height: 400 }) }); await page.waitForTimeout(400)
    /** Where the middle of the ball is on the page. */
    const ball = () => page.evaluate(() => { const o = window.__editor.canvas.getObjects()[0], l = o.__ball ?? null, m = o.calcTransformMatrix(), e = o.getOriginalSize(), fx = l ? l[0] : e.width / 2, fy = l ? l[1] : e.height / 2, x = fx - o.cropX - o.width / 2, y = fy - o.cropY - o.height / 2; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map(Math.round) })
    const was = await ball()
    await open(); await field(lab, 'Left', 200); await field(lab, 'Top', 100); await lab.getByRole('radio', { name: 'Colour' }).click(); await press('Add room'); equal(await size(), [1000, 700], 'more room'); await done()
    await page.evaluate(() => { window.__editor.canvas.getObjects()[0].__ball = [600, 400] })
    const now = await ball()
    check(Math.hypot(now[0] - was[0], now[1] - was[1]) < 3, `the ball stayed: ${was} and ${now}`)
    equal([(await state(page)).width, (await state(page)).height].join(), '1080,1080', 'the page keeps its size')
  })

  await step('fewer pixels, and twice as many drawn by the model', async () => {
    await start('small.jpg', 200, 150); await open()
    await field(lab, 'Width', 100); equal(await size(), [100, 75], 'half')
    const width = lab.getByLabel(/^Width/).first(); await width.fill('50'); await width.press('Escape'); equal([await width.inputValue(), ...(await size())], ['100', 100, 75], 'Escape takes back what was typed, and the workspace stays'); check(await lab.isVisible(), 'still open')
    await width.press('ArrowUp'); equal(await size(), [101, 76], 'an arrow key adds one'); await lab.getByRole('button', { name: 'Undo' }).click()
    await lab.getByRole('button', { name: 'Undo' }).click(); equal(await size(), [200, 150], 'taken back')
    await press('2× larger'); await idle(); equal(await size(), [400, 300], 'twice as large')
    like(await page.evaluate(() => [...window.__lab.work.getContext('2d').getImageData(200, 150, 1, 1).data]), [208, 32, 32], 'the colours are right')
    await done(); const s = await state(page), [o] = await objects(page)
    equal([s.width, s.height, Math.round(o.width)], [200, 150, 200], 'more pixels in the same place')
    equal(await page.evaluate(() => window.__editor.canvas.getObjects()[0].getOriginalSize().width), 400, 'pixels')
    await saved(page)
  })

  await step('a crop can be typed', async () => {
    await page.evaluate(async () => { const { useEditor } = await window.__mod('/src/stores/editor.ts'); useEditor.setState({ dialog: 'crop' }) })
    const d = page.getByRole('dialog', { name: 'Crop photo' })
    await d.getByRole('button', { name: '2:3' }).click(); await field(d, 'Height', 150); equal(await d.getByLabel(/^Width/).first().inputValue(), '100', 'the shape is kept')
    await d.getByRole('button', { name: 'Free' }).click(); await field(d, 'Width', 120); await d.getByRole('button', { name: 'Apply crop' }).click()
    equal(await page.evaluate(() => { const o = window.__editor.canvas.getObjects()[0]; return [o.width, o.height] }), [120, 150], 'cropped')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
  })

  await step('files carry what was chosen, and nothing of the camera', async () => {
    const say = async (d) => { const t = d.getByText('Print size and details in the file'); if (!(await d.getByLabel('Author').isVisible())) await t.click(); await field(d, 'Resolution', 300); await d.getByLabel('Author').fill('Ana Šimić'); await d.getByLabel('Copyright').fill('© Ana') }
    for (const [f, type, mark] of [['WebP', 'image/webp', 'WEBP'], ['PNG', 'image/png', 'pHYs'], ['JPG', 'image/jpeg', 'JFIF']]) {
      const { data, name } = await exportAs(page, f, say)
      check(name.endsWith(f.toLowerCase()), name)
      check([mark, 'Ana Šimić', '© Ana'].every((t) => data.includes(Buffer.from(t))), `${f} has its details`); check(!data.includes('GPS 52'), `${f} says nothing of the place`)
      const p = await pixels(page, data, type, [[0.5, 0.5]]); equal([p.width, p.height], [200, 150], `${f} still opens`); like(p.at[0], [208, 32, 32], f)
    }
    await newDesign(page, 'Social media post'); await panel(page, 'Uploads'); await page.getByRole('button', { name: 'Add ball.jpg', exact: true }).first().click(); await until(async () => (await objects(page)).length === 1, 'the photo')
    const svg = (await exportAs(page, 'SVG')).data.toString(), inside = Buffer.from(/data:image\/jpeg;base64,([^"]+)/.exec(svg)[1], 'base64')
    check(inside.length > 5000 && !inside.includes('GPS'), 'the photo in an SVG says nothing of the place')
  })
}
