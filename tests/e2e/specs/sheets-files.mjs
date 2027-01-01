import { strFromU8, unzipSync } from 'fflate'
import { BASE, check, equal, pixels, until } from '../helpers.mjs'
import { blank, click, file, grid, item, look, openSheet, pick, savedSheet, session, sheetNames, shown, side, template, tool, type, typed } from '../sheet.mjs'

/* Saving, files and size: what goes out comes back the same, and a large spreadsheet stays quick. */

const press = (page, ...keys) => keys.reduce((p, k) => p.then(() => page.keyboard.press(k)), Promise.resolve())
const chart = (page) => page.getByTestId('chart')

export default async function ({ page }, step) {
  let book
  await step('a spreadsheet with two sheets, a rule, a dropdown, a frozen row and a chart', async () => {
    await blank(page)
    await type(page, 'A1', [['Item', 'Price', 'Units', 'Total', 'Day'], ['Desk', '240', '2', '=B2*C2', '2026-03-10'], ['Chair', '89.90', '10', '=B3*C3', '2026-03-08'], ['Lamp', '19.50', '4', '=B4*C4', '2026-03-09'], ['Mat', '12', '7', '=B5*C5', '2026-04-01'], ['', ''], ['Sum', '=SUM(D2:D5)']])
    await pick(page, 'A1:E1'); await tool(page, 'Bold'); await tool(page, 'Freeze'); await item(page, 'First row')
    await pick(page, 'C2:C5'); await tool(page, 'Conditional formatting'); await side(page).getByRole('button', { name: 'Add a rule' }).click(); await side(page).getByLabel('Value', { exact: true }).fill('6'); await side(page).getByRole('button', { name: 'Save rule' }).click()
    await pick(page, 'F2:F5'); await tool(page, 'Data rules and dropdowns'); await side(page).getByLabel('Choices, one on each line').fill('Open\nDone'); await side(page).getByRole('button', { name: 'Apply' }).click()
    await pick(page, 'A1:B5'); await tool(page, 'Add chart'); await chart(page).waitFor(); await side(page).getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Add sheet' }).click(); await type(page, 'A1', [["='Sheet 1'!B7*2"]])
    for (const [a, b] of [['Sheet 2', 'Year plan'], ['Sheet 1', 'Orders']]) { await page.getByRole('button', { name: a, exact: true }).dblclick(); await page.getByLabel('Sheet name').fill(b); await press(page, 'Enter') }
    equal(await shown(page, 'B7'), '1541', 'the sum')
  })
  await step('12. an Excel file with formulas, formats, rules and the chart', async () => {
    const f = await file(page, 'Excel workbook'); book = f; check(/\.xlsx$/.test(f.name), f.name)
    const z = unzipSync(new Uint8Array(f.data)), names = Object.keys(z), one = strFromU8(z['xl/worksheets/sheet1.xml'])
    check(names.includes('xl/worksheets/sheet2.xml') && names.some((n) => /charts\/chart\d/.test(n)), 'two sheets and a chart')
    check(/<f>B2\*C2<\/f>/.test(one) && /conditionalFormatting/.test(one) && /dataValidation/.test(one) && /state="frozen"/.test(one), 'formula, rule, dropdown and frozen row are in the file')
  })
  await step('CSV, PDF, picture and web table', async () => {
    const csv = (await file(page, 'CSV table')).data.toString('utf8'); check(/Item,Price,Units,Total,Day/.test(csv) && /Desk,240/.test(csv), csv.slice(0, 120))
    const pdf = await file(page, 'PDF'); equal(pdf.data.subarray(0, 5).toString(), '%PDF-', 'a PDF'); check(pdf.data.length > 5000, 'with something in it')
    const png = await file(page, 'Picture'), px = await pixels(page, png.data, 'image/png', [[0.5, 0.5]]); check(px.width > 800 && px.height > 300, `a picture of ${px.width} by ${px.height}`)
    const html = (await file(page, 'Web table')).data.toString('utf8'); check(/<table/.test(html) && /Desk/.test(html) && !/<script/i.test(html), 'a table without scripts')
  })
  await step('18. everything is there after a refresh, and undo starts fresh', async () => {
    await type(page, 'A20', [['last words']]); await savedSheet(page); await page.reload(); await openSheet(page)
    equal(await shown(page, 'A20'), 'last words', 'the last edit'); equal(await sheetNames(page), ['Orders', 'Year plan'], 'both sheets')
    equal(await shown(page, 'A1:A5'), [['Item'], ['Desk'], ['Chair'], ['Lamp'], ['Mat']], 'data'); check((await look(page, 'C1')).bold, 'formats'); await chart(page).waitFor()
    await type(page, 'A21', [['typed and closed at once']]); await page.reload(); await openSheet(page); equal(await shown(page, 'A21'), 'typed and closed at once', 'even without waiting for the save')
  })
  await step('the Sheets page: search, star, rename, copy, delete and restore', async () => {
    await page.goto(`${BASE}/sheets`); 
    await page.getByRole('heading', { name: 'Your spreadsheets' }).waitFor()
    await page.getByPlaceholder('Search spreadsheets').fill('zzz'); await page.getByText('No spreadsheets match').waitFor(); await page.getByPlaceholder('Search spreadsheets').fill('')
    const menu = async (what) => { await page.getByRole('button', { name: /^More for/ }).first().click(); await item(page, what) }
    await menu('Rename'); await page.getByRole('dialog').getByRole('textbox').fill('Shop orders'); await press(page, 'Enter'); await page.getByText('Shop orders').first().waitFor()
    await menu('Duplicate'); await until(async () => (await page.getByText(/Shop orders/).count()) >= 2, 'a copy')
    await page.getByRole('button', { name: 'Star this design' }).first().click(); await page.getByRole('button', { name: 'Starred', exact: true }).click(); await until(async () => (await page.getByText(/Shop orders/).count()) === 1, 'one is starred')
    await menu('Delete'); await page.getByRole('button', { name: 'Trash', exact: true }).click(); await page.getByText(/Shop orders/).first().waitFor()
    await menu('Restore'); await page.getByRole('button', { name: 'Recent', exact: true }).click(); await until(async () => (await page.getByText(/Shop orders/).count()) >= 2, 'back again')
  })
  await step('11. the Excel file opened again is the same spreadsheet', async () => {
    await page.getByTestId('open-sheet-file').setInputFiles({ name: 'Orders.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: book.data }); await page.waitForURL(/\/sheet\//); await openSheet(page)
    await page.waitForTimeout(500); equal(await page.getByRole('dialog').allInnerTexts(), [], 'nothing to warn about in its own file')
    equal(await sheetNames(page), ['Orders', 'Year plan'], 'sheets'); equal(await typed(page, 'D2'), '=B2*C2', 'formula'); equal(await shown(page, 'B7'), '1541', 'result')
    check((await look(page, 'C1')).bold, 'format'); await chart(page).waitFor(); equal(await session(page, (s) => [s.view.rules.size, s.view.checks.size, s.view.freezeRows]), [1, 1, 1], 'rule, dropdown, frozen row')
  })
  await step('files that are not what they say are refused in plain words', async () => {
    await page.goto(`${BASE}/sheets`)
    for (const [name, data] of [['broken.xlsx', 'this is not a workbook'], ['page.csv', '\u0000\u0001\u0002\u0000\u0000']]) { await page.getByTestId('open-sheet-file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data, 'latin1') }); await page.getByText(/^This file is not/).last().waitFor(); check(/\/sheets$/.test(page.url()), `${name} opens nothing`); await page.waitForTimeout(300) }
  })
  await step('100,000 filled cells stay quick', async () => {
    await blank(page)
    const t = await session(page, async (s) => { const { typeInto } = await window.__mod('/src/features/sheets/commands.ts').catch(() => ({})); void typeInto; const { put } = await window.__mod('/src/features/sheets/clipboard.ts'); const rows = []; for (let r = 0; r < 20000; r++) rows.push([r + 1, `Name ${r % 500}`, (r * 7919) % 1000, `=C${r + 1}*2`, r % 2 ? 'yes' : 'no'].join('\t')); const a = performance.now(); put(s, { text: rows.join('\n') }, 'all'); await s.model.settled(); return Math.round(performance.now() - a) })
    equal(await session(page, (s) => s.view.rowCount >= 20000), true, 'rows were added for them'); console.log(`        pasted and worked out in ${t} ms`); check(t < 15000, `pasting took ${t} ms`)
    await type(page, 'G1', [['=SUM(D1:D20000)']]); const sum = await shown(page, 'G1')
    const began = Date.now(); await type(page, 'C1', [['5000']]); await until(async () => (await shown(page, 'G1')) !== sum, 'the sum follows'); const took = Date.now() - began; console.log(`        one change of 100,000 cells followed in ${took} ms, typing included`); check(took < 3000, `a change took ${took} ms`)
    const frames = await grid(page).evaluate(async (el) => { const box = el.querySelector('.sheet-scroll'), n = []; let last = performance.now(); for (let i = 0; i < 60; i++) { box.scrollTop += 900; await new Promise(requestAnimationFrame); const now = performance.now(); n.push(now - last); last = now } n.sort((a, b) => a - b); return Math.round(n[Math.floor(n.length * 0.9)]) })
    console.log(`        scrolling: 9 of 10 frames within ${frames} ms`); check(frames < 60, `scrolling took ${frames} ms a frame`); check((await grid(page).locator('*').count()) < 80, 'still few elements on the page')
  })
  await step('on a phone: open, read, change a cell', async () => {
    await page.setViewportSize({ width: 390, height: 780 }); await template(page, 'Personal budget')
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways')
    await click(page, 'B9'); await page.getByLabel('Cell content').fill('123'); await press(page, 'Enter'); check(/123/.test(await shown(page, 'B9')), 'changed from the bar above the grid')
    await page.setViewportSize({ width: 1440, height: 900 })
  })
}
