import { BASE, check, equal, near, objects, ready, saved, until } from '../helpers.mjs'

/* Around the photo workspace: work that was interrupted, edited photos in the library and in other projects, and templates. */
export default async function ({ page }, step) {
  const lab = page.getByRole('dialog', { name: 'Photo workspace' }), side = page.getByRole('complementary', { name: 'Edit photo' }), press = (name) => lab.getByRole('button', { name, exact: true }).click()
  page.setDefaultTimeout(8000)
  page.on('dialog', (d) => void d.accept().catch(() => undefined))
  const open = async (what) => { if (!(await side.isVisible())) await page.getByRole('button', { name: 'Edit photo' }).first().click(); await side.getByRole('button', { name: what, exact: true }).click(); await lab.getByTestId('photo-bench').waitFor(); await page.waitForTimeout(200) }
  const done = async () => { await press('Done'); await lab.waitFor({ state: 'detached' }); await page.waitForTimeout(300) }
  const idle = (ms = 30000) => until(() => page.evaluate(() => !window.__lab.busy), 'the work is done', ms)
  const at = (x, y) => page.evaluate(([x, y]) => [...window.__lab.work.getContext('2d').getImageData(Math.round(window.__lab.w * x), Math.round(window.__lab.h * y), 1, 1).data], [x, y])
  const assets = () => page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().assets.map(({ id, name, width, height, alpha, hidden, mime }) => ({ id, name, width, height, alpha: !!alpha, hidden: !!hidden, mime })))
  const photo = (w = 800, h = 600) => page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#9fd0f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#c83232'; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1] }, [w, h])
  const start = async (name, w) => { await page.goto(`${BASE}/photos`); await page.getByTestId('studio-import').setInputFiles([{ name, mimeType: 'image/png', buffer: Buffer.from(await photo(w), 'base64') }]); await page.waitForURL(/\/design\//); await ready(page) }
  const keep = (name) => page.evaluate((id) => new Promise((ok) => { const r = indexedDB.open('canvio'); r.onsuccess = () => { const q = r.result.transaction('settings').objectStore('settings').get(`photo:${id}`); q.onsuccess = () => { r.result.close(); ok(q.result ? q.result.layers : null) } } }), name)
  const looks = () => page.evaluate(() => window.__editor.canvas.getObjects().map((o) => o.filterPreset))
  const idOf = () => page.url().split('/').pop().split('?')[0]

  await page.goto(`${BASE}/photos`)
  await step('room around a cut-out keeps the cut in its place', async () => {
    const cut = async () => page.evaluate(async () => { const { renderPage } = await window.__mod('/src/editor/canvas/render.ts'), { useEditor } = await window.__mod('/src/stores/editor.ts'), s = useEditor.getState(), c = await renderPage(s.pages[0], s.width, s.height, 1, true), g = c.getContext('2d'), a = (x, y) => g.getImageData(x, y, 1, 1).data[3]; return [c.width, c.height, a(c.width / 2, c.height / 2), a(60, 300), a(c.width / 2, c.height / 2 - 170)] })
    await start('ball.png'); await open('Select'); await press('Select the subject'); await idle(60000); await press('Hide this'); await done()
    equal(await cut(), [800, 600, 0, 255, 255], 'the ball is a hole')
    await open('Size'); await lab.getByLabel(/^Left/).first().fill('100'); await lab.getByLabel(/^Left/).first().press('Enter'); await lab.getByLabel(/^Right/).first().fill('100'); await lab.getByLabel(/^Right/).first().press('Enter'); await press('Add room'); await idle(); await done(); await saved(page)
    equal(await cut(), [1000, 600, 0, 0, 255], 'the hole is still the ball, and the new room is empty')
  })

  await step('work that was interrupted is offered again', async () => {
    await start('sky.png', 820); await open('Size'); const id = idOf()
    await lab.getByRole('radio', { name: 'Colour' }).click(); await lab.getByLabel(/^Top/).first().fill('200'); await lab.getByLabel(/^Top/).first().press('Enter'); await press('Add room'); await idle()
    await press('Select'); await press('All'); await press('Copy to a new layer')
    await until(async () => (await keep(id)) === 1, 'the work is kept')
    await page.reload(); await ready(page)
    await page.getByText('Your work on sky.png was interrupted').waitFor(); await page.getByRole('button', { name: 'Carry on', exact: true }).click(); await lab.getByTestId('photo-bench').waitFor()
    equal(await page.evaluate(() => [window.__lab.w, window.__lab.h, window.__lab.layers.length]), [820, 800, 1], 'the room and the layer are back'); check(near(await at(0.5, 0.1), [255, 255, 255], 4), 'with its colour')
    for (let i = 0; i < 2; i++) await lab.getByRole('button', { name: 'Undo' }).click()
    equal(await page.evaluate(() => [window.__lab.w, window.__lab.h, window.__lab.layers.length]), [820, 600, 0], 'and can be taken away')
    for (let i = 0; i < 2; i++) await lab.getByRole('button', { name: 'Redo' }).click()
    await done(); equal((await objects(page)).length, 2, 'the photo and its layer are in the design'); await until(async () => (await keep(id)) === null, 'nothing is left behind'); await saved(page)
    await page.reload(); await ready(page); await page.waitForTimeout(800); equal(await page.getByText('was interrupted').count(), 0, 'not offered twice')
  })

  await step('leaving on purpose keeps nothing', async () => {
    const id = idOf()
    await page.evaluate(() => { const c = window.__editor.canvas; c.setActiveObject(c.getObjects()[0]); c.requestRenderAll() }); await open('Size')
    await lab.getByLabel(/^Width/).first().fill('400'); await lab.getByLabel(/^Width/).first().press('Enter'); await until(async () => (await keep(id)) === 0, 'kept while working')
    await press('Cancel'); await page.getByRole('button', { name: 'Leave', exact: true }).click(); await lab.waitFor({ state: 'detached' }); await until(async () => (await keep(id)) === null, 'forgotten')
  })

  await step('an edited photo becomes a picture in the library, and goes to another project', async () => {
    await start('ball2.png', 760)
    await page.evaluate(() => { const e = window.__editor; e.setAdjust({ ...window.__editor.canvas.getObjects()[0].adjust }, 'mono'); e.canvas.getObjects()[0].set({ angle: 20, scaleX: 0.5, scaleY: 0.5 }); e.setMask('circle') })
    await page.getByRole('button', { name: 'Edit photo' }).first().click().catch(() => undefined); if (!(await side.isVisible())) await page.getByRole('button', { name: 'Edit photo' }).first().click()
    const before = await assets(); await side.getByRole('button', { name: 'Save a copy to your library' }).click(); await until(async () => (await assets()).length === before.length + 1, 'one more picture')
    const a = (await assets()).find((x) => !before.some((b) => b.id === x.id)); equal([a.name, a.width, a.height, a.alpha, a.hidden], ['ball2 edited.png', 760, 600, true, false], 'in its own pixels, without the turn')
    const px = await page.evaluate(async (id) => { const { getAsset } = await window.__mod('/src/services/assets.ts'), b = await createImageBitmap((await getAsset(id)).blob), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); return [[380, 300], [4, 4]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]) }, a.id)
    check(px[0][3] === 255 && Math.abs(px[0][0] - px[0][2]) < 3, `grey in the middle: ${px[0]}`); equal(px[1][3], 0, 'clear outside the mask')
    await side.getByRole('button', { name: 'Use in another project' }).click(); await page.getByRole('button', { name: 'Presentation', exact: true }).click(); await page.getByRole('button', { name: 'Open', exact: true }).click(); await until(async () => (await looks().catch(() => [])).includes('mono'), 'the photo with its edit, still adjustable')
  })

  await step('an edited photo keeps its look as the page background', async () => {
    await start('ball4.png', 720)
    await page.evaluate(() => { const e = window.__editor; e.setAdjust({ ...e.canvas.getObjects()[0].adjust }, 'mono'); e.setMask('circle') })
    const before = await assets(), look = () => page.evaluate(async () => { const s = (await window.__mod('/src/stores/editor.ts')).useEditor.getState(), b = s.pages[0].background, { getAsset } = await window.__mod('/src/services/assets.ts'), pic = b.type === 'image' && await createImageBitmap((await getAsset(b.assetId)).blob); if (!pic) return null; const g = new OffscreenCanvas(pic.width, pic.height).getContext('2d'); g.drawImage(pic, 0, 0); return [[pic.width / 2, pic.height / 2], [4, 4]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]) })
    await page.evaluate(() => window.__editor.useAsBackground())
    const px = await look(); check(px && px.every((c) => c[3] === 255 && Math.abs(c[0] - c[2]) < 3), `grey and whole, also in the corners: ${JSON.stringify(px)}`)
    equal([(await objects(page)).length, (await assets()).length], [0, before.length + 1], 'the photo is the background, as a picture of its own')
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click(); await until(async () => (await objects(page)).length === 1, 'one undo brings the photo back')
  })
  await step('a photo template puts its edit on your photo', async () => {
    await page.goto(`${BASE}/photos`); const list = page.getByRole('heading', { name: 'Start from a template' }).locator('..'); await list.getByRole('button', { name: /^Movie still/ }).first().waitFor()
    const made = await page.evaluate(async () => { const { template } = await window.__mod('/src/features/templates/index.ts'), { createDesign } = await window.__mod('/src/stores/library.ts'); const d = await createDesign({ title: 'Still', categoryId: 'photo', width: 1600, height: 1200, pages: template('photo-cinema').build() }); return d.id })
    await page.goto(`${BASE}/design/${made}`); await ready(page); await until(async () => (await objects(page)).length === 2, 'the page')
    await page.evaluate(async () => { const { useLibrary } = await window.__mod('/src/stores/library.ts'), e = window.__editor; await e.placeInSlot(e.canvas.getObjects()[0], useLibrary.getState().assets.find((a) => a.name === 'ball.png')) })
    const [o] = await objects(page); equal([o.kind, (await looks())[0], Math.round(o.width)], ['image', 'blockbuster', 1600], 'the photo fills it, with the filter'); await saved(page)
    await page.reload(); await ready(page); equal((await looks())[0], 'blockbuster', 'and keeps it')
  })
}
