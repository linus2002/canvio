import { readFile } from 'node:fs/promises'
import { BASE, download, until } from './helpers.mjs'

/* Working in a spreadsheet the way people do: with the mouse on the grid and the keyboard. */

export const grid = (page) => page.getByTestId('grid').last()
export const openSheet = async (page) => { await grid(page).waitFor({ timeout: 60000 }); await until(() => grid(page).evaluate((el) => !!el.__grid?.at.current), 'the grid is drawn') }
export async function blank(page) {
  await page.goto(`${BASE}/sheets`)
  await page.getByRole('button', { name: 'Blank spreadsheet' }).click()
  await openSheet(page)
  return page.url().split('/').pop()
}
export async function template(page, name) {
  await page.goto(`${BASE}/sheets`)
  await page.getByRole('button', { name: new RegExp(`^${name}(,|\\s|$)`) }).click()
  await openSheet(page)
  return page.url().split('/').pop()
}
const parse = (a) => { const [, c, r] = /^([A-Z]+)(\d+)$/.exec(a); return { c: [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1, r: Number(r) - 1 } }
/** The middle of a cell on screen, scrolled into view first. */
export async function spot(page, a) {
  const { r, c } = parse(a)
  return grid(page).evaluate(async (el, [r, c]) => {
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))) // drawn once more after the last change
    const { s, at } = el.__grid, box = el.getBoundingClientRect()
    let l = at.current
    if (l.y(r) + 4 > l.h || l.x(c) + 4 > l.w || l.y(r) < (r < s.view.freezeRows ? 24 : 24 + l.fh) || l.x(c) < (c < s.view.freezeCols ? l.side : l.side + l.fw)) { s.reveal(r, c); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); l = at.current }
    return { x: box.left + l.x(c) + (l.cols.size(c) * l.k) / 2, y: box.top + l.y(r) + (l.rows.size(r) * l.k) / 2, left: box.left + l.x(c), top: box.top + l.y(r), w: l.cols.size(c) * l.k, h: l.rows.size(r) * l.k, head: box.top + 12, side: box.left + l.side / 2 }
  }, [r, c])
}
export async function click(page, a, o) { const p = await spot(page, a); await page.mouse.click(p.x, p.y, o) }
/** Drags from one cell to another, such as `B2:D9`. */
export async function pick(page, range) {
  const [a, b = a] = range.split(':'), from = await spot(page, a)
  if (a === b) return page.mouse.click(from.x, from.y)
  const to = await spot(page, b)
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 6 }); await page.mouse.up()
}
/** Types rows from a cell on: Tab to the right, Enter to the next row. */
export async function type(page, a, rows) {
  await click(page, a)
  for (const row of rows) { for (const [i, v] of row.entries()) { if (v !== '') await page.keyboard.type(String(v)); if (i < row.length - 1) await page.keyboard.press('Tab') } await page.keyboard.press('Enter') }
}
/** What a cell shows, for one address or for every cell of a range. */
export const shown = (page, range, sheet) => {
  const [a, b = a] = range.split(':'), p = parse(a), q = parse(b)
  return grid(page).evaluate(async (el, [p, q, sheet]) => {
    const { s } = el.__grid; await s.model.settled()
    const v = sheet ? [...s.model.views.values()].find((x) => x.name === sheet) : s.view
    if (!v) return `no sheet ${sheet}`
    const out = []; for (let r = p.r; r <= q.r; r++) { const row = []; for (let c = p.c; c <= q.c; c++) row.push(v.text(r, c)); out.push(row) }
    return out.length === 1 && out[0].length === 1 ? out[0][0] : out
  }, [p, q, sheet])
}
/** What was typed in a cell, with formulas as people read them. */
export const typed = async (page, a) => { await click(page, a); return page.getByLabel('Cell content').inputValue() }
export const look = (page, a) => { const p = parse(a); return grid(page).evaluate((el, p) => ({ ...el.__grid.s.view.styleAt(p.r, p.c) }), p) }
export const sheetNames = (page) => grid(page).evaluate((el) => el.__grid.s.model.shown.map((v) => v.name))
export const session = (page, fn, arg) => grid(page).evaluate((el, [f, a]) => new Function('s', 'a', `return (${f})(s, a)`)(el.__grid.s, a), [fn.toString(), arg])
export const savedSheet = (page) => page.waitForSelector('[data-status="saved"]')
export const tool = (page, name) => page.getByRole('toolbar', { name: 'Spreadsheet tools' }).getByRole('button', { name, exact: true }).click()
export const item = (page, name) => page.getByRole('menuitem', { name }).first().click()
export const side = (page) => page.getByTestId('sheet-panel')
export async function file(page, format, set) {
  await page.getByRole('button', { name: 'Download', exact: true }).first().click()
  const d = page.getByRole('dialog')
  await d.getByRole('radio', { name: new RegExp(`^${format}`) }).click()
  await set?.(d)
  const f = await download(page, () => d.getByRole('button', { name: /^Download/ }).click())
  await d.waitFor({ state: 'detached' })
  return f
}
/** The real screen colour at a point. */
export const seen = async (page, x, y) => { const b = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } }); return page.evaluate(async (d) => { const m = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()), c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(m, 0, 0); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3) }, b.toString('base64')) }
export const bytes = (p) => readFile(p)
