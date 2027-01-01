import { strFromU8, unzipSync } from 'fflate'
import { BASE, check, equal, exportAs, ready, saved, until } from '../helpers.mjs'
import { blank, click, item, openSheet, pick, savedSheet, session, side, tool, type } from '../sheet.mjs'

/* What a spreadsheet gives to the rest of CANVIO: charts that keep following it, tables, pictures and pages made from rows. */

const charts = (page) => page.evaluate(() => window.__editor.canvas.getObjects().filter((o) => o.chart).map((o) => ({ id: o.id, kind: o.chart.plot?.kind, title: o.chart.plot?.title, values: o.chart.plot?.series.map((s) => s.values), labels: o.chart.plot?.labels, link: !!o.chart.link })))
const send = async (page, to) => { await page.getByRole('dialog').getByRole('button', { name: to, exact: true }).click(); await page.getByRole('button', { name: 'Open', exact: true }).click(); await page.waitForURL((u) => !u.pathname.startsWith('/sheet/')) }
const text = (page) => page.evaluate(() => window.__editor.canvas.getObjects().map((o) => o.text).filter(Boolean))

export default async function ({ page }, step) {
  let sheet, deck, doc
  const back = async () => { await page.goto(`${BASE}/sheet/${sheet}`); await openSheet(page) }
  const change = async (n) => { await back(); await type(page, 'B2', [[n]]); await savedSheet(page) }
  const chartUse = async () => { await page.getByTestId('chart').dblclick(); await side(page).getByRole('button', { name: 'Use in a project' }).click() }
  await step('numbers and a chart', async () => {
    sheet = await blank(page)
    await type(page, 'A1', [['Name', 'Amount', 'City'], ['Ana', '30', 'Rome'], ['Ben', '20', 'Oslo'], ['Cy', '50', 'Lima']])
    await pick(page, 'A1:B4'); await tool(page, 'Add chart'); await side(page).getByLabel('Chart title').fill('Shares'); await page.keyboard.press('Enter')
  })
  await step('17. the chart goes into a new presentation', async () => {
    await side(page).getByRole('button', { name: 'Use in a project' }).click(); await send(page, 'Presentation'); await ready(page); deck = page.url()
    const [c, more] = await charts(page); check(c && !more, 'one chart'); equal([c.kind, c.title, c.labels, c.values, c.link], ['column', 'Shares', ['Ana', 'Ben', 'Cy'], [[30, 20, 50]], true], 'the same chart, following the sheet')
  })
  await step('its look can change here, and its numbers still follow the spreadsheet', async () => {
    await page.evaluate(() => window.__editor.select([window.__editor.canvas.getObjects().find((o) => o.chart).id]))
    const p = page.getByTestId('plot-editor'); if (!(await p.count())) await page.getByRole('button', { name: /^(Edit chart|Edit data|Chart)/ }).first().click()
    await p.getByRole('button', { name: 'Bar', exact: true }).click(); await until(async () => (await charts(page))[0].kind === 'bar', 'bars'); await saved(page)
    await change('80'); await page.goto(deck); await ready(page)
    await until(async () => (await charts(page))[0].values[0][0] === 80, 'the new number arrives by itself'); equal((await charts(page))[0].kind, 'bar', 'the look of this design stays')
    await saved(page)
  })
  await step('in PowerPoint it is a real chart, in a PDF it is there too', async () => {
    const z = unzipSync(new Uint8Array((await exportAs(page, 'PPTX')).data)), part = Object.keys(z).find((n) => /charts\/chart\d*\.xml$/.test(n)); check(part, 'a chart part'); const x = strFromU8(z[part]); check(/<c:v>80<\/c:v>/.test(x) && /barDir val="bar"/.test(x), 'with the numbers and the kind')
    check((await exportAs(page, 'PDF')).data.length > 3000, 'a PDF')
  })
  await step('it can stop following and be edited here', async () => {
    await page.evaluate(() => window.__editor.select([window.__editor.canvas.getObjects().find((o) => o.chart).id]))
    const p = page.getByTestId('plot-editor'); if (!(await p.count())) await page.getByRole('button', { name: /^(Edit chart|Edit data|Chart)/ }).first().click()
    await p.getByRole('button', { name: 'Stop following and edit the numbers here' }).click(); await until(async () => !(await charts(page))[0].link, 'on its own'); await saved(page)
    await change('5'); await page.goto(deck); await ready(page); await page.waitForTimeout(800); equal((await charts(page))[0].values[0][0], 80, 'left alone')
  })
  await step('infographic', async () => {
    await back(); await chartUse(); await send(page, 'Infographic'); await ready(page); equal((await charts(page)).map((c) => [c.values[0][0], c.link]), [[5, true]], 'a linked chart')
  })
  await step('document: the chart as a picture that follows, the cells as a table', async () => {
    await back(); await chartUse(); await send(page, 'Document'); doc = page.url(); const img = page.locator('.ProseMirror img').first(); await img.waitFor()
    const mark = async () => page.evaluate(async () => { const i = document.querySelector('.ProseMirror img'); const c = Object.assign(document.createElement('canvas'), { width: 60, height: 40 }), g = c.getContext('2d'); await i.decode(); g.drawImage(i, 0, 0, 60, 40); return c.toDataURL() })
    const was = await mark(); await page.waitForSelector('[data-status="saved"]')
    await change('95'); await page.goto(doc); await img.waitFor(); await until(async () => (await mark()) !== was, 'the picture shows the new numbers'); await page.waitForSelector('[data-status="saved"]')
    await back(); await pick(page, 'A1:C4'); await page.getByRole('button', { name: 'File menu' }).click(); await item(page, 'Use selection in a project')
    await page.getByRole('dialog').getByRole('button', { name: /document/i }).last().click(); await page.getByRole('button', { name: 'Open', exact: true }).click(); await page.waitForURL(doc)
    const t = page.locator('.ProseMirror table').first(); await t.waitFor(); equal((await t.locator('tr').first().locator('th, td').allInnerTexts()).map((x) => x.trim()), ['Name', 'Amount', 'City'], 'a table that can be edited'); equal(await t.locator('tr').count(), 4, 'all rows')
  })
  await step('cells as a picture on a poster', async () => {
    await back(); await pick(page, 'A1:C4'); await page.getByRole('button', { name: 'File menu' }).click(); await item(page, 'Use selection in a project'); await send(page, 'Poster'); await ready(page)
    equal(await page.evaluate(() => window.__editor.canvas.getObjects().map((o) => o.kind)), ['image'], 'one picture')
  })
  await step('16. a page for every row, from a simple card and from an own design', async () => {
    await back(); await click(page, 'A2'); await page.getByRole('button', { name: 'File menu' }).click(); await item(page, 'Fill a design from rows')
    const d = page.getByRole('dialog'); equal(await d.getByLabel(/^Rows/).inputValue(), 'A1:C4', 'the table is found'); await d.getByRole('button', { name: 'Make 3 pages' }).click(); await page.getByRole('button', { name: 'Open', exact: true }).last().click(); await page.waitForURL(/\/design\//); await ready(page)
    equal(await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().pages.length), 3, 'three cards'); check((await text(page)).some((t) => /Ana/.test(t)), 'the first one is for Ana')
    await page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => /Ana/.test(x.text ?? '')); window.__editor.select([o.id]); window.__editor.replaceText('Hello {{name}} from {{City}}') }); await saved(page)
    const own = page.url().split('/').pop(); await back(); await click(page, 'A2'); await page.getByRole('button', { name: 'File menu' }).click(); await item(page, 'Fill a design from rows')
    await d.getByLabel('Design to fill').selectOption(own); await d.getByRole('button', { name: /^Make \d+ pages/ }).click(); await page.getByRole('button', { name: 'Open', exact: true }).last().click(); await page.waitForURL((u) => u.pathname.startsWith('/design/') && !u.pathname.endsWith(own)); await ready(page)
    check((await text(page)).includes('Hello Ana from Rome'), `names are filled in whatever their capitals: ${await text(page)}`)
  })
  await step('the spreadsheet itself has not changed', async () => { await back(); equal(await session(page, (s) => s.view.charts.size), 1, 'one chart') })
}
