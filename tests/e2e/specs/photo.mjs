import { BASE, check, equal, media, near, newDesign, objects, panel, pixels, ready, saved, state, until, upload } from '../helpers.mjs'

/* Photos: sliders, filters and effects that can be taken back, and mixing and clipping that look the same in every file. */
export default async function ({ page }, step) {
  const side = page.getByRole('complementary', { name: 'Edit photo' })
  const range = async (name, v) => { const s = side.getByRole('slider', { name, exact: true }); await s.focus(); await s.fill(String(v)) }
  const shade = () => page.evaluate(() => { const e = window.__editor, img = e.canvas.getObjects().find((o) => o.kind === 'image'), el = img.getElement(), c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(el, 10, 10, 20, 20, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data] })
  const photo = () => page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => x.kind === 'image'); return { adjust: { ...o.adjust }, preset: o.filterPreset, amount: o.filterAmount } })

  page.setDefaultTimeout(8000)
  const started = async () => { await page.waitForURL(/\/design\//); await ready(page) }

  await step('the Photo Studio page opens a photo at its own size', async () => {
    await page.goto(`${BASE}/photos`)
    await page.getByRole('heading', { name: 'Photo Studio', level: 1 }).waitFor()
    check(await page.getByRole('button', { name: 'Take from a design' }).isDisabled(), 'there is no design to take a photo from')
    await page.getByTestId('studio-import').setInputFiles([(await media(page))['photo.png']])
    await started()
    const s = await state(page)
    equal([s.width, s.height, s.selection.image.assetId === s.pages[0].objects[0].assetId], [640, 400, true], 'size, and the photo ready to edit')
    await side.waitFor()
    await saved(page)
  })

  await step('recent photos, photos of a design and the library start a project of their own', async () => {
    const back = async () => { await page.goto(`${BASE}/photos`); await page.getByRole('heading', { name: 'Your photo projects' }).waitFor() }
    await back()
    await page.getByRole('region', { name: 'Recently used photos' }).getByRole('button', { name: 'Edit photo.png' }).click()
    await started()
    await saved(page)
    await back()
    await page.getByRole('button', { name: 'Take from a design' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /photo/ }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Edit photo.png' }).click()
    await started()
    await saved(page)
    await back()
    await page.getByRole('button', { name: 'Choose from your library' }).click()
    await page.getByRole('button', { name: 'Pick photo.png' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^(Use|Add|Choose)/ }).last().click()
    await started()
    await saved(page)
    await back()
    equal(await page.evaluate(async () => { const s = (await window.__mod('/src/stores/library.ts')).useLibrary.getState(); return [s.designs.filter((d) => d.categoryId === 'photo').length, s.assets.filter((a) => a.type === 'image').length] }), [4, 1], 'projects, and one photo shared by all')
    check(await page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.filter((d) => d.categoryId === 'photo').every((d) => d.thumbnail)), 'every project has its picture')
    await page.getByRole('radio', { name: 'Starred' }).click()
    await page.getByText('No photo projects here').waitFor()
  })

  await step('a photo opens its tools from the bar', async () => {
    await newDesign(page, 'Social media post')
    await panel(page, 'Uploads')
    await upload(page, [(await media(page))['photo.png']])
    await page.getByRole('button', { name: 'Add photo.png', exact: true }).first().click()
    await until(async () => (await objects(page)).some((o) => o.kind === 'image'), 'the photo on the page')
    await page.getByRole('button', { name: 'Edit photo' }).first().click()
    await side.waitFor()
  })

  await step('a filter shows itself, can be made weaker and sits beside the sliders', async () => {
    const was = await shade()
    await side.getByLabel('Kind of filter').selectOption('Black and white')
    await side.getByRole('button', { pressed: false }).filter({ has: page.locator('canvas') }).first().click()
    await until(async () => { const c = await shade(); return Math.abs(c[0] - c[2]) < 12 }, 'a grey photo')
    const full = await shade()
    await range('Filter strength', 50)
    await until(async () => { const c = await shade(); return c[2] - c[0] > 12 && !near(c, was, 8) }, 'half of the filter')
    await side.getByRole('radio', { name: 'Adjust' }).click()
    await side.getByLabel('Type a number for Brightness').fill('30')
    await side.getByLabel('Type a number for Brightness').press('Enter')
    await until(async () => (await photo()).adjust.brightness === 0.3, 'brightness from a typed number')
    equal((await photo()).amount, 0.5, 'strength of the filter')
    check(!near(await shade(), full, 4), 'the photo changed')
  })

  await step('effects are drawn into the photo, compared with the original and taken back', async () => {
    await side.getByRole('radio', { name: 'Effects' }).click()
    // A pause ends one step of the history and starts the next.
    await page.waitForTimeout(400)
    await range('Duotone', 100)
    await until(async () => (await photo()).adjust.duotone === 1, 'duotone')
    const edited = await shade(), hold = side.getByRole('button', { name: /compare/i })
    await hold.hover()
    await page.mouse.down()
    await until(async () => near(await shade(), [51, 119, 204], 6), 'the photo without edits')
    await page.mouse.up()
    await until(async () => near(await shade(), edited, 3), 'the edits again')
    await page.waitForTimeout(400)
    await page.evaluate(() => window.__editor.undo())
    await until(async () => { const { adjust } = await photo(); return !adjust.duotone && adjust.brightness === 0.3 }, 'only the duotone taken back')
  })

  await step('edits are kept after a reload, with the photo as it was underneath', async () => {
    const before = await photo(), seen = await shade()
    await saved(page)
    await page.reload()
    await ready(page)
    equal(await photo(), before, 'settings')
    check(near(await shade(), seen, 3), 'same picture')
    equal(await page.evaluate(async () => { const o = window.__editor.canvas.getObjects().find((x) => x.kind === 'image'), { getAsset } = await window.__mod('/src/services/assets.ts'); return (await getAsset(o.assetId)).blob.size > 0 }), true, 'original in the library')
  })

  // Cyan and yellow multiplied are green; the red bar is only drawn on the grey box.
  const spots = [[500, 500, [0, 255, 0]], [300, 300, [0, 255, 255]], [700, 700, [255, 255, 0]], [200, 720, [255, 0, 0]], [200, 850, [136, 136, 136]], [50, 720, [255, 255, 255]], [380, 1000, [255, 255, 255]]]
  const look = (what, list) => { for (const [i, [x, y, want]] of spots.entries()) check(near(list[i], want, 14), `${what} at ${x}, ${y}: got ${list[i]}, expected ${want}`) }

  await step('mixing and clipping are set from the page and shown in the layers', async () => {
    await newDesign(page, 'Social media post')
    const ids = await page.evaluate(async () => {
      const { box } = await window.__mod('/src/features/templates/dsl.ts')
      return window.__editor.addSerialized([box(200, 200, 400, 400, '#00ffff'), box(400, 400, 400, 400, '#ffff00'), box(100, 700, 250, 200, '#888888'), box(0, 680, 390, 100, '#ff0000')])
    })
    await page.evaluate((id) => { const e = window.__editor; e.canvas.discardActiveObject(); e.select([id]); e.setBlend('multiply') }, ids[1])
    await page.evaluate((id) => window.__editor.select([id]), ids[3])
    const at = await page.evaluate(() => { const r = window.__editor.canvas.upperCanvasEl.getBoundingClientRect(), v = window.__editor.canvas.viewportTransform; return { x: r.x + 200 * v[0] + v[4], y: r.y + 720 * v[3] + v[5] } })
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await page.getByRole('menuitem', { name: 'Clip to the layer below' }).click()
    await until(() => page.evaluate((id) => window.__editor.canvas.getObjects().find((o) => o.id === id).clipTo === true, ids[3]), 'clipped')
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await page.getByRole('menuitem', { name: 'Release clipping' }).waitFor()
    await page.keyboard.press('Escape')
  })

  const files = (kind) => page.evaluate(async ([kind, spots]) => {
    const { useEditor } = await window.__mod('/src/stores/editor.ts'), R = await window.__mod('/src/editor/canvas/render.ts')
    const s = useEditor.getState(), p = s.pages[0], w = s.base.width, h = s.base.height, canvas = () => Object.assign(document.createElement('canvas'), { width: w, height: h })
    const read = (c) => { const g = c.getContext('2d'); return spots.map(([x, y]) => [...g.getImageData(Math.round((x / w) * c.width), Math.round((y / h) * c.height), 1, 1).data]) }
    if (kind === 'PNG') return read(await R.renderPage(p, w, h))
    const c = canvas()
    if (kind === 'SVG') { const img = new Image(); img.src = URL.createObjectURL(new Blob([await R.renderPageSvg(p, w, h)], { type: 'image/svg+xml' })); await img.decode(); c.getContext('2d').drawImage(img, 0, 0, w, h); return read(c) }
    const { buildPrintPdf } = await window.__mod('/src/features/print/pdf/build.ts'), { product, specFor } = await window.__mod('/src/features/print/products.ts'), { openPdf } = await window.__mod('/src/services/fileInfo.ts'), flyer = product('flyer'), spec = specFor(flyer, flyer.sizes[0])
    const { blob } = await buildPrintPdf({ title: 'Mixing', pages: [p], numbers: [0], base: { width: w, height: h }, print: { ...spec, bleed: 0, color: { ...spec.color, mode: 'rgb' } }, marks: false, layout: 'pages', quality: 90, signal: new AbortController().signal, onProgress: () => {} })
    const pdf = await openPdf(blob), one = await pdf.getPage(1), v = one.getViewport({ scale: 1 }), view = one.getViewport({ scale: w / v.width })
    await one.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: view }).promise
    return read(c)
  }, [kind, spots])

  for (const kind of ['PNG', 'SVG', 'PDF']) await step(`a ${kind} file mixes and clips like the page`, async () => look(kind, await files(kind)))

  await step('a web page mixes and clips too, also when the element moves on its own', async () => {
    await page.evaluate(async () => {
      const { useEditor } = await window.__mod('/src/stores/editor.ts'), { compile } = await window.__mod('/src/features/interactive/compile.ts'), { play } = await window.__mod('/shared/player.mjs')
      const s = useEditor.getState(), p = structuredClone(s.pages[0])
      p.objects[1].act = [{ id: 'a', on: 'click', do: 'next' }]
      const { show, files } = await compile([p], { title: 'Mixing', width: s.base.width, height: s.base.height })
      const host = document.createElement('div')
      host.id = 'mixed'; host.style.cssText = 'position:fixed;inset:0;z-index:9999;width:600px;height:600px;display:grid'
      document.body.append(host)
      window.__play = play(host, show, { bar: false, files: Object.fromEntries([...files].map(([k, b]) => [k, URL.createObjectURL(b)])) })
      window.__layers = show.pages[0].layers.map((l) => l.blend ?? '')
    })
    equal(await page.evaluate(() => window.__layers), ['multiply', ''], 'how the layers mix')
    await page.waitForTimeout(600)
    const box = await page.evaluate(() => { const r = document.querySelector('#mixed').shadowRoot.querySelector('.stage').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })
    const shot = await page.screenshot({ clip: box })
    look('web page', (await pixels(page, shot.toString('base64'), 'image/png', spots.map(([x, y]) => [x / 1080, y / 1080]))).at)
  })
}
