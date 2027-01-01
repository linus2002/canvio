import { unzipSync } from 'fflate'
import { BASE, check, drag, equal, exportAs, near, newDesign, objects, pixels, ready, saved, state, until } from '../helpers.mjs'

/* All pages of a design stand below each other in one workspace. */

const names = async (page) => (await state(page)).pages.map((p) => p.name)
const bar = (page, n) => page.getByRole('group', { name: `Page ${n}`, exact: true })
/** Where every page is on screen, from the same numbers the interface uses. */
const places = (page) => page.evaluate(() => {
  const v = window.__editor.pageView, o = v.origin, r = window.__editor.canvas.upperCanvasEl.getBoundingClientRect()
  return v.slots().map((s) => ({ id: s.id, x: r.left + o.x + s.left, y: r.top + o.y + s.top, w: s.width, h: s.height, top: r.top, bottom: r.bottom }))
})
const calm = async (page) => { await page.waitForFunction(() => !window.__editor.pageView.moving && !window.__editor.loading); await ready(page) }
const settled = async (page, n) => { await until(async () => { const s = await state(page); return s.pages.findIndex((p) => p.id === s.pageId) === n - 1 }, `page ${n} is live`); await calm(page) }
const middle = async (page) => { const b = await page.getByTestId('stage').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
/** A pixel of the workspace as it is drawn. */
const pixel = (page, x, y) => page.evaluate(([x, y]) => { const c = window.__editor.canvas, r = c.lowerCanvasEl.getBoundingClientRect(), k = c.getRetinaScaling(); return [...c.lowerCanvasEl.getContext('2d').getImageData((x - r.left) * k, (y - r.top) * k, 1, 1).data] }, [x, y])

export default async function ({ page }, step) {
  await step('new pages stand below each other, with a gap and in the middle', async () => {
    await newDesign(page, 'Social media post')
    await calm(page)
    await bar(page, 1).getByRole('button', { name: 'Add page' }).click()
    await settled(page, 2)
    for (const n of [2, 3, 4]) { await bar(page, n).getByRole('button', { name: 'Add page' }).click(); await settled(page, n + 1) }
    equal(await names(page), ['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5'], 'names')
    const at = await places(page), gaps = at.slice(1).map((p, i) => Math.round(p.y - at[i].y - at[i].h))
    check(gaps.every((g) => g === gaps[0] && g >= 40), `gaps ${gaps}`)
    check(new Set(at.map((p) => Math.round(p.x + p.w / 2))).size === 1, 'one middle line')
    equal(new Set((await state(page)).pages.map((p) => p.id)).size, 5, 'every page has its own id')
  })
  await step('pages are named in place, and the name shows everywhere', async () => {
    for (const [n, title] of [[1, 'Introduction'], [2, 'Company overview'], [3, 'Our services']]) {
      await page.getByRole('list', { name: 'Pages' }).getByRole('button', { name: `Page ${n}`, exact: true }).click()
      await settled(page, n)
      const input = bar(page, n).getByLabel(`Title of page ${n}`)
      await input.fill(title)
      await input.press('Enter')
    }
    equal(await names(page), ['Introduction', 'Company overview', 'Our services', 'Page 4', 'Page 5'], 'names')
    await page.getByRole('list', { name: 'Pages' }).getByRole('button', { name: 'Page 2, Company overview' }).waitFor()
    // Escape keeps the old name, and an empty one goes back to the number.
    const input = bar(page, 3).getByLabel('Title of page 3')
    await input.fill('Nonsense'); await input.press('Escape')
    await until(async () => (await input.inputValue()) === 'Our services', 'the old title is back')
    equal((await names(page))[2], 'Our services', 'nothing changed')
  })
  await step('scrolling moves through the document, and the page number follows', async () => {
    await page.keyboard.press('Home')
    await settled(page, 1)
    const m = await middle(page), one = (await places(page))[0]
    await page.mouse.move(m.x, m.y)
    await page.mouse.wheel(0, one.h * 0.8 + 68)
    await page.getByRole('button', { name: /^Page 2 of 5/ }).waitFor()
    await settled(page, 2)
    await page.mouse.wheel(0, 20000)
    await settled(page, 5)
    const last = (await places(page)).at(-1)
    check(last.y + last.h <= last.bottom + 1 && last.y >= last.top, `the wheel stops at the last page: ${JSON.stringify(last)}`)
    await page.mouse.wheel(0, -20000)
    await settled(page, 1)
    check((await places(page))[0].y >= one.top, 'and at the first')
  })
  await step('the page number in the strip and the scroll bar go there smoothly', async () => {
    const seen = page.evaluate(() => new Promise((ok) => {
      const v = window.__editor.pageView, out = new Set(), end = performance.now() + 8000
      let went = false
      const look = () => { if (v.moving) { went = true; out.add(Math.round(v.origin.y)) } if ((went && !v.moving) || performance.now() > end) ok(out.size); else requestAnimationFrame(look) }
      look()
    }))
    await page.getByRole('list', { name: 'Pages' }).getByRole('button', { name: 'Page 4', exact: true }).click()
    const shown = await seen
    check(shown >= 4, `the way there is shown: ${shown} places`)
    await settled(page, 4)
    const s = page.getByRole('scrollbar', { name: 'Scroll through the pages' }), b = await s.boundingBox()
    await page.mouse.click(b.x + b.width / 2, b.y + 4)
    await settled(page, 1)
    equal(await s.getAttribute('aria-valuenow'), '0', 'the bar is at the top')
    await drag(page, { x: b.x + b.width / 2, y: b.y + 10 }, { x: b.x + b.width / 2, y: b.y + b.height - 4 })
    await settled(page, 5)
  })
  await step('pages are edited on their own', async () => {
    for (const [n, color] of [[1, '#d62839'], [2, '#1b7f5c']]) {
      await page.getByRole('list', { name: 'Pages' }).getByRole('button', { name: new RegExp(`^Page ${n}`) }).click()
      await settled(page, n)
      await page.keyboard.press('r')
      await until(async () => (await objects(page)).length === 1, 'a rectangle')
      await page.evaluate((color) => { const e = window.__editor; e.setFill({ type: 'color', color }); e.transform({ width: 600, height: 600 }); e.align('center'); e.align('middle') }, color)
      await page.keyboard.press('Escape')
    }
    const { pages } = await state(page)
    equal(pages.map((p) => p.objects.length), [1, 1, 0, 0, 0], 'one element on each of two pages')
    equal(pages.slice(0, 2).map((p) => p.objects[0].fill), ['#d62839', '#1b7f5c'], 'their colours')
  })
  await step('pages that are not open are drawn too', async () => {
    await page.evaluate(() => window.__editor.zoomTo(0.2))
    await calm(page)
    await page.keyboard.press('Home')
    await settled(page, 1)
    const at = await places(page), two = at[1]
    check(two.y + two.h < two.bottom, 'page 2 is in view')
    await until(async () => near(await pixel(page, two.x + two.w / 2, two.y + two.h / 2), [27, 127, 92]), 'page 2 shows its green square')
    check(near(await pixel(page, at[0].x + at[0].w / 2, at[0].y + at[0].h / 2), [214, 40, 57]), 'page 1 shows its red one')
  })
  await step('one press on another page picks what is there, and it can be dragged at once', async () => {
    const two = (await places(page))[1], c = { x: two.x + two.w / 2, y: two.y + two.h / 2 }
    await page.mouse.move(c.x, c.y)
    await page.mouse.down()
    await settled(page, 2)
    await until(async () => (await state(page)).selection, 'picked')
    const before = (await objects(page))[0].left
    await page.mouse.move(c.x + 20, c.y + 3, { steps: 6 })
    await page.mouse.up()
    await until(async () => (await objects(page))[0].left > before + 30, 'moved')
    equal((await state(page)).pages.map((p) => p.objects.length), [1, 1, 0, 0, 0], 'nothing went to another page')
    await page.keyboard.press('Control+z')
    await until(async () => Math.abs((await objects(page))[0].left - before) < 1, 'undone')
  })
  await step('something dragged onto another page goes to live there', async () => {
    await page.keyboard.press('Escape')
    const at = await places(page), from = { x: at[1].x + at[1].w / 2, y: at[1].y + at[1].h / 2 }
    await drag(page, from, { x: at[0].x + at[0].w / 2 + 6, y: at[0].y + at[0].h / 2 + 6 }, 14)
    await settled(page, 1)
    await until(async () => (await state(page)).pages[0].objects.length === 2, 'on page 1')
    const s = await state(page)
    equal(s.pages.map((p) => p.objects.length), [2, 0, 0, 0, 0], 'moved, not copied')
    equal(s.selection?.ids?.length, 1, 'still selected')
    await page.keyboard.press('Control+z')
    await until(async () => { const p = (await state(page)).pages; return p[0].objects.length === 1 && p[1].objects.length === 1 }, 'one step back')
    await calm(page)
  })
  await step('dropping an element on a page adds it to that page', async () => {
    await page.keyboard.press('Escape')
    const at = await places(page)
    await page.evaluate(([x, y]) => {
      const dt = new DataTransfer(), el = document.querySelector('[data-testid=stage]')
      dt.setData('application/x-canvio', JSON.stringify({ type: 'shape', id: 'circle' }))
      for (const t of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(t, { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }))
    }, [at[2].x + at[2].w / 4, at[2].y + at[2].h / 4])
    await until(async () => (await state(page)).pages[2].objects.length === 1, 'on page 3')
    await settled(page, 3)
    const [o] = await objects(page), half = 1080 / 4
    check(Math.abs(o.left + o.width / 2 - half) < 12 && Math.abs(o.top + o.height / 2 - half) < 12, 'where it was dropped')
  })
  await step('move, duplicate and delete from the toolbar', async () => {
    await page.keyboard.press('Escape')
    await bar(page, 3).getByRole('button', { name: 'Move page up' }).click()
    await until(async () => (await names(page))[1] === 'Our services', 'moved up')
    await calm(page)
    await bar(page, 2).getByRole('button', { name: 'Move page down' }).click()
    await until(async () => (await names(page))[2] === 'Our services', 'moved down')
    await calm(page)
    await bar(page, 3).getByRole('button', { name: 'Duplicate page' }).click()
    await until(async () => (await names(page)).length === 6, 'duplicated')
    equal((await names(page))[3], 'Our services copy', 'its name')
    await calm(page)
    await page.evaluate(() => { const e = window.__editor; e.selectAll(); e.setFill({ type: 'color', color: '#0057b8' }) })
    await until(async () => (await state(page)).pages[3].objects[0].fill === '#0057b8', 'the copy changes')
    check((await state(page)).pages[2].objects[0].fill !== '#0057b8', 'the original does not')
    await page.keyboard.press('Escape')
    await bar(page, 4).getByRole('button', { name: 'Delete page' }).click()
    await until(async () => (await names(page)).length === 5, 'deleted')
    await calm(page)
  })
  await step('a locked page cannot be changed', async () => {
    await page.keyboard.press('Home')
    await settled(page, 1)
    await bar(page, 1).getByRole('button', { name: 'Lock page' }).click()
    const was = JSON.stringify((await state(page)).pages[0].objects), at = (await places(page))[0]
    await drag(page, { x: at.x + at.w / 2, y: at.y + at.h / 2 }, { x: at.x + at.w / 2 + 40, y: at.y + at.h / 2 + 10 })
    equal((await state(page)).selection, null, 'nothing is picked')
    await page.keyboard.press('t')
    await page.getByText('This page is locked. Unlock it to make changes.').first().waitFor()
    await page.evaluate(() => window.__editor.setBackground({ type: 'color', color: '#000000' }))
    // Even something that changes the canvas directly is taken back.
    await page.evaluate(() => { const e = window.__editor; e.canvas.getObjects()[0].set({ left: 5 }); e.commit() })
    await calm(page)
    await bar(page, 1).getByRole('button', { name: 'Delete page' }).click()
    const s = await state(page)
    equal([JSON.stringify(s.pages[0].objects), s.pages[0].background.color, s.pages.length], [was, '#ffffff', 5], 'all as it was')
    check(Math.abs((await objects(page))[0].left - 5) > 1, 'on the canvas too')
    await bar(page, 1).getByRole('button', { name: 'Unlock page' }).click()
    await page.keyboard.press('c')
    await until(async () => (await state(page)).pages[0].objects.length === 2, 'unlocked, it changes again')
    await page.keyboard.press('Delete')
    await until(async () => (await state(page)).pages[0].objects.length === 1, 'and back')
  })
  await step('the page menu copies, pastes, resizes and opens the background', async () => {
    const at = (await places(page))[1]
    await page.mouse.click(at.x + 6, at.y + 6, { button: 'right' })
    const menu = page.getByRole('menu')
    await menu.getByRole('menuitem', { name: 'Copy page' }).click()
    await settled(page, 2)
    await bar(page, 2).getByRole('button', { name: 'More page options' }).click()
    await menu.getByRole('menuitem', { name: 'Paste page' }).click()
    await until(async () => (await names(page)).length === 6, 'pasted')
    equal((await names(page))[2], 'Company overview copy', 'after page 2')
    await settled(page, 3)
    await bar(page, 3).getByRole('button', { name: 'More page options' }).click()
    await menu.getByRole('menuitem', { name: 'Resize page' }).click()
    const d = page.getByRole('dialog')
    await d.getByLabel('Width').fill('1920'); await d.getByLabel('Width').press('Enter')
    await d.getByRole('button', { name: 'Resize this page' }).click()
    await until(async () => (await state(page)).pages[2].size?.width === 1920, 'its own size')
    await calm(page)
    const s = await state(page), p = await places(page)
    equal([s.width, s.height, s.pages.filter((x) => x.size).length], [1920, 1080, 1], 'only this page')
    check(p[2].w > p[1].w * 1.7 && Math.abs(p[2].x + p[2].w / 2 - p[1].x - p[1].w / 2) < 1, 'wider, on the same middle line')
    await bar(page, 3).getByRole('button', { name: 'More page options' }).click()
    await menu.getByRole('menuitem', { name: 'Change background' }).click()
    await until(async () => (await state(page)).tool === 'background', 'the background tool')
    await page.keyboard.press('Escape')
  })
  await step('hide a page', async () => {
    await bar(page, 3).getByRole('button', { name: 'Hide page' }).click()
    await until(async () => (await state(page)).pages[2].hidden === true, 'hidden')
    await bar(page, 3).getByRole('button', { name: 'Show page' }).waitFor()
  })
  await step('the overview puts pages in order, several at a time', async () => {
    await page.getByRole('button', { name: 'All pages' }).click()
    const all = page.getByRole('region', { name: 'All pages' }), tile = (n) => all.getByRole('checkbox', { name: new RegExp(`^Page ${n}\\b`) })
    await tile(5).click()
    await tile(6).click({ modifiers: ['Shift'] })
    await all.getByText('2 of 6 pages selected').waitFor()
    await tile(5).dragTo(tile(1), { targetPosition: { x: 8, y: 60 } })
    await until(async () => (await names(page))[2] === 'Introduction', 'two pages in front')
    equal(await names(page), ['Page 4', 'Page 5', 'Introduction', 'Company overview', 'Company overview copy', 'Our services'], 'order')
    await all.getByRole('button', { name: 'Duplicate' }).click()
    await until(async () => (await names(page)).length === 8, 'both copied')
    await all.getByRole('button', { name: 'Delete' }).click()
    await until(async () => (await names(page)).length === 6, 'copies deleted')
    await all.getByLabel('Title of page 1').fill('Contact'); await all.getByLabel('Title of page 1').press('Enter')
    await tile(6).dblclick()
    await all.waitFor({ state: 'detached' })
    await settled(page, 6)
    await page.keyboard.press('Control+z')
    await until(async () => (await names(page))[0] !== 'Contact', 'the overview is undone like everything else')
    await page.keyboard.press('Control+y')
    await until(async () => (await names(page))[0] === 'Contact', 'redone')
  })
  let order
  await step('names, order, sizes and locks are there after a refresh', async () => {
    await page.evaluate(() => { const e = window.__editor; e.patchPage(e.pageView.slots()[1].id, { locked: true }) })
    await saved(page)
    order = await names(page)
    const url = page.url()
    await page.reload()
    await ready(page)
    equal(await names(page), order, 'after a refresh')
    await page.goto(BASE)
    await page.goto(url)
    await ready(page)
    const s = await state(page)
    equal([s.pages.map((p) => p.name), s.pages[4].size, s.pages[4].hidden, s.pages[1].locked], [order, { width: 1920, height: 1080 }, true, true], 'after opening it again')
  })
  await step('the download has the pages in the same order, each in its own size', async () => {
    const zip = unzipSync(new Uint8Array((await exportAs(page, 'PNG', (d) => d.getByRole('button', { name: /^(All|Select all)/ }).first().click())).data))
    equal(Object.keys(zip), ['01 Contact.png', '02 Page 2.png', '03 Introduction.png', '04 Company overview.png', '05 Company overview copy.png', '06 Our services.png'], 'file names')
    const three = await pixels(page, Buffer.from(zip['03 Introduction.png']), 'image/png', [[0.5, 0.5]]), five = await pixels(page, Buffer.from(zip['05 Company overview copy.png']), 'image/png', [[0.5, 0.5]])
    check(near(three.at[0], [214, 40, 57]), 'the red page is third')
    equal([three.width, five.width, five.height], [1080, 1920, 1080], 'sizes')
    check(near(five.at[0], [27, 127, 92]), 'the copied page has the green square')
  })
  await step('zooming keeps the place under the pointer', async () => {
    await page.keyboard.press('Home')
    await settled(page, 1)
    await page.evaluate(() => window.__editor.zoomTo(0.3))
    await calm(page)
    const at = (await places(page))[1], p = { x: at.x + at.w * 0.7, y: at.y + at.h * 0.4 }
    const zoomIn = async (p, times) => { await page.mouse.move(p.x, p.y); await page.keyboard.down('Control'); for (let i = 0; i < times; i++) await page.mouse.wheel(0, -100); await page.keyboard.up('Control'); await calm(page) }
    const part = (p, b) => [(p.x - b.x) / b.w, (p.y - b.y) / b.h]
    await zoomIn(p, 3)
    const b = (await places(page))[1], one = part(p, b)
    check(b.w > at.w * 1.5, 'larger')
    // While the pages fit across the screen they stay in the middle, so only the height is held.
    check(Math.abs(one[1] - 0.4) < 0.01, `after the first zoom: ${one}`)
    await zoomIn(p, 6)
    const wide = (await places(page))[1], q = { x: p.x - 60, y: p.y + 30 }, before = part(q, wide)
    await zoomIn(q, 3)
    const now = part(q, (await places(page))[1])
    check(Math.abs(now[0] - before[0]) < 0.005 && Math.abs(now[1] - before[1]) < 0.005, `zoomed in: ${before} became ${now}`)
    await page.getByRole('scrollbar', { name: 'Scroll sideways' }).waitFor()
  })
}
