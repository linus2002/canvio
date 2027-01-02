import { BASE, check, download, equal, film, media, near, until, upload } from '../helpers.mjs'
import { blank, pick, side, tool, type } from '../sheet.mjs'

/* Templates with places for your own footage, other frame shapes, and the way from Sheets to a video and from a video to an email. */

const S = '/src/features/video/store.ts', BLUE = [51, 119, 204], YELLOW = [255, 204, 51]
const doc = (page) => page.evaluate(async (s) => { const { doc, width, height, selected } = (await __mod(s)).useVideo.getState(); return { ...doc, width, height, selected } }, S)
const open = (page) => until(() => page.evaluate(async (s) => { const m = await __mod(s); return !!m.getPlayer() && !!m.useVideo.getState().id }, S), 'the editor is open', 30000)
const seek = (page, t) => page.evaluate(async ([s, t]) => { (await __mod(s)).getPlayer().seek(t) }, [S, t])
/** A point of the preview, as shares of its width and height. */
const dot = (page, x, y) => page.evaluate(async ([s, x, y]) => { const c = (await __mod(s)).getPlayer().canvas; return [...c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data].slice(0, 3) }, [S, x, y])
const places = async (page) => { const d = await doc(page); return d.clips.filter((c) => c.slot).length + d.overlays.filter((o) => o.slot).length }

