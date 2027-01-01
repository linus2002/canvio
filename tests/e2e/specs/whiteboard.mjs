import { check, drag, equal, exportAs, objects, pixels, ready, saved, screen, startStudio, state, until } from '../helpers.mjs'

export default async function ({ page }, step) {
  const list = async () => (await state(page)).pages[0].objects
  const wires = async () => (await list()).filter((o) => o.connector)
  const center = (id) => page.evaluate((id) => { const p = window.__editor.canvas.getObjects().find((o) => o.id === id).getCenterPoint(); return { x: p.x, y: p.y } }, id)
  const at = async (id) => { const c = await center(id); return screen(page, c.x, c.y) }

  await step('open an empty board', async () => {
    await startStudio(page, 'whiteboard', 'Blank board')
    check(page.url().includes('/whiteboard/'), page.url())
  })
  let one, two
  await step('sticky notes and shapes', async () => {
    await page.getByRole('button', { name: 'Add sticky note, colour 2' }).click()
    await until(async () => (await list()).length === 1, 'a note')
    one = (await list())[0]
    equal(one.card.fill, '#FFC9EC', 'colour')
    await page.keyboard.press('Escape')
    const from = await at(one.id)
    await drag(page, from, { x: from.x - 260, y: from.y - 120 })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add decision' }).click()
    await until(async () => (await list()).length === 2, 'a decision')
    two = (await list()).find((o) => o.card.shape === 'diamond')
    await page.keyboard.press('Escape')
  })
  await step('type on a note, and it grows', async () => {
    const p = await at(one.id)
    await page.mouse.dblclick(p.x, p.y)
    await page.keyboard.type('One long thought that needs a good many more words than fit on the small note it started on, and then some more')
    await page.keyboard.press('Escape')
    const o = await until(async () => { const o = (await list()).find((x) => x.id === one.id); return o.text.startsWith('One long') && o }, 'words')
    check(o.height > 210, `height ${o.height}`)
  })
  await step('a connector follows both ends', async () => {
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Connector' }).click()
    await drag(page, await at(one.id), await at(two.id), 12)
    const [w] = await until(async () => { const w = await wires(); return w.length === 1 && w }, 'one connector')
    equal([w.connector.from.id, w.connector.to.id], [one.id, two.id], 'ends')
    await page.getByRole('radio', { name: 'Select' }).click()
    await page.keyboard.press('Escape')
    const before = JSON.stringify((await wires())[0].path), p = await at(two.id)
    await drag(page, p, { x: p.x + 120, y: p.y + 140 })
    await until(async () => JSON.stringify((await wires())[0].path) !== before, 'the line moved along')
    await page.keyboard.press('Control+z')
    await until(async () => JSON.stringify((await wires())[0].path) === before, 'undo brings the line back')
    await page.keyboard.press('Control+Shift+z')
  })
  await step('Tab grows a mind map', async () => {
    await page.keyboard.press('Escape')
    const p = await at(two.id)
    await page.mouse.click(p.x, p.y)
    const n = (await list()).length
    await page.keyboard.press('Tab')
    await until(async () => (await list()).length === n + 2, 'a branch and its line')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    equal((await wires()).length, 2, 'connectors')
  })
  await step('ready-made boards land clear of each other', async () => {
    await page.getByRole('button', { name: 'Add flowchart' }).click()
    await page.waitForTimeout(600)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add priority matrix' }).or(page.getByRole('button', { name: /^Add .*matrix/ })).first().click()
    await page.waitForTimeout(600)
    await page.keyboard.press('Escape')
    const all = await objects(page), boxes = all.filter((o) => o.text === 'Request arrives' || o.text === 'Do first')
    check(boxes.length === 2 && Math.abs(boxes[0].left - boxes[1].left) > 300, JSON.stringify(boxes.map((b) => b.left)))
  })
  await step('pan and zoom without edges', async () => {
    const before = (await page.evaluate(() => window.__editor.canvas.viewportTransform.slice()))
    await page.keyboard.down('Space')
    await drag(page, { x: 800, y: 500 }, { x: 500, y: 300 })
    await page.keyboard.up('Space')
    const after = await page.evaluate(() => window.__editor.canvas.viewportTransform.slice())
    check(Math.abs(after[4] - before[4] + 300) < 3 && Math.abs(after[5] - before[5] + 200) < 3, 'the board moved with the pointer')
  })
  await step('freehand drawing', async () => {
    const n = (await list()).length
    await page.getByRole('radio', { name: 'Pen' }).click()
    await drag(page, { x: 700, y: 620 }, { x: 860, y: 680 }, 14)
    await until(async () => (await list()).length === n + 1, 'a stroke')
    await page.getByRole('radio', { name: 'Select' }).click()
  })
  await step('saved, and the same after a refresh', async () => {
    await saved(page)
    const before = (await list()).map((o) => o.id)
    await page.reload()
    await ready(page)
    equal((await list()).map((o) => o.id), before, 'elements')
    equal((await wires()).find((w) => w.connector.from.id === one.id)?.connector.to.id, two.id, 'connector')
  })
  await step('PNG holds everything, whatever the view', async () => {
    const f = await exportAs(page, 'PNG')
    const { width, height, at } = await pixels(page, f.data, 'image/png', [[0, 0]])
    check(width > 1200 && height > 700, `${width} x ${height}`)
    equal(at[0], [255, 255, 255, 255], 'corner')
  })
  await step('present shows the board on one page', async () => {
    await page.getByRole('button', { name: 'Present' }).click()
    const p = page.getByRole('dialog', { name: 'Presentation' })
    await p.waitFor()
    await until(() => p.locator('canvas').evaluate((c) => c.width > 600), 'the board is drawn')
    await p.press('Escape')
    await p.waitFor({ state: 'detached' })
  })
}
