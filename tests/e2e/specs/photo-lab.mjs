import { BASE, check, equal, exportAs, near, objects, pixels, ready, saved, state, until } from '../helpers.mjs'

/* The photo workspace: cutting out, new backgrounds, selecting and retouching, with the first photo always kept. */
export default async function ({ page }, step) {
  const lab = page.getByRole('dialog', { name: 'Photo workspace' }), side = page.getByRole('complementary', { name: 'Edit photo' })
  const press = (name) => lab.getByRole('button', { name, exact: true }).click()
  const open = async (tab) => { if (!(await side.isVisible())) { await page.evaluate(() => { const c = window.__editor.canvas, o = c.getObjects().filter((x) => x.kind === 'image').at(-1); c.setActiveObject(o); c.requestRenderAll() }); await page.getByRole('button', { name: 'Edit photo' }).first().click() } await side.getByRole('button', { name: tab, exact: true }).click(); await lab.getByTestId('photo-bench').waitFor(); await page.waitForTimeout(300) }
  const done = async () => { await press('Done'); await lab.waitFor({ state: 'detached' }); await page.waitForTimeout(400) }
  /** A place on the photo, in shares of its width and height, as it lies on the screen after it was fitted. */
  const at = (fx, fy) => page.evaluate(([fx, fy]) => { const r = document.querySelector('[data-testid=photo-bench]').getBoundingClientRect(), k = Math.min((r.width - 48) / 1200, (r.height - 48) / 900, 4); return { x: r.x + (r.width - 1200 * k) / 2 + fx * 1200 * k, y: r.y + (r.height - 900 * k) / 2 + fy * 900 * k } }, [fx, fy])
  const stroke = async (...to) => { const p = []; for (const q of to) p.push(await at(...q)); await page.mouse.move(p[0].x, p[0].y); await page.mouse.down(); for (const q of p.slice(1)) await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up() }
  const photo = () => page.evaluate(() => window.__editor.canvas.getObjects().filter((o) => o.kind === 'image').map((o) => ({ id: o.id, assetId: o.assetId, cut: o.cut?.assetId, backing: o.backing })))
  const png = async (at) => pixels(page, (await exportAs(page, 'PNG', async (d) => { const t = d.getByLabel(/transparent/i); if (!(await t.isChecked())) await t.press('Space') })).data, 'image/png', at)
  const like = (got, want, what, by = 14) => check(near(got, want, by), `${what}: ${got}, expected ${want}`)
  const close = (v, want, by, what) => check(Math.abs(v - want) <= by, `${what}: ${v}, expected about ${want}`)
  const BODY = [0.45, 0.7], CORNER = [0.04, 0.06], DOT = [0.45, 0.5778]

  page.setDefaultTimeout(8000)
  await step('a photo opens in the workspace, and leaving it changes nothing', async () => {
    const b64 = await page.evaluate(() => {
      const c = document.createElement('canvas'), W = (c.width = 1200), H = (c.height = 900), g = c.getContext('2d'), wall = g.createLinearGradient(0, 0, 0, H)
      wall.addColorStop(0, '#c9b28c'); wall.addColorStop(1, '#7d6a4f'); g.fillStyle = wall; g.fillRect(0, 0, W, H); g.fillStyle = '#5b4630'; g.fillRect(0, 680, W, 220)
      g.lineWidth = 46; g.strokeStyle = '#1f5fbf'; g.beginPath(); g.arc(800, 470, 100, -1.4, 1.4); g.stroke()
      g.fillStyle = '#2f6fd0'; g.beginPath(); g.roundRect(420, 280, 380, 440, 40); g.fill(); g.fillStyle = '#123a78'; g.beginPath(); g.ellipse(610, 290, 190, 40, 0, 0, 7); g.fill()
      g.fillStyle = '#e03030'; g.beginPath(); g.arc(540, 520, 14, 0, 7); g.fill()
      return c.toDataURL('image/png').split(',')[1]
    })
    await page.goto(`${BASE}/photos`)
    await page.getByTestId('studio-import').setInputFiles([{ name: 'mug.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }])
    await page.waitForURL(/\/design\//); await ready(page); await side.waitFor()
    const before = await photo()
    await open('Select'); await press('Rectangle'); await stroke([0.1, 0.1], [0.4, 0.4])
    await press('Hide this')
    await press('Cancel')
    await page.getByRole('button', { name: 'Leave', exact: true }).click()
    await lab.waitFor({ state: 'detached' })
    equal(await photo(), before, 'nothing changed')
  })

  await step('the background is removed by a model on this computer', async () => {
    const first = (await photo())[0]
    await open('Background')
    await press('Remove background')
    await lab.getByText('Stop').waitFor()
    await lab.getByText('Stop').waitFor({ state: 'detached', timeout: 60000 })
    await done()
    const now = (await photo())[0]
    equal(now.assetId, first.assetId, 'the photo itself is left as it was')
    check(now.cut, 'it has a cut-out')
    const p = await png([CORNER, BODY, [0.95, 0.95]])
    equal([p.at[0][3], p.at[2][3]], [0, 0], 'the background is see-through in the file')
    like(p.at[1], [0x2f, 0x6f, 0xd0, 255], 'the subject keeps its colour')
  })

  await step('undo, redo and opening the design again keep up with the cut-out', async () => {
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await until(async () => !(await photo())[0].cut, 'undone'); equal((await png([CORNER])).at[0][3], 255, 'the background is back')
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await until(async () => (await photo())[0].cut, 'done again'); equal((await png([CORNER])).at[0][3], 0, 'and gone again')
    await saved(page); await page.reload(); await ready(page)
    equal((await png([CORNER, BODY])).at.map((c) => c[3]), [0, 255], 'after opening it again')
  })

  await step('brushes correct it, and a new background is a layer underneath', async () => {
    await open('Background')
    await press('Bring back'); await stroke([0.1, 0.5], [0.16, 0.5])
    await press('Colour'); await page.waitForTimeout(200)
    await done()
    const l = await photo()
    const all = await page.evaluate(() => window.__editor.canvas.getObjects().map((o) => [o.kind, o.backing ?? null]))
    equal([all.length, all[0][1]], [2, l.at(-1).id], 'the background lies under the photo and knows it')
    const p = await png([CORNER, BODY, [0.13, 0.5]])
    like(p.at[0], [0xf2, 0xe6, 0xff, 255], 'the new colour', 2); like(p.at[1], [0x2f, 0x6f, 0xd0, 255], 'the subject')
    check(p.at[2][0] > 130 && p.at[2][2] < 140, `the brushed part shows the old wall: ${p.at[2]}`)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await until(async () => (await objects(page)).length === 1, 'one undo takes both back')
  })

  await step('selections add, take away and turn around', async () => {
    await open('Select')
    const size = () => page.evaluate(() => { const s = window.__lab?.sel; if (!s) return 0; let n = 0; for (const v of s.d) n += v; return n / 255 / s.d.length })
    await press('Rectangle'); await stroke([0.1, 0.1], [0.5, 0.5])
    close(await size(), 0.16, 0.01, 'a rectangle')
    await lab.getByRole('radio', { name: 'Add' }).click(); await stroke([0.5, 0.1], [0.9, 0.5]); close(await size(), 0.32, 0.01, 'two rectangles')
    await lab.getByRole('radio', { name: 'Take away' }).click(); await stroke([0.1, 0.1], [0.3, 0.5]); close(await size(), 0.24, 0.01, 'one and a half')
    await press('Invert'); close(await size(), 0.76, 0.01, 'the rest')
    await lab.getByRole('radio', { name: 'New' }).click()
    await press('Ellipse'); await stroke([0.2, 0.2], [0.8, 0.8]); close(await size(), 0.2827, 0.01, 'an ellipse')
    await press('Freehand'); await stroke([0.2, 0.2], [0.6, 0.2], [0.6, 0.6], [0.2, 0.6]); close(await size(), 0.16, 0.015, 'freehand')
    await press('Polygon'); for (const q of [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8]]) { const p = await at(...q); await page.mouse.click(p.x, p.y) } await page.keyboard.press('Enter'); close(await size(), 0.18, 0.01, 'a triangle')
    await press('By colour'); { const p = await at(...BODY); await page.mouse.click(p.x, p.y) } await until(async () => Math.abs((await size()) - 0.14) < 0.03, 'the body of the mug, by its colour')
    await press('Select the subject'); await until(async () => { const s = await size(); return s > 0.15 && s < 0.25 }, 'the subject', 60000)
    await page.keyboard.press('Control+z'); await until(async () => Math.abs((await size()) - 0.14) < 0.03, 'undo works in here')
    await press('Cancel'); await page.waitForTimeout(300); if (await page.getByRole('button', { name: 'Leave', exact: true }).isVisible()) await page.getByRole('button', { name: 'Leave', exact: true }).click(); await lab.waitFor({ state: 'detached' })
    check((await photo())[0].cut, 'and not on the design behind it')
  })

  await step('retouching makes a new picture, and the first one can be had back', async () => {
    const old = (await photo())[0].assetId
    await open('Retouch'); await stroke(DOT, [DOT[0] + 0.008, DOT[1]])
    await until(() => page.evaluate(() => window.__lab?.repainted), 'the spot is gone')
    await done()
    const now = (await photo())[0]
    check(now.assetId !== old, 'a new picture'); like((await png([DOT])).at[0], [0x2f, 0x6f, 0xd0, 255], 'the spot has the colour around it')
    equal(await page.evaluate(async (id) => !!(await (await window.__mod('/src/services/assets.ts')).getAsset(id))?.blob, old), true, 'the first picture is still there')
    await open('Retouch'); await press('History')
    await lab.getByRole('button', { name: 'Revert', exact: true }).click()
    await lab.waitFor({ state: 'detached' }); await page.waitForTimeout(500)
    equal([(await photo())[0].assetId, (await photo())[0].cut], [old, undefined], 'back to the original photo')
    like((await png([DOT])).at[0], [0xe0, 0x30, 0x30, 255], 'with its spot')
  })

  await step('one part of a photo gets sliders of its own', async () => {
    await open('Select'); await press('Rectangle'); await stroke([0, 0], [0.3, 1]); await press('Adjust only this'); await lab.waitFor({ state: 'detached' })
    await until(async () => (await photo()).length === 2, 'a layer for the part'); await page.waitForTimeout(400)
    const plain = (await png([[0.1, 0.5], [0.9, 0.5]])).at
    const s = side.getByRole('slider', { name: 'Brightness', exact: true }); await s.focus(); await s.fill('40'); await page.waitForTimeout(500)
    const lit = (await png([[0.1, 0.5], [0.9, 0.5]])).at
    check(lit[0][0] > plain[0][0] + 20, `the part is brighter: ${plain[0]} to ${lit[0]}`); like(lit[1], plain[1], 'the rest stays', 2)
    equal((await state(page)).pages.length, 1, 'still one page')
  })
}