export default async function ({ page }, step) {
  const shot = (n) => (process.env.E2E_SHOTS ? page.waitForTimeout(500).then(() => page.screenshot({ path: `${process.env.E2E_SHOTS}/templates-${n}.png` })) : undefined)
  const use = async (name) => { await page.goto(`${BASE}/videos`); await page.getByRole('button', { name }).click(); await page.waitForURL(/\/video\//); await open(page) }
  const panel = page.getByRole('region', { name: 'Places to fill' })
  let files

  await step('a template opens with places that invite you', async () => {
    await page.goto(`${BASE}/videos`); files = await media(page)
    await page.getByRole('button', { name: 'Product advert, Promo' }).waitFor()
    await page.getByRole('button', { name: 'Product advert, Promo' }).scrollIntoViewIfNeeded(); await shot('page')
    await use('Product advert, Promo'); equal(await places(page), 3, 'places'); await panel.getByText('3 places left to fill').waitFor()
    const d = await doc(page); equal([d.width, d.height], [1080, 1080], 'its frame')
    await upload(page, [files['photo.png'], files['clip.mp4'], files['plain.png']])
    await until(() => page.evaluate(async () => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.length >= 3), 'the files are in')
  })

  await step('clicking a place fills it, cut to its form', async () => {
    await seek(page, 2)
    await page.getByRole('button', { name: 'Add your video or picture: Your product' }).click()
    const box = page.getByRole('dialog', { name: 'Choose what goes here' }); await box.waitFor()
    await box.getByRole('button', { name: /photo\.png/ }).first().click()
    const ok = box.getByRole('button', { name: /^(Add|Use|Choose|Insert)/ }).last(); if (await box.isVisible()) await ok.click()
    await until(async () => (await places(page)) === 2, 'one less')
    const o = (await doc(page)).overlays.find((x) => x.assetId); check(o.kind === 'image' && !o.slot && o.round === 0.1 && o.crop.left > 0.2, JSON.stringify(o))
    await until(async () => near(await dot(page, 0.73, 0.52), YELLOW), 'the middle of the photo is where the place was')
    check(near(await dot(page, 0.73, 0.34), BLUE) && !near(await dot(page, 0.93, 0.52), BLUE), 'it did not grow over the sides')
  })

  await step('a file dropped on a place goes in there, and a click in Media fills the next one', async () => {
    const at = async (name) => page.evaluate(async (n) => (await __mod('/src/stores/library.ts')).useLibrary.getState().assets.find((a) => a.name === n).id, name)
    await seek(page, 5); const spot = page.locator('[data-place]'), id = await at('clip.mp4'); await spot.waitFor()
    await spot.evaluate((el, id) => { const t = new DataTransfer(), type = 'application/x-canvio-assets'; t.setData(type, JSON.stringify([id])); window.__types = [...t.types]; for (const k of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: t })) }, id)
    await until(async () => (await places(page)) === 1, 'filled by the drop')
    const d = await doc(page), clips = d.clips.filter((c) => c.kind === 'video'); equal(clips.map((c) => Math.round(c.out * 10) / 10), [3, 0.8], 'a film of 3 seconds plays again in a place of 3.8')
    await page.getByText(/shorter than its place/).waitFor()
    await page.getByRole('radio', { name: 'Places', exact: true }).waitFor({ state: 'attached' })
    await page.getByRole('complementary').or(page.locator('aside')).getByRole('button', { name: /plain\.png/ }).first().click()
    await until(async () => (await places(page)) === 0, 'all filled'); await panel.waitFor({ state: 'detached' })
    equal((await doc(page)).clips.map((c) => c.kind), ['color', 'video', 'video', 'image', 'color'], 'in their order')
    await page.keyboard.press('Control+z'); await until(async () => (await places(page)) === 1, 'undo opens the place again')
  })

  await step('the download says which places are empty and leaves the invitation out', async () => {
    await page.getByRole('button', { name: 'Download', exact: true }).click(); const box = page.getByRole('dialog', { name: 'Download video' })
    await box.getByText('1 place still waits for your video or picture.').waitFor(); await box.getByLabel('Resolution').selectOption('480')
    const f = await download(page, () => box.getByRole('button', { name: 'Download MP4' }).click())
    const r = await film(page, f.data, 'video/mp4', [2, 8.2], [0.73, 0.52]), plain = await film(page, f.data, 'video/mp4', [8.2], [0.5, 0.36])
    check(near(r.at[0], YELLOW, 30), `the photo is in the file: ${r.at[0]}`); check(near(plain.at[0], [138, 90, 51], 12), `only its colour: ${plain.at[0]}`)
  })

  await step('another frame keeps everything in view, and trying several loses nothing', async () => {
    await use('YouTube video, YouTube')
    const first = await doc(page), frame = (n) => page.getByRole('button', { name: n }).first()
    await frame(/Vertical/).click(); await until(async () => (await doc(page)).height === 1920, 'tall')
    const tall = await doc(page); check(tall.overlays.every((o) => o.x - o.width / 2 > -0.02 && o.x + o.width / 2 < 1.02), 'inside'); await seek(page, 5.6); await shot('tall')
    for (const [n, w, h] of [[/Feed 4:5/, 1080, 1350], [/Portrait 3:4/, 1080, 1440], [/Classic 4:3/, 1440, 1080], [/Square/, 1080, 1080]]) { await frame(n).click(); await until(async () => { const d = await doc(page); return d.width === w && d.height === h }, `${n}`) }
    await frame(/Landscape/).click(); await until(async () => (await doc(page)).width === 1920, 'back')
    equal((await doc(page)).overlays, first.overlays, 'as it was at the start')
    await page.getByLabel(/^Height/).fill('800'); await page.keyboard.press('Enter'); await until(async () => (await doc(page)).height === 800, 'a size of your own')
    await page.keyboard.press('Escape'); await page.locator('body').click({ position: { x: 700, y: 8 } }); await page.keyboard.press('Control+z'); await until(async () => (await doc(page)).height === 1080, 'undo')
  })

  await step('filled places and the frame are there after opening it again', async () => {
    await panel.getByRole('button', { name: 'Add your media' }).click()
    const box = page.getByRole('dialog', { name: 'Choose your videos and pictures' }); await box.waitFor()
    await box.getByRole('button', { name: /photo\.png/ }).first().click(); await box.getByRole('button', { name: /clip\.mp4/ }).first().click()
    await box.getByRole('button', { name: /^(Add|Use|Choose|Insert)/ }).last().click()
    await until(async () => (await places(page)) === 2, 'two of four filled'); await page.locator('[data-status="saved"]').waitFor()
    await page.reload(); await open(page); equal(await places(page), 2, 'still'); equal((await doc(page)).clips.filter((c) => c.assetId).map((c) => c.kind)[0], 'image', 'the photo came first')
    await seek(page, 1); await until(async () => near(await dot(page, 0.5, 0.5), YELLOW), 'and it shows')
  })

  await step('a chart from a spreadsheet goes into a video, on white', async () => {
    const id = page.url().split('/').pop(); await page.evaluate(async () => (await __mod('/src/features/video/store.ts')).saveVideoNow())
    await blank(page); await type(page, 'A1', [['Name', 'Amount'], ['Ana', '30'], ['Ben', '20']]); await pick(page, 'A1:B3'); await tool(page, 'Add chart')
    await side(page).getByRole('button', { name: 'Use in a project' }).click(); await page.getByRole('dialog').getByRole('button', { name: /^YouTube video/ }).first().click()
    await page.getByRole('button', { name: 'Open', exact: true }).click(); await page.waitForURL(new RegExp(id)); await open(page)
    const d = await doc(page), last = d.clips.at(-1); equal(last.kind, 'image', 'at the end'); await seek(page, 1e3); await page.evaluate(async (s) => { const m = await __mod(s); m.change({ ...m.useVideo.getState().doc, clips: m.useVideo.getState().doc.clips.map((c, i, l) => (i === l.length - 1 ? { ...c, fit: 'contain' } : c)) }) }, S)
    await until(async () => near(await dot(page, 0.5, 0.03), [255, 255, 255], 12), 'white paper'); await shot('chart'); await page.locator('[data-status="saved"]').waitFor()
  })

  await step('an email takes its picture from a video', async () => {
    await page.goto(`${BASE}/emails`); await page.getByRole('button', { name: 'New email', exact: true }).first().click(); await page.getByTestId('mail-canvas').waitFor({ timeout: 60000 })
    await page.evaluate(async () => { const { add } = await __mod('/src/features/email/store.ts'), { PIECES } = await __mod('/src/features/email/model.ts'); add(PIECES.find((b) => b.id === 'video').make()) })
    await page.getByRole('button', { name: 'Use one of your videos' }).click(); const box = page.getByRole('dialog', { name: 'Choose one of your videos' }); await box.getByText('Not published yet').first().waitFor()
    await box.getByRole('button', { name: /^YouTube video/ }).first().click(); await box.waitFor({ state: 'detached', timeout: 30000 })
    const b = await page.evaluate(async () => (await __mod('/src/features/email/store.ts')).useMail.getState().doc.blocks.find((x) => x.type === 'video')); check(b.pic?.w > 400 && b.href === '', JSON.stringify(b)); await page.getByText(/Publish the video and paste/).waitFor(); await shot('email')
  })
}
