import { check, drag, equal, exportAs, media, near, pixels, ready, saved, screen, startStudio, state, until } from '../helpers.mjs'

export default async function ({ page }, step) {
  const now = async () => (await state(page)).pages[0]
  const photos = async () => (await now()).objects.filter((o) => o.kind === 'image')
  const slide = (name, v) => page.getByRole('slider', { name }).fill(String(v))

  await step('start with a layout', async () => {
    await startStudio(page, 'collage', 'Square')
    await page.getByRole('radio', { name: 'Four up' }).click()
    await until(async () => (await now()).objects.filter((o) => o.kind === 'frame').length === 4, 'four places')
  })
  await step('photos fill the places', async () => {
    const f = await media(page)
    const pick = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Add photos' }).click()
    await (await pick).setFiles([f['photo.png'], f['plain.png']])
    await until(async () => (await photos()).length === 2, 'two photos')
    const [a] = await photos()
    check(Math.abs(a.width * a.scaleX - a.height * a.scaleY) < 2, 'cropped to its square place, not stretched')
    check(Math.abs(a.scaleX - a.scaleY) < 1e-6, 'not stretched')
  })
  await step('spacing, border and corners', async () => {
    const box = async () => { const [a] = await photos(); return a.width * a.scaleX }
    const before = await box()
    await slide('Spacing', 60)
    await until(async () => (await box()) < before - 10, 'smaller photos')
    await slide('Rounded corners', 80)
    await until(async () => (await photos())[0].clipPath, 'rounded')
    await slide('Border', 12)
    await until(async () => (await photos())[0].strokeWidth === 12, 'border')
    equal((await now()).collage.gap, 60, 'saved spacing')
  })
  await step('zoom inside a place, and undo it', async () => {
    const [a] = await photos()
    await page.evaluate((id) => window.__editor.select([id]), a.id)
    await slide('Zoom', 2)
    await until(async () => (await photos())[0].width < a.width * 0.6, 'zoomed in')
    await page.keyboard.press('Control+z')
    await until(async () => Math.abs((await photos())[0].width - a.width) < 1, 'undone')
    await page.evaluate(() => window.__editor.deselect())
  })
  await step('drag one photo onto the other to swap them', async () => {
    const mid = (id) => page.evaluate((id) => { const p = window.__editor.canvas.getObjects().find((o) => o.id === id).getCenterPoint(); return [p.x, p.y] }, id)
    const [a, b] = await photos(), pa = await mid(a.id), pb = await mid(b.id)
    await drag(page, await screen(page, ...pa), await screen(page, ...pb), 14)
    await until(async () => { const m = await mid(a.id); return Math.hypot(m[0] - pb[0], m[1] - pb[1]) < 3 }, 'first photo is in the second place')
    const m = await mid(b.id)
    check(Math.hypot(m[0] - pa[0], m[1] - pa[1]) < 3, 'second photo is in the first place')
  })
  await step('another layout keeps the photos', async () => {
    await page.getByRole('radio', { name: 'Two columns' }).click()
    await until(async () => { const p = await photos(); return p.length === 2 && p.every((o) => o.height * o.scaleY > o.width * o.scaleX * 1.5) }, 'two tall photos')
    equal((await now()).objects.filter((o) => o.kind === 'frame').length, 0, 'no empty places')
  })
  await step('saved, and the picture is right', async () => {
    await saved(page)
    await page.reload()
    await ready(page)
    equal((await now()).collage.layout, 'two', 'layout')
    const f = await exportAs(page, 'PNG')
    const p = await pixels(page, f.data, 'image/png', [[0, 0], [0.25, 0.5], [0.75, 0.5]])
    check(near(p.at[0], [255, 255, 255]), 'margin')
    check(!near(p.at[1], p.at[2]), `two different photos: ${JSON.stringify(p.at)}`)
  })
  await step('freeform lets photos turn', async () => {
    await page.getByRole('button', { name: 'Freeform' }).click()
    await until(async () => (await photos()).every((o) => !o.cell), 'free')
    const [a] = await photos()
    await page.evaluate((id) => { window.__editor.select([id]); window.__editor.turn(15) }, a.id)
    await until(async () => Math.round((await photos()).find((o) => o.id === a.id).angle) === 15, 'turned')
  })
}
