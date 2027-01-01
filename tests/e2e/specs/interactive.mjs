import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BASE, check, download, equal, media, ready, saved, state, until } from '../helpers.mjs'

/* Designs that people click through: what elements do, popups, the player, and the web page that comes out of it. */
export default async function ({ page, ctx }, step) {
  const shot = (n) => (process.env.E2E_SHOTS ? page.screenshot({ path: `${process.env.E2E_SHOTS}/interactive-${n}.png` }) : undefined)
  const side = page.getByRole('complementary', { name: 'Interact', exact: true }), left = page.getByRole('region', { name: 'Interact', exact: true }), show = page.getByRole('dialog', { name: 'Preview' })
  const at = (root = page) => root.evaluate(() => (document.querySelector('[data-testid="player"]') ?? document.querySelector('#play')).player?.state())
  const pieces = async (name) => left.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  const one = (i) => side.getByRole('listitem', { name: `Interaction ${i}` })
  const find = (name) => page.evaluate((n) => { const all = window.__editor.canvas.getObjects(), o = all.find((x) => x.name === n); if (!o) return null; window.__editor.select([o.id]); return o.id }, name)
  const preview = async () => { await page.getByRole('banner').getByRole('button', { name: 'Preview' }).first().click(); await show.getByTestId('player').getByRole('region').waitFor({ timeout: 30000 }) }
  let id

  await step('a presentation starts from the Interactive page', async () => {
    await page.goto(`${BASE}/interactive`)
    await page.getByText('Nothing interactive yet').waitFor()
    await page.getByRole('button', { name: /^Interactive presentation/ }).click()
    await page.waitForURL(/\/design\//)
    await ready(page, 30000)
    await left.getByText('Two paths').waitFor()
    id = (await state(page)).designId
  })

  await step('ready-made buttons do something at once, and the list says what is missing', async () => {
    await pieces('Two paths')
    await one(1).getByText('Choose a page').last().waitFor()
    await page.keyboard.press('Escape')
    await side.getByText('Still to finish').waitFor()
    equal(await side.getByRole('button', { name: /Choose a page/ }).count(), 2, 'unfinished buttons')
    await shot('panels')
  })

  await step('buttons lead to pages of their own', async () => {
    await page.evaluate(() => { const ed = window.__editor; ed.addPage(); ed.addPage() })
    await until(async () => (await state(page)).pages.length === 3, 'three pages')
    const pages = (await state(page)).pages
    for (const [i, name] of ['Start', 'Left', 'Right'].entries()) await page.evaluate(([p, n]) => window.__editor.patchPage(p, { name: n }), [pages[i].id, name])
    await page.evaluate((p) => window.__editor.goToPage(p), pages[0].id)
    for (const [button, to] of [['This way', 'Left'], ['That way', 'Right']]) {
      await until(() => find(button), button)
      await until(async () => (await side.getByLabel('Name for screen readers').inputValue()) === button, 'its settings')
      await one(1).getByRole('combobox', { name: 'Page', exact: true }).selectOption({ label: `${to === 'Left' ? 2 : 3}. ${to}` })
      equal(await one(1).getByText('Choose a page').count(), 1, 'only the empty choice is left')
    }
    const lead = async () => (await state(page)).pages[0].objects.flatMap((o) => o.act ?? []).map((a) => a.page)
    await until(async () => (await lead()).every(Boolean), 'both lead somewhere')
    equal(await lead(), [pages[1].id, pages[2].id], 'where they lead')
  })

  await step('more to open: a tooltip, hidden text, a popup and a link', async () => {
    await pieces('Information spot')
    await one(1).getByLabel('Words in the tooltip').fill('Grown <b>without</b> sprays')
    await one(1).getByLabel('Words in the tooltip').blur()
    await pieces('Show more')
    await pieces('Link button')
    await one(1).getByRole('textbox', { name: 'Web address' }).fill('javascript:alert(1)')
    await one(1).getByText(/Use a web address/).waitFor()
    await one(1).getByRole('textbox', { name: 'Web address' }).fill('https://example.com/shop')
    await one(1).getByRole('textbox', { name: 'Web address' }).press('Enter')
    await one(1).getByRole('button', { name: 'Ask for confirmation first' }).click()
    await pieces('Next page button')
    await until(async () => (await side.getByLabel('Name for screen readers').inputValue()) === 'Next', 'its settings')
    await one(1).getByRole('combobox', { name: 'Do this' }).selectOption('popup')
    await one(1).getByRole('button', { name: 'Make a new popup' }).click()
    await until(async () => (await state(page)).pages.length === 4, 'the popup page')
    await side.getByText('This popup').waitFor()
    const s = await state(page), start = s.pages[0], popup = s.pages[3]
    check(popup.popup, 'it is a popup')
    equal(start.objects.flatMap((o) => o.act ?? []).filter((a) => a.do === 'popup').map((a) => a.page), [popup.id], 'the button opens it')
    await shot('popup')
    await page.evaluate((p) => window.__editor.goToPage(p), start.id)
    // Side by side, so each can be clicked.
    await page.evaluate(() => { const ed = window.__editor, all = ed.canvas.getObjects(), put = (n, x, y) => { const o = all.find((x) => x.name === n); ed.select([o.id]); ed.transform({ left: x, top: y }) }; put('This way', 100, 100); put('That way', 700, 100); put('Information spot', 1500, 100); put('Visit the site', 100, 800); put('Next', 700, 800); put('Show more', 100, 300); put('More text', 100, 420) })
    await page.keyboard.press('Escape')
    await saved(page)
  })

  await step('words still being typed stay with their own element, whatever is clicked next', async () => {
    const ids = await page.evaluate(() => Object.fromEntries(window.__editor.canvas.getObjects().map((o) => [o.name, o.id]))), choose = (name) => page.evaluate((id) => window.__editor.select([id]), ids[name])
    const spot = 'Information spot', read = async (name) => (await state(page)).pages.flatMap((p) => p.objects).find((o) => o.id === ids[name])
    await choose(spot)
    await one(1).getByLabel('Words in the tooltip').fill('Typed and left at once')
    await choose('This way')
    await until(async () => (await read(spot)).act[0].text === 'Typed and left at once', 'the words are on the spot')
    check(!JSON.stringify(await read('This way')).includes('Typed and left'), 'and not on the button')
    // The same when the next click is on another page.
    await choose(spot)
    await one(1).getByLabel('Words in the tooltip').fill('Grown <b>without</b> sprays')
    const s = await state(page)
    await page.evaluate((id) => window.__editor.goToPage(id), s.pages[1].id)
    await until(async () => (await read(spot)).act[0].text === 'Grown <b>without</b> sprays', 'kept after moving to another page')
    await page.evaluate((id) => window.__editor.goToPage(id), s.pages[0].id)
    await until(async () => (await state(page)).pageId === s.pages[0].id, 'back on the first page')
    await page.keyboard.press('Escape')
    await saved(page)
  })

  const inShow = (name) => show.getByRole('button', { name, exact: true })
  await step('the preview plays it: paths, going back, more text, a tooltip', async () => {
    await preview()
    const first = await at()
    equal([first.at, first.of], [0, 3], 'the popup is not one of the pages')
    await shot('play')
    await inShow('This way').click()
    await until(async () => (await at()).at === 1, 'the left path')
    await show.getByRole('button', { name: /^Back/ }).first().click()
    await until(async () => (await at()).at === 0, 'back at the start')
    const words = (await state(page)).pages[0].objects.find((o) => o.name === 'More text').id
    check(!(await at()).shown.includes(words), 'hidden at first')
    await inShow('Show more').click()
    await until(async () => (await at()).shown.includes(words), 'the text is shown')
    await inShow('Show more').click()
    await until(async () => !(await at()).shown.includes(words), 'the text is hidden again')
    await show.getByRole('button', { name: /Information spot|^i$/ }).hover()
    await show.getByRole('tooltip', { name: 'Grown <b>without</b> sprays' }).waitFor()
    await shot('tip')
  })

  await step('a popup opens on top, and a link asks first', async () => {
    await inShow('Next').last().click()
    await until(async () => (await at()).over, 'the popup')
    await show.getByTestId('player').getByRole('dialog').waitFor()
    await page.waitForTimeout(400)
    await shot('over')
    await page.keyboard.press('Escape')
    await until(async () => !(await at()).over, 'the popup is closed')
    check(await show.isVisible(), 'the preview itself stays open')
    await show.getByRole('link', { name: 'Visit the site' }).or(inShow('Visit the site')).click()
    await show.getByText('Are you sure?').waitFor()
    await show.getByRole('button', { name: 'Cancel' }).click()
    equal(ctx.pages().length, 1, 'nothing was opened')
  })

  await step('it fits a phone, and keys turn the pages', async () => {
    await show.getByRole('radio', { name: 'Phone' }).click()
    await show.getByTestId('player').getByRole('region').waitFor()
    await shot('phone')
    await inShow('That way').click()
    await until(async () => (await at()).at === 2, 'the right path')
    await show.getByRole('radio', { name: 'Computer' }).click()
    equal((await at()).at, 2, 'another screen stays on the same page')
    await show.getByTestId('player').getByRole('region').focus()
    await page.keyboard.press('ArrowLeft')
    await until(async () => (await at()).at === 1, 'one page back')
  })

  await step('the downloaded web page works by itself and runs nothing from the project', async () => {
    await show.getByRole('button', { name: 'Download' }).click()
    const f = await download(page, () => page.getByRole('menuitem', { name: /One web page/ }).click()), html = f.data.toString('utf8')
    check(/\.html$/.test(f.name), f.name)
    check(!html.includes('<b>without</b>'), 'words from the project are not written as HTML')
    const file = join(mkdtempSync(join(tmpdir(), 'canvio-play-')), 'show.html')
    writeFileSync(file, f.data)
    const alone = await ctx.newPage()
    const wrong = []
    alone.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()) })
    alone.on('pageerror', (e) => wrong.push(e.message))
    await alone.goto(pathToFileURL(file).href)
    await alone.getByRole('button', { name: 'That way' }).click()
    await alone.getByText('3 / 3').waitFor()
    equal(wrong, [], 'problems on the page')
    equal(await alone.evaluate(async () => { const s = document.createElement('script'); s.textContent = 'window.hacked = 1'; document.body.append(s); return window.hacked ?? 0 }), 0, 'other scripts are refused')
    equal(await alone.evaluate(() => [...document.querySelector('#play').shadowRoot.querySelectorAll('img')].filter((i) => !i.naturalWidth).length), 0, 'every picture is inside')
    await alone.close()
    await show.getByRole('button', { name: 'Download' }).click()
    const z = await download(page, () => page.getByRole('menuitem', { name: /For a website/ }).click())
    check(z.data.includes('index.html') && z.data.includes('files/001.webp'), 'the page and its files')
    await show.getByRole('button', { name: 'Close preview' }).click()
  })

  await step('it is all there after a reload, and a copy links to its own pages', async () => {
    await page.reload()
    await ready(page, 30000)
    const s = await state(page)
    check(s.pages[3].popup && s.pages[0].objects.some((o) => o.startHidden), 'popup and hidden text')
    const copy = await page.evaluate(async (d) => { const { duplicateDesign } = await window.__mod('/src/stores/library.ts'); return (await duplicateDesign(d)).id }, id)
    await page.goto(`${BASE}/design/${copy}`)
    await ready(page, 30000)
    const c = await state(page), own = new Set(c.pages.map((p) => p.id))
    check(c.pages[0].objects.flatMap((o) => o.act ?? []).filter((a) => a.page).every((a) => own.has(a.page)), 'links stay inside the copy')
    await page.goto(`${BASE}/interactive`)
    await page.getByRole('region').or(page.getByText('Your interactive projects')).first().waitFor()
    equal(await page.locator('main a[href*="/design/"]').count() >= 2, true, 'both are listed')
  })

  await step('sound and video play from the page', async () => {
    const files = await media(page)
    await page.goto(`${BASE}/design/${id}`)
    await ready(page, 30000)
    await page.evaluate((p) => window.__editor.goToPage(p), (await state(page)).pages[1].id)
    for (const [name, file] of [['Video', files['clip.mp4']], ['Sound', files['tone.wav']]]) {
      await pieces(name)
      await side.getByRole('heading', { name, exact: true }).waitFor()
      await side.locator('input[type="file"]').setInputFiles(file)
      await until(() => side.getByRole('combobox', { name: 'File' }).evaluate((s) => !!s.value), `${name} is chosen`)
      await until(async () => (await state(page)).pages[1].objects.some((o) => o.block?.kind === (name === 'Video' ? 'video' : 'audio') && o.block.assetId), `${name} is on the page`)
    }
    await page.evaluate(() => { const ed = window.__editor; for (const o of ed.canvas.getObjects().filter((x) => x.block)) { ed.select([o.id]); ed.transform({ left: 100, top: o.block.kind === 'video' ? 60 : 800 }) } })
    await page.keyboard.press('Escape')
    await saved(page)
    await preview()
    await show.getByRole('button', { name: 'Start from the page you are on' }).click()
    await until(async () => (await at()).at === 1, 'starts on this page')
    await shot('media')
    const sound = show.getByRole('button', { name: /^Play/ }).last()
    await sound.click()
    const playing = (tag) => show.getByTestId('player').evaluate((h, t) => { const m = h.shadowRoot.querySelector(t); return m ? !m.paused && m.currentTime > 0 : null }, tag)
    await until(async () => (await playing('audio')) !== false, 'the sound plays')
    await show.getByTestId('player').evaluate((h) => h.shadowRoot.querySelector('video').play())
    await until(() => playing('video'), 'the video plays')
    await show.getByRole('button', { name: 'Close preview' }).click()
    await side.getByRole('button', { name: 'Close' }).click()
  })

  await step('any design can become interactive, and undo takes an interaction back', async () => {
    await page.evaluate(async () => { const { createDesign, blankPage } = await window.__mod('/src/stores/library.ts'); window.__new = (await createDesign({ title: 'Plain poster', categoryId: 'poster', width: 800, height: 1000, pages: [blankPage(1)] })).id })
    await page.goto(`${BASE}/design/${await page.evaluate(() => window.__new)}`)
    await ready(page, 30000)
    await page.getByRole('button', { name: 'File menu' }).click()
    await page.getByRole('menuitem', { name: 'Make interactive' }).click()
    await left.getByText('Two paths').waitFor()
    await pieces('Start again button')
    const acts = async () => (await state(page)).pages[0].objects.flatMap((o) => o.act ?? []).length
    await until(async () => (await acts()) === 1, 'one interaction')
    await one(1).getByRole('button', { name: 'Remove this interaction' }).click()
    await until(async () => (await acts()) === 0, 'removed')
    await page.keyboard.press('Control+z')
    await until(async () => (await acts()) === 1, 'back again')
  })
}
