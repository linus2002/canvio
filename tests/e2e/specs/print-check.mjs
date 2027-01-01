import { unzipSync } from 'fflate'
import { BASE, check, download, equal, ready, saved, state, until } from '../helpers.mjs'

/* Problems are found before printing, each fix really fixes, and every kind of print file has its real size. */
export default async function ({ page }, step) {
  const dialog = page.getByRole('dialog', { name: 'Print', exact: true }), rule = (r) => dialog.locator(`[data-rule="${r}"]`), rules = () => dialog.locator('[data-rule]').evaluateAll((l) => l.map((x) => x.dataset.rule))
  const tab = (name) => dialog.getByRole('radiogroup', { name: 'Step' }).getByRole('radio', { name }).click(), idle = () => until(async () => !(await dialog.locator('[role=status] .animate-spin').count()), 'the check is done', 20000)
  const fix = async (r, button) => { await rule(r).getByRole('button', { name: button, exact: true }).click(); await until(async () => !(await rule(r).count()), `${r} is fixed`, 20000); await idle() }
  const object = async (id) => (await state(page)).pages.flatMap((p) => p.objects).find((o) => o.id === id)
  const openDesign = async (productId, title, make) => {
    await page.evaluate(async ([productId, title, body]) => {
      const m = window.__mod, { createDesign, addAssets } = await m('/src/stores/library.ts'), { PRODUCTS, specFor, pixelsOf } = await m('/src/features/print/products.ts'), { createImageAsset } = await m('/src/services/assets.ts')
      const p = PRODUCTS.find((x) => x.id === productId), { width, height } = pixelsOf(p, p.sizes[0])
      const photo = async (name, w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'); g.fillStyle = '#cc3333'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffdd00'; g.fillRect(w / 4, h / 4, w / 2, h / 2); const a = await createImageAsset(await new Promise((r) => c.toBlob(r, 'image/png')), name, w, h); addAssets([a]); return a.id }
      const text = (id, t, left, top, o = {}) => ({ type: 'Textbox', id, kind: 'text', text: t, left, top, width: 500, fontSize: 40, fontFamily: 'Poppins', fontWeight: 400, fill: '#000000', originX: 'left', originY: 'top', scaleX: 1, scaleY: 1, ...o })
      const sheet = (name, objects, color = '#ffffff') => ({ id: crypto.randomUUID(), name, background: { type: 'color', color }, objects, notes: '', transition: 'none', duration: 5 })
      const pages = await new Function('tools', `return (${body})(tools)`)({ width, height, photo, text, sheet })
      const d = await createDesign({ title, categoryId: p.id, width, height, print: specFor(p, p.sizes[0]), pages })
      history.pushState({}, '', `/design/${d.id}`); dispatchEvent(new PopStateEvent('popstate'))
    }, [productId, title, make.toString()])
    await page.waitForURL(/\/design\//); await until(async () => (await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().title)) === title, 'the design opens', 40000)
    await ready(page, 40000); await saved(page)
  }
  const show = async () => { await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.setState({ dialog: 'print' })); await dialog.locator('[data-rule], .bg-good-tint').first().waitFor({ timeout: 25000 }); await idle() }

  await step('a page full of mistakes is caught', async () => {
    await page.goto(`${BASE}/print`); await page.getByRole('heading', { name: 'What do you want to print?' }).waitFor()
    await openDesign('flyer', 'Bad flyer', async ({ width, photo, text, sheet }) => [
      sheet('Page 2', [
        { type: 'Rect', id: 'band', name: 'Band', kind: 'shape', left: 0, top: 0, width, height: 300, fill: '#00e676', strokeWidth: 0, originX: 'left', originY: 'top' },
        { type: 'Image', id: 'pic', name: 'Small photo', kind: 'image', assetId: await photo('Small photo.png', 120, 90), src: '', left: 200, top: 400, width: 120, height: 90, scaleX: 6, scaleY: 6, originX: 'left', originY: 'top' },
        text('edge', 'Too close', 6, 1000, { fill: '#16211d' }), text('tiny', 'Tiny words', 300, 1100, { fontSize: 7 }), text('off', 'Cut off here', width - 100, 1200, { width: 300 }),
      ]), sheet('Page 1', [])])
    await photoLarge()
    await show()
    const found = await rules()
    for (const r of ['dpi-low', 'text-cut', 'text-safe', 'bleed', 'small', 'gamut', 'black', 'empty', 'order']) check(found.includes(r), `finds ${r}, found ${found}`)
    await dialog.getByText('2 problems to fix before printing').waitFor()
  })
  async function photoLarge() { await page.evaluate(async () => { const m = window.__mod, { addAssets } = await m('/src/stores/library.ts'), { createImageAsset } = await m('/src/services/assets.ts'), c = Object.assign(document.createElement('canvas'), { width: 2400, height: 2000 }), g = c.getContext('2d'); g.fillStyle = '#2277cc'; g.fillRect(0, 0, 2400, 2000); addAssets([await createImageAsset(await new Promise((r) => c.toBlob(r, 'image/png')), 'Large photo.png', 2400, 2000)]) }) }

  await step('the fixes change the design, and each can be undone', async () => {
    const before = await object('off')
    await fix('text-cut', 'Move it inside')
    check((await object('off')).left < before.left - 50, 'the text moved in')
    await fix('text-safe', 'Move it inside')
    await fix('bleed', 'Run it into the bleed')
    const ppi = await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().base.print.ppi)
    check(Math.abs((await object('band')).top + (3 / 25.4) * ppi) < 0.5, 'the band reaches the end of the bleed')
    await fix('black', 'Make it pure black')
    equal((await object('edge')).fill, '#000000', 'colour')
    await fix('order', 'Put them in order')
    equal((await state(page)).pages.map((p) => p.name), ['Page 1', 'Page 2'], 'page order')
    await page.evaluate(() => window.__editor.undo())
    await until(async () => (await state(page)).pages[0].name === 'Page 2', 'undo')
    await idle()
    await fix('empty', 'Delete empty pages')
  })
  await step('a small picture is replaced by a larger one in the same place', async () => {
    const before = await object('pic')
    await rule('dpi-low').getByRole('button', { name: 'Find a sharper one', exact: true }).click()
    await page.getByRole('button', { name: 'From my media library' }).click()
    await page.getByRole('button', { name: /Large photo/ }).first().click()
    const ok = page.getByRole('button', { name: /^(Use|Insert|Choose|Add)\b/ }).last()
    if (await ok.isVisible().catch(() => false)) await ok.click()
    await until(async () => (await object('pic')).assetId !== before.assetId, 'another picture')
    const o = await object('pic'), near = (a, b) => Math.abs(a - b) < 1
    check(near(o.width * o.scaleX, 720) && near(o.height * o.scaleY, 540) && near(o.left, 200), `same place, got ${o.width * o.scaleX} by ${o.height * o.scaleY}`)
    await until(async () => !(await rule('dpi-low').count()), 'sharp enough', 20000)
  })

  await step('the preview shows the cut, the bleed and the inks', async () => {
    await tab('Preview')
    await dialog.locator('[data-ready]').waitFor({ timeout: 25000 })
    const ratio = () => dialog.locator('[data-view] .paper').first().evaluate((e) => e.clientWidth / e.clientHeight)
    check(Math.abs((await ratio()) - 148 / 210) < 0.01, 'the finished shape')
    await dialog.getByRole('radio', { name: 'With bleed' }).click()
    check(Math.abs((await ratio()) - 154 / 216) < 0.01, 'the shape with bleed')
    await dialog.getByText('Mark colours that change a lot').click()
    await dialog.getByText(/Grey areas are brighter than ink can print/).waitFor({ timeout: 20000 })
  })
  await step('pictures have the real size in them', async () => {
    await tab('Download')
    await dialog.getByRole('radio', { name: 'PNG' }).click()
    const png = (await download(page, () => dialog.getByRole('button', { name: 'Download PNG' }).click())).data, w = png.readUInt32BE(16), at = png.indexOf('pHYs'), per = png.readUInt32BE(at + 4)
    check(Math.abs((w / per) * 1000 - 154) < 0.1 && Math.abs((png.readUInt32BE(20) / per) * 1000 - 216) < 0.1, `the PNG is ${(w / per) * 1000} mm wide`)
    await dialog.getByRole('radio', { name: 'JPG' }).click(); await dialog.getByText('Include the bleed').click()
    const jpg = (await download(page, () => dialog.getByRole('button', { name: 'Download JPG' }).click())).data
    equal([jpg.toString('latin1', 6, 10), jpg[13], jpg.readUInt16BE(14)], ['JFIF', 1, 300], 'dots per inch')
    await dialog.getByRole('radio', { name: 'SVG' }).click()
    const svg = (await download(page, () => dialog.getByRole('button', { name: 'Download SVG' }).click())).data.toString()
    check(/width="148mm"/.test(svg) && /height="210mm"/.test(svg), `size in the SVG: ${svg.match(/<svg[^>]+>/)?.[0].slice(0, 200)}`)
  })
  await step('the package holds the PDF, the pages, the pictures and the check', async () => {
    await dialog.getByRole('radio', { name: 'Package' }).click()
    const files = unzipSync((await download(page, () => dialog.getByRole('button', { name: 'Download package' }).click())).data), names = Object.keys(files).sort()
    equal(names, ['Bad flyer, print.pdf', 'Pages/01 Page 2.png', 'Pictures/Large photo.png', 'Print check.txt', 'Print settings.json'], 'files')
    const text = Buffer.from(files['Print check.txt']).toString()
    check(/148 × 210 mm/.test(text) && /Very small text/.test(text) && /do not certify/.test(text), text.slice(0, 300))
    equal(Buffer.from(files['Bad flyer, print.pdf']).toString('latin1', 0, 5), '%PDF-', 'PDF')
    await page.keyboard.press('Escape')
  })
  await step('a folded, a boxed and a bound piece can be seen as they will be', async () => {
    for (const [id, name] of [['brochure', 'Folded'], ['packaging', 'Box'], ['booklet', 'Open booklet']]) {
      await openDesign(id, `My ${id}`, ({ sheet }) => ['#ffcc00', '#3366cc', '#cc3366', '#33aa77'].slice(0, 4).map((c, i) => sheet(`Page ${i + 1}`, [], c)))
      await show()
      await tab('Preview')
      await dialog.getByRole('radio', { name }).click()
      await dialog.locator('[data-ready]').waitFor({ timeout: 25000 })
      check((await dialog.locator('[data-view="piece"] img').count()) >= (id === 'packaging' ? 6 : 1), `${name} shows the pages`)
      await page.keyboard.press('Escape')
    }
  })
}
