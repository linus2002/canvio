import { BASE, check, download, equal, ready, saved, state, until } from '../helpers.mjs'

/* Designs for paper: a size in real units, room around the cut, and a file a print shop can use. */
export default async function ({ page }, step) {
  const print = () => page.evaluate(async () => structuredClone((await window.__mod('/src/stores/editor.ts')).useEditor.getState().base))
  const side = page.getByRole('complementary', { name: 'Print', exact: true })
  const field = (name) => side.getByLabel(new RegExp(`^${name}\\s*(mm|cm|in|px)?$`)).first()
  const type = async (name, v) => { await field(name).fill(String(v)); await field(name).press('Enter') }
  /** The boxes of every page of a PDF, in millimetres, and what else the file says about itself. */
  const inside = (data) => { const s = data.toString('latin1'), mm = (k) => [...s.matchAll(new RegExp(`/${k} ?\\[([^\\]]+)\\]`, 'g'))].map((m) => { const [a, b, c, d] = m[1].trim().split(/\s+/).map(Number); return [c - a, d - b].map((v) => Math.round((v / 72) * 25.4 * 100) / 100) }); return { trim: mm('TrimBox'), bleed: mm('BleedBox'), media: mm('MediaBox'), intent: /OutputIntent/.test(s), claims: /GTS_PDFXVersion|pdfxid/.test(s) } }

  await step('the Print page lists products, and search narrows them', async () => {
    await page.goto(`${BASE}/print`)
    await page.getByRole('heading', { name: 'What do you want to print?' }).waitFor()
    const list = page.getByRole('region', { name: 'Products' }).getByRole('listitem')
    equal(await list.count(), 25, 'products')
    await page.getByLabel('Search products').fill('envelope')
    equal(await list.count(), 1, 'products found')
    await page.getByLabel('Search products').fill('')
  })

  await step('print templates can be narrowed by what they are for', async () => {
    const kinds = page.getByRole('group', { name: 'What it is for' }), card = (name) => page.getByRole('button', { name: new RegExp(name) }).first()
    await kinds.getByRole('button', { name: 'Healthcare' }).click()
    await card('Clinic letterhead').waitFor()
    equal(await page.getByText('Concert ticket').count(), 0, 'event templates among healthcare')
    await kinds.getByRole('button', { name: 'All', exact: true }).click()
    await page.getByText('Concert ticket').first().waitFor()
  })

  await step('a flyer in another size starts with its bleed and inks', async () => {
    await page.getByRole('region', { name: 'Products' }).getByRole('button', { name: /^Flyers/ }).click()
    await page.getByRole('dialog').getByRole('radio', { name: /^A6/ }).click()
    await page.getByRole('button', { name: 'Start with an empty flyer' }).click()
    await page.waitForURL(/\/design\//)
    await ready(page, 30000)
    const b = await print()
    equal([b.print.product, b.print.bleed, b.print.unit, b.print.color.mode, b.print.color.profile], ['flyer', 3, 'mm', 'cmyk', 'fogra39'], 'settings')
    await page.getByRole('button', { name: 'Print', exact: true }).click()
    equal([await field('Width').inputValue(), await field('Height').inputValue()], ['105', '148'], 'size shown')
  })

  await step('the unit changes what is shown and not the page', async () => {
    const before = await print()
    await side.getByLabel('Show lengths in').selectOption('in')
    await until(async () => (await field('Width').inputValue()) === '4.1339', 'the width in inches')
    equal([(await print()).width, (await print()).height], [before.width, before.height], 'page')
    await side.getByLabel('Show lengths in').selectOption('mm')
  })

  await step('a background reaches the bleed, also when the bleed grows', async () => {
    await page.evaluate(async () => {
      const e = window.__editor, { useEditor } = await window.__mod('/src/stores/editor.ts'), { box, text } = await window.__mod('/src/features/templates/dsl.ts'), { bleedTo } = await window.__mod('/src/features/print/setup.ts')
      const s = useEditor.getState(), objects = [box(0, 0, s.base.width, s.base.height / 2, '#ff00aa'), text('Open day', 100, 100, 600, 90, { wt: 700 })]
      const c = await bleedTo([{ ...s.pages[0], objects }], s.base, s.base.print)
      e.setPrint(c.print, { pages: c.pages })
    })
    const reach = async () => page.evaluate(async () => { const { base, pages } = (await window.__mod('/src/stores/editor.ts')).useEditor.getState(), o = pages[0].objects[0]; return [o.left, o.left + o.width * o.scaleX - base.width].map((v) => Math.round((v / base.print.ppi) * 25.4 * 10) / 10) })
    equal(await reach(), [-3, 3], 'bleed of 3 mm')
    await type('Bleed', 5)
    await until(async () => JSON.stringify(await reach()) === '[-5,5]', 'the background in the larger bleed')
  })

  await step('another paper size scales the work and can be undone', async () => {
    const before = await print(), size = (o) => Math.round(o.pages[0].objects[1].fontSize)
    const was = size(await state(page))
    await side.locator('label', { hasText: /^Size/ }).locator('select').selectOption('a5')
    await until(async () => (await field('Width').inputValue()) === '148', 'the new width')
    const now = await print(), k = (now.width / now.print.ppi) / (before.width / before.print.ppi)
    check(Math.abs((size(await state(page)) / now.print.ppi) / (was / before.print.ppi) - k) < 0.02, 'letters grow with the paper')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.__editor.undo())
    await until(async () => (await print()).width === before.width, 'the old size')
    await page.evaluate(() => window.__editor.redo())
    await until(async () => (await print()).width === now.width, 'the new size again')
  })

  await step('folds and guides are placed in real lengths', async () => {
    await side.locator('summary', { hasText: 'Folds' }).first().click()
    await side.getByRole('button', { name: 'Upright fold' }).click()
    await side.getByLabel('Fold 1 position').fill('50')
    await side.getByLabel('Fold 1 position').press('Enter')
    await side.locator('summary', { hasText: 'Guides' }).click()
    await side.getByRole('button', { name: 'Level guide' }).click()
    await until(async () => { const p = (await print()).print; return p.folds[0]?.at === 50 && p.guides[0]?.axis === 'y' }, 'the lines')
  })

  await step('guides come out of the rulers, move, and go back in', async () => {
    const guides = async () => (await print()).print.guides, start = (await guides()).length
    await page.evaluate(() => window.__editor.setView({ rulers: true }))
    const stage = await page.getByTestId('stage').boundingBox(), view = await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().view), ppi = (await print()).print.ppi
    const at = (mm) => stage.x + view.x + (mm / 25.4) * ppi * view.zoom, mid = stage.y + stage.height / 2
    await page.locator('[data-ruler-guide="x"]').waitFor()
    await page.mouse.move(stage.x + 8, mid); await page.mouse.down(); await page.mouse.move(at(20), mid, { steps: 6 })
    await page.getByText(/^20(\.5)? mm$|^19\.5 mm$/).waitFor()
    await page.mouse.up()
    await until(async () => (await guides()).length === start + 1, 'the new guide')
    check(Math.abs((await guides()).at(-1).at - 20) <= 0.5, `the guide is at ${(await guides()).at(-1).at} mm`)
    const handle = page.getByRole('button', { name: /^Guide .* from left$/ })
    await handle.focus(); await page.keyboard.press('ArrowRight')
    await until(async () => Math.abs((await guides()).at(-1).at - 21) <= 0.5, 'the arrow key')
    const b = await handle.boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(stage.x + 6, mid, { steps: 6 }); await page.mouse.up()
    await until(async () => (await guides()).length === start, 'the guide to go')
    await page.keyboard.press('Control+z')
    await until(async () => (await guides()).length === start + 1, 'undo')
    await page.keyboard.press('Control+y')
    await until(async () => (await guides()).length === start, 'redo')
  })

  await step("a printer's own profile can be added and is used", async () => {
    const color = async () => (await print()).print.color, add = side.getByTestId('upload-input')
    await add.setInputFiles({ name: 'broken.icc', mimeType: 'application/octet-stream', buffer: Buffer.from('not a profile at all, just some words in a file') })
    await page.getByText('the contents do not match the file extension').first().waitFor()
    await add.setInputFiles('public/profiles/srgb.icc')
    await page.getByText('This colour profile is not for CMYK printing').first().waitFor()
    equal((await color()).profile, 'fogra39', 'profile after two refusals')
    await add.setInputFiles('public/profiles/crpc6.icc')
    await until(async () => (await color()).profile.startsWith('asset:'), 'the profile to be chosen')
    check((await color()).profileName.length > 3, 'the profile has no name')
    const ink = await page.evaluate(async () => { const c = (await window.__mod('/src/stores/editor.ts')).useEditor.getState().base.print.color, m = await window.__mod('/src/features/print/color.ts'), of = async (p) => [...(await m.engineFor({ ...c, profile: p })).cmyk(new Uint8Array([200, 40, 90]))]; return [await of(c.profile), await of('crpc6'), await of('fogra39')] })
    equal(ink[0], ink[1], 'inks of the added profile'); check(String(ink[0]) !== String(ink[2]), 'the added profile makes no difference')
    await side.getByLabel('Paper and press').selectOption('fogra39')
    await until(async () => (await color()).profile === 'fogra39' && !(await color()).profileName, 'the old profile')
  })

  await step('everything is there after a refresh', async () => {
    await saved(page)
    await page.reload()
    await ready(page, 30000)
    const p = (await print()).print
    equal([p.bleed, p.folds, p.guides.length, p.unit], [5, [{ axis: 'x', at: 50 }], 1, 'mm'], 'settings')
  })

  await step('screen and print colours are compared', async () => {
    await page.getByRole('button', { name: 'Print', exact: true }).click()
    await side.getByRole('button', { name: 'Compare screen and print colours' }).click()
    await side.getByText('#ff00aa').waitFor({ timeout: 30000 })
    await side.getByText('Prints duller').first().waitFor()
  })

  await step('the print-ready PDF has the right cut, bleed and page order', async () => {
    await page.evaluate(async () => window.__editor.duplicatePage((await window.__mod('/src/stores/editor.ts')).useEditor.getState().pageId))
    await side.getByRole('button', { name: 'Check and download' }).click()
    await page.getByRole('radio', { name: 'Download', exact: true }).click()
    const file = await download(page, () => page.getByRole('dialog').getByRole('button', { name: 'Download PDF' }).click()), f = inside(file.data), n = (await state(page)).pages.length
    check(file.name.endsWith('print.pdf'), `file name ${file.name}`)
    equal([f.trim.length, f.trim[0], f.bleed[0]], [n, [148, 210], [158, 220]], 'boxes')
    check(f.media[0][0] > 158 && f.intent && !f.claims, 'room for marks, a colour profile, and no claim that was not checked')
    await page.getByRole('dialog').getByText(/downloaded/).waitFor()
  })
  await step('without marks the page ends at the bleed', async () => {
    await page.getByRole('dialog').getByText("Printer's marks").click()
    const f = inside((await download(page, () => page.getByRole('dialog').getByRole('button', { name: 'Download PDF' }).click())).data)
    equal(f.media[0], [158, 220], 'whole page')
    await page.keyboard.press('Escape')
  })

  await step('any design can be set up for print without changes to it', async () => {
    await page.goto(BASE)
    await page.evaluate(async () => { const { createDesign } = await window.__mod('/src/stores/library.ts'), { page: p, box } = await window.__mod('/src/features/templates/dsl.ts'); const d = await createDesign({ title: 'Old poster', categoryId: 'custom', width: 1000, height: 1500, pages: [p('One', '#ffffff', [box(100, 100, 200, 200, '#7100d6')])] }); location.href = `/design/${d.id}` })
    await page.waitForURL(/\/design\//)
    await ready(page, 30000)
    check(!(await print()).print, 'no print settings before')
    await page.getByRole('button', { name: 'File menu' }).click()
    await page.getByRole('menuitem', { name: 'Set up for print' }).click()
    await side.getByLabel('What will it be?').selectOption('poster')
    await side.getByRole('button', { name: 'Set up for print' }).click()
    await until(async () => (await print()).print, 'print settings')
    await page.evaluate(() => window.__editor.undo())
    await until(async () => { const b = await print(); return !b.print && b.width === 1000 }, 'the design as it was')
  })
}
