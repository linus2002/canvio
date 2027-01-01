import { check, download, equal, media, newDesign, objects, panel, ready, state, until, upload } from '../helpers.mjs'

/* Downloads are compared with a fresh drawing of the page, using the effects that are hardest to get right. */
export default async function ({ page }, step) {
  const dialog = page.getByRole('dialog')
  const pick = async (name) => { await page.getByRole('button', { name: 'Download', exact: true }).click(); await dialog.getByRole('radio', { name: new RegExp(`^${name}`) }).click() }
  const save = (name) => download(page, () => dialog.getByRole('button', { name: `Download ${name}` }).click())
  /** Average difference per channel, from 0 to 255, plus the alpha of the first pixel. */
  const compare = (data, mime, transparent = false) => page.evaluate(async ({ b64, mime, transparent }) => {
    const { renderPage } = await window.__mod('/src/editor/canvas/render.ts'), { useEditor } = await window.__mod('/src/stores/editor.ts')
    const s = useEditor.getState()
    const img = new Image()
    img.src = `data:${mime};base64,${b64}`
    await img.decode()
    const draw = (source) => { const c = Object.assign(document.createElement('canvas'), { width: 360, height: 360 }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, 360, 360); return g.getImageData(0, 0, 360, 360).data }
    const a = draw(img), b = draw(await renderPage(s.pages[0], s.width, s.height, 1, transparent))
    let sum = 0
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
    return { off: sum / a.length, alpha: a[3], width: img.naturalWidth }
  }, { b64: data.toString('base64'), mime, transparent })

  await step('build a page with every kind of effect', async () => {
    await newDesign(page, 'Social media post')
    const files = await media(page)
    await panel(page, 'Uploads')
    await upload(page, files['photo.png'])
    await page.getByRole('button', { name: 'Add photo' }).first().click()
    await until(async () => (await state(page)).selection?.image, 'photo')
    await page.evaluate(async () => {
      const e = window.__editor, { useEditor } = await window.__mod('/src/stores/editor.ts'), { insert, addStyledText } = await window.__mod('/src/editor/elements/insert.ts')
      e.setAdjust({ ...useEditor.getState().selection.image.adjust, sharpness: 0.5, temperature: 0.3 })
      e.setMask('circle'); e.setStroke({ width: 12, color: '#ffd84d' }); e.transform({ left: 60, top: 600, width: 480 })
      await addStyledText({ text: 'Curved words', fontFamily: 'Poppins', fontWeight: 700, fontSize: 90 })
      await e.setText({ curve: 45 }); e.setStroke({ width: 8, color: '#ffffff' }); e.transform({ top: 80 })
      await addStyledText({ text: 'One\nTwo', fontFamily: 'Poppins', fontWeight: 500, fontSize: 60 })
      await e.setText({ paragraph: 1 }); e.setTextOption({ background: '#a9d8ff' }); e.transform({ left: 700, top: 420 })
      await insert({ type: 'line', index: 4 }); e.transform({ left: 620, top: 900 })
      await insert({ type: 'shape', id: 'star-8' }); e.setFill({ type: 'gradient', angle: 45, stops: [{ offset: 0, color: '#e9546b' }, { offset: 1, color: '#ffd84d' }] }); e.transform({ left: 740, top: 660, width: 200 }); e.turn(20)
      await e.setBackground({ type: 'pattern', pattern: 'dots', colors: ['#FFF1DC', '#FF8A3D'], size: 10, opacity: 0.6 })
      e.deselect(); e.commit()
    })
    equal((await objects(page)).length, 5, 'elements')
  })
  await step('PNG at twice the size', async () => {
    await pick('PNG')
    await dialog.getByLabel('Size').fill('2')
    const r = await compare((await save('PNG')).data, 'image/png')
    equal(r.width, 2160, 'width'); check(r.off < 1.5, `difference ${r.off.toFixed(2)}`)
  })
  await step('PNG and SVG without the background', async () => {
    await pick('PNG')
    await dialog.getByLabel('Transparent background').check({ force: true })
    const png = await compare((await save('PNG')).data, 'image/png', true)
    equal(png.alpha, 0, 'see-through corner'); check(png.off < 1.5, `difference ${png.off.toFixed(2)}`)
    await pick('SVG')
    await dialog.getByLabel('Transparent background').check({ force: true })
    const svg = await compare((await save('SVG')).data, 'image/svg+xml', true)
    equal(svg.alpha, 0, 'see-through corner in the SVG'); check(svg.off < 4, `SVG difference ${svg.off.toFixed(2)}`)
  })
  await step('SVG and JPG', async () => {
    await pick('SVG')
    await dialog.getByLabel('Transparent background').uncheck({ force: true })
    const svg = await compare((await save('SVG')).data, 'image/svg+xml')
    check(svg.off < 4, `SVG difference ${svg.off.toFixed(2)}`)
    await pick('JPG')
    const jpg = await compare((await save('JPG')).data, 'image/jpeg')
    check(jpg.off < 3, `JPG difference ${jpg.off.toFixed(2)}`)
    if (process.env.E2E_TIMES) console.log(`      SVG off by ${svg.off.toFixed(2)}, JPG off by ${jpg.off.toFixed(2)} of 255`)
  })
  await step('PDF of chosen pages, and skipped pages stay out', async () => {
    await page.evaluate(() => { window.__editor.addPage(); window.__editor.addPage() })
    await ready(page)
    await page.getByRole('button', { name: 'Page settings' }).click()
    await page.getByText('Hide this page').click()
    await until(async () => (await state(page)).pages[2].hidden, 'page 3 is skipped')
    await pick('PDF')
    equal(await dialog.getByLabel('Pages to download').inputValue(), '1-2', 'ticked to begin with')
    await dialog.getByLabel('Pages to download').fill('1-9')
    await dialog.getByRole('alert').waitFor()
    await dialog.getByLabel('Pages to download').fill('1, 3')
    const pages = (d) => (d.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length
    equal(pages((await save('PDF')).data), 2, 'pages in the PDF')
    await page.getByRole('button', { name: 'Present', exact: true }).click()
    const n = page.getByTestId('slide-number')
    await n.waitFor()
    check(/2\s*$/.test((await n.textContent()).trim()), `slides shown: ${await n.textContent()}`)
  })
}
