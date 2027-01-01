import { check, equal, exportAs, panel, pixels, ready, saved, startStudio, state, until } from '../helpers.mjs'

export default async function ({ page }, step) {
  const list = async () => (await state(page)).pages[0].objects
  const chart = async () => { const all = []; const walk = (l) => l.forEach((o) => { if (o.chart) all.push(o); if (o.objects) walk(o.objects) }); walk(await list()); return all[0] }

  await step('start an infographic', async () => {
    await startStudio(page, 'infographic', 'Page')
    await panel(page, 'Blocks')
  })
  await step('every block can be added', async () => {
    const r = await page.evaluate(async () => {
      const { BLOCKS } = await window.__mod('/src/features/infographic/blocks.ts'), { insert } = await window.__mod('/src/editor/elements/insert.ts'), e = window.__editor, bad = []
      for (const b of BLOCKS) {
        const n = e.canvas.getObjects().length
        await insert({ type: 'block', id: b.id })
        if (e.canvas.getObjects().length <= n) bad.push(b.id)
        if (e.remove) e.remove(); else e.deleteSelection?.()
      }
      return { bad, count: BLOCKS.length }
    })
    equal(r.bad, [], 'blocks that add nothing')
    check(r.count >= 16, 'sixteen blocks')
    await page.evaluate(() => { const e = window.__editor; e.selectAll(); e.remove() })
    await until(async () => (await list()).length === 0, 'empty again')
  })
  await step('chart data changes the chart', async () => {
    await page.getByRole('button', { name: 'Add comparison chart', exact: true }).click()
    const c = await until(chart, 'a chart')
    equal(c.chart.kind, 'compare', 'kind')
    const before = JSON.stringify(c.objects.map((o) => [o.height, o.text]))
    await page.keyboard.press('Escape')
    await page.evaluate((id) => window.__editor.select([id]), c.id)
    await page.getByRole('button', { name: 'Edit data' }).click()
    const value = page.getByRole('complementary', { name: 'Chart' }).getByLabel('Value 1', { exact: true })
    await value.fill('95')
    await value.press('Enter')
    const next = await until(async () => { const n = await chart(); return n.chart.rows.some((r) => r.value === 95 || r.other === 95) && n }, 'new figure in the data')
    check(JSON.stringify(next.objects.map((o) => [o.height, o.text])) !== before, 'the bars were drawn again')
  })
  await step('paste rows from a spreadsheet', async () => {
    const rows = await page.evaluate(async () => (await window.__mod('/src/editor/elements/chartData.ts')).parseRows('Region\t2025\t2024\nNorth\t1,200\t900\nSouth\t800\t950'))
    equal((rows.rows ?? rows).map((r) => [r.label, r.value, r.other]), [['North', 1200, 900], ['South', 800, 950]], 'rows')
  })
  await step('all kinds of chart draw', async () => {
    const drawn = await page.evaluate(async () => {
      const { chartObject, defaultChart } = await window.__mod('/src/editor/elements/charts.ts'), out = {}
      for (const k of ['bar', 'column', 'line', 'area', 'pie', 'donut', 'progress', 'compare']) out[k] = (await chartObject(defaultChart(k))).getObjects().length
      return out
    })
    for (const [k, n] of Object.entries(drawn)) check(n >= 2, `${k} has ${n} parts`)
  })
  await step('a template fills the page, and is saved', async () => {
    await panel(page, 'Design')
    await page.getByRole('button', { name: 'Apply Process explained' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Apply template' }).click()
    await until(async () => (await list()).length > 30, 'template')
    await saved(page)
    await page.reload()
    await ready(page)
    check((await list()).length > 30, 'after a refresh')
    const f = await exportAs(page, 'PNG')
    const s = await state(page), p = await pixels(page, f.data, 'image/png', [[0.01, 0.01]])
    equal([p.width, p.height], [s.width, s.height], 'size')
  })
}
