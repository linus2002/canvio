import { BASE, check, newDesign, objects, panel, ready, saved, state, until } from '../helpers.mjs'

export default async function ({ page }, step) {
  let id
  await step('make a design', async () => {
    await newDesign(page, 'Social media post')
    id = (await state(page)).designId
    await panel(page, 'Elements')
    await page.getByRole('button', { name: 'Add Star', exact: true }).first().click()
    await panel(page, 'Text')
    await page.getByRole('button', { name: 'Add a heading' }).click()
    await until(async () => (await objects(page)).length === 2, 'two elements')
  })
  await step('save, reload and reopen', async () => {
    await page.getByLabel('Design name').fill('My first post')
    await page.getByLabel('Design name').press('Enter')
    await saved(page)
    const before = await objects(page)
    await page.waitForTimeout(900)
    await page.reload()
    await ready(page)
    const after = await until(async () => { const o = await objects(page); return o.length === before.length && o }, 'objects after reload')
    after.forEach((o, i) => check(Math.abs(o.left - before[i].left) < 0.5 && Math.abs(o.width - before[i].width) < 0.5 && o.text === before[i].text, `object ${i} changed: ${JSON.stringify([before[i], o])}`))
    await page.goto(BASE)
    await page.getByRole('link', { name: /My first post/ }).or(page.getByRole('button', { name: /My first post/ })).first().click()
    await page.waitForURL(new RegExp(id))
  })
  await step('recover an edit made just before a refresh', async () => {
    await ready(page)
    const n = (await objects(page)).length
    await page.evaluate(() => { window.__editor.selectAll(); window.__editor.deselect() })
    await panel(page, 'Elements')
    await page.getByRole('button', { name: 'Add Circle', exact: true }).click()
    await until(async () => (await objects(page)).length === n + 1, 'circle')
    await page.reload()
    await ready(page)
    await until(async () => (await objects(page)).length === n + 1, 'the circle survives an immediate refresh')
  })
  await step('an edit made while an older save is still running keeps its draft', async () => {
    await saved(page)
    const r = await page.evaluate(async () => {
      const { storage } = await window.__mod('/src/services/storage.ts'), { insert } = await window.__mod('/src/editor/elements/insert.ts'), e = window.__editor
      const put = storage.putMany.bind(storage), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
      let slow = true
      storage.putMany = async (items) => { if (slow) { slow = false; await wait(700) } return put(items) }
      const count = () => JSON.parse(localStorage.getItem(`canvio-draft-${location.pathname.split('/').pop()}`) ?? '{"pages":[{"objects":[]}]}').pages[0].objects.length
      await insert({ type: 'shape', id: 'square' }); e.flush()
      await wait(100)
      await insert({ type: 'shape', id: 'circle' })
      // The next save is held back, as it would be when the tab closes.
      storage.putMany = () => new Promise(() => {})
      dispatchEvent(new Event('pagehide'))
      const drafted = count()
      await wait(1200)
      const kept = count()
      return { drafted, kept, now: e.canvas.getObjects().length }
    })
    check(r.drafted === r.now, `the draft holds all ${r.now} elements: ${JSON.stringify(r)}`)
    check(r.kept === r.now, `the older save removed the draft: ${JSON.stringify(r)}`)
    await page.reload()
    await ready(page)
    await until(async () => (await objects(page)).length === r.now, 'every element is back')
  })
}
