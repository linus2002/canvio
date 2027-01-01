import { execFileSync } from 'node:child_process'
import { BASE, check, equal, exportAs, newDesign, objects, open, panel, pixels, ready, saved, state, until } from '../helpers.mjs'
import { PASSWORD, ask, facts, person, stamp } from '../people.mjs'
import { adds, search, standIns } from './discover.mjs'

/* The larger library: phrases, other colours, lists that follow an account, the shared collection, and uploads that hold code. */

const RED = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><path fill="#e23b45" d="M0 0h80v80H0z"/></svg>'
const view = (page, name) => page.getByRole('radio', { name, exact: true }).click()
const add = (page, name) => page.getByRole('button', { name: `Add ${name}`, exact: true }).first()
const info = async (page, name) => { await page.getByRole('button', { name: `About ${name}`, exact: true }).first().click({ force: true }); const d = page.getByRole('dialog', { name }); await d.waitFor(); return d }

export default async function ({ page }, step) {
  const me = facts('Lena')
  await step('a phrase is read the way it is meant, and can be searched word for word', async () => {
    await page.goto(BASE)
    await standIns(page, 1200)
    await page.evaluate(async (b) => { const w = await window.__mod('/src/stores/workspace.ts'); await w.enter('/auth/register', b) }, { ...me, password: PASSWORD })
    await newDesign(page, 'Poster'); await panel(page, 'Elements')
    await search(page, 'professional train photography')
    await page.getByText(/Showing photos for train/).waitFor()
    await page.getByRole('tab', { name: /^Photos/, selected: true }).waitFor()
    await page.getByRole('button', { name: 'Search the exact words' }).click()
    await until(async () => !(await page.getByText(/Showing photos for train/).count()), 'the exact words')
  })
  await step('filters belong to the kind that is open', async () => {
    await search(page, 'train'); await page.getByRole('tab', { name: /^Icons/ }).click(); await page.getByRole('button', { name: /^Filters/ }).click()
    const box = page.getByRole('group', { name: 'Search filters' })
    await box.getByRole('button', { name: 'Outline' }).waitFor(); equal(await box.getByRole('button', { name: /People|Short/ }).count(), 0, 'nothing for photos or films')
    await page.keyboard.press('Escape'); await page.getByRole('tab', { name: /^Photos/ }).click(); await page.getByRole('button', { name: /^Filters/ }).click()
    equal(await box.getByRole('button', { name: 'Outline' }).count(), 0, 'nothing for icons'); await box.getByRole('button', { name: 'Tall' }).waitFor(); await page.keyboard.press('Escape')
  })
  await step('a very long list only holds what is in view', async () => {
    await search(page, 'star'); await page.getByRole('tab', { name: /^Graphics/ }).click()
    const pane = '[role=tabpanel]', seen = new Set()
    await until(async () => { for (const n of await adds(page).evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))) seen.add(n); await page.evaluate(() => { const s = document.querySelector('section [data-scroll]'); s.scrollTop = s.scrollHeight }); return seen.size > 600 }, '600 different ones', 40000)
    const n = await page.locator(`${pane} button`).count(); check(n < 400, `${n} buttons on the page for ${seen.size} results`)
    await page.evaluate(() => { document.querySelector('section [data-scroll]').scrollTop = 0 }); await add(page, 'star graphic 1').waitFor()
  })
  await step('a drawing gets other colours before it is added', async () => {
    const d = await info(page, 'star graphic 1'), colors = d.getByRole('group', { name: 'Colours' }).locator('input')
    check((await colors.count()) >= 2, 'its colours'); await d.getByLabel('Colour 1, #0a7f5a').fill('#ff00aa'); await d.getByRole('button', { name: 'Original colours' }).waitFor()
    await d.getByRole('button', { name: 'Add', exact: true }).click(); await until(async () => (await objects(page)).length === 1, 'added')
    const fills = await page.evaluate(() => { const o = window.__editor.canvas.getObjects()[0]; return { fills: o.getObjects().map((x) => x.fill), by: o.source?.author } })
    check(fills.fills.includes('#ff00aa') && !fills.fills.includes('#0a7f5a'), `colours ${fills.fills}`); equal(fills.by, 'Ada Maker', 'still knows its maker')
    await page.getByRole('tab', { name: /^Photos/ }).click()
    await search(page, 'train'); await page.getByRole('tab', { name: /^Photos/ }).click()
    const p = await info(page, 'Train bitmap 2'); equal(await p.getByRole('group', { name: 'Colours' }).count(), 0, 'a photo has none to change')
    await p.getByRole('button', { name: 'Set as page background' }).click(); await until(async () => (await state(page)).pages[0].background?.type === 'image', 'behind the page')
    equal((await objects(page)).length, 1, 'nothing in front')
  })
  await step('it looks the same in the exported file, also after a refresh', async () => {
    const o = await page.evaluate(() => { const { x, y } = window.__editor.canvas.getObjects()[0].getCenterPoint(); return { x, y } }), look = async () => { const s = await state(page), f = await exportAs(page, 'PNG'); return pixels(page, f.data, 'image/png', [[0.02, 0.5], [o.x / s.width, o.y / s.height]]) }
    const a = await look(), [r, g, b] = a.at[0]; check(r > 180 && g < 60 && b < 90, `the red photo fills the page: ${a.at[0]}`); check(JSON.stringify(a.at[0]) !== JSON.stringify(a.at[1]), 'the drawing lies on it')
    await saved(page); await page.reload(); await ready(page); equal(await look(), a, 'the same picture')
  })
  await step('lists are made, filled, renamed and searched', async () => {
    await panel(page, 'Elements'); await search(page, 'train'); await page.getByRole('tab', { name: /^Graphics/ }).click()
    const d = await info(page, 'train graphic 3'); await d.getByRole('button', { name: 'Add to favourites' }).click(); await d.getByRole('button', { name: 'Add to a list' }).click(); await page.getByRole('menuitem', { name: 'New list' }).click()
    const box = page.getByRole('dialog').last(); await box.getByRole('textbox').fill('Summer'); await box.getByRole('button', { name: /Create|Save|Make/ }).click()
    await d.getByRole('button', { name: 'In Summer' }).waitFor(); await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Clear search' }).click(); await page.keyboard.press('Escape'); await view(page, 'Saved')
    await page.getByRole('region', { name: 'Summer' }).getByRole('button', { name: 'Add train graphic 3' }).waitFor()
    await page.getByRole('button', { name: 'Options for Summer' }).click(); await page.getByRole('menuitem', { name: 'Rename' }).click(); const r = page.getByRole('dialog').last(); await r.getByRole('textbox').fill('Autumn'); await r.getByRole('button', { name: /Rename|Save/ }).click()
    await page.getByRole('region', { name: 'Autumn' }).waitFor()
    await page.getByPlaceholder('Search what you saved').fill('nothing like it'); await until(async () => !(await page.getByRole('button', { name: 'Add train graphic 3' }).count()), 'nothing fits'); await page.getByPlaceholder('Search what you saved').fill('train'); await add(page, 'train graphic 3').waitFor(); await page.getByPlaceholder('Search what you saved').fill('')
    await view(page, 'For you'); await page.getByRole('region', { name: 'Recently used' }).getByRole('button', { name: /^Add / }).first().waitFor()
  })
  await step('saved things are there on another computer, and stay removed', async () => {
    await until(async () => (await ask(page, 'GET', '/me/library')).body?.data?.lists?.[0]?.name === 'Autumn', 'kept with the account', 20000)
    const other = await open(), p = other.page; await p.goto(BASE)
    await p.evaluate(async (b) => { const w = await window.__mod('/src/stores/workspace.ts'); await w.enter('/auth/login', b) }, { login: me.username, email: me.email, password: PASSWORD })
    await p.goto(`${BASE}/library?view=explore`); await view(p, 'Saved'); await p.getByRole('region', { name: 'Autumn' }).getByRole('button', { name: 'Add train graphic 3' }).waitFor({ timeout: 20000 })
    const d = await info(p, 'train graphic 3'); await d.getByRole('button', { name: 'In favourites' }).click(); await p.keyboard.press('Escape')
    await until(async () => (await ask(p, 'GET', '/me/library')).body?.data?.favourites?.length === 0, 'removed there', 20000)
    await page.reload(); await ready(page); await panel(page, 'Elements'); await view(page, 'Saved'); await page.getByRole('region', { name: 'Autumn' }).waitFor()
    await until(async () => !(await page.getByRole('region', { name: 'Favourites' }).getByRole('button', { name: /^Add / }).count()), 'removed here too', 20000); await other.browser.close()
  })
  await step('an ordinary account can offer an element, but not look after the collection', async () => {
    await page.goto(`${BASE}/library/manage`); await page.getByText(/administrator/i).first().waitFor(); equal(await page.getByRole('button', { name: 'Add elements' }).count(), 0, 'nothing to manage')
    await page.goto(`${BASE}/library?view=explore`); await page.getByRole('button', { name: 'Suggest an element' }).click(); const d = page.getByRole('dialog')
    await d.locator('input[type=file]').setInputFiles({ name: 'ruby-kite.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(RED) }); await d.getByLabel('Search words').fill(`kite${stamp}`); await d.getByRole('combobox', { name: /^Licence/ }).selectOption('Our own work'); const send = d.locator('footer, div').getByRole('button', { name: /^(Suggest|Send)/ }).last(); await d.getByText(/^I made this/).click(); await send.click()
    await until(async () => !(await page.getByRole('dialog').count()), 'sent'); equal((await ask(page, 'GET', '/library/search/own?kind=graphic&q=kite' + stamp)).body.total, 0, 'nobody sees it yet')
  })
  await step('an administrator accepts it, features it, and can switch a library off', async () => {
    const boss = await person('Boss'), p = boss.page
    execFileSync(process.execPath, ['--no-warnings', 'server/index.mjs', 'admin', boss.username], { env: { ...process.env, CANVIO_DATA_DIR: process.env.CANVIO_DATA_DIR } })
    await p.goto(`${BASE}/library/manage`); await p.getByRole('button', { name: /^Waiting/ }).click(); await p.getByText('Ruby kite').first().waitFor(); await p.getByRole('button', { name: 'Accept' }).first().click()
    await until(async () => (await ask(page, 'GET', '/library/search/own?kind=graphic&q=kite' + stamp)).body.total === 1, 'everybody can find it')
    await p.getByRole('tab', { name: 'Libraries' }).click(); await p.getByText('Needs CANVIO_UNSPLASH_KEY').waitFor(); const nasa = p.getByText('Use NASA', { exact: true }); await nasa.click()
    await until(async () => !(await ask(page, 'GET', '/library')).body.sources.some((s) => s.id === 'nasa'), 'off for everybody'); await nasa.click(); await until(async () => (await ask(page, 'GET', '/library')).body.sources.some((s) => s.id === 'nasa'), 'on again')
    const bad = boss.problems(); check(!bad.length, `console: ${bad}`); await boss.close()
  })
  await step('an uploaded drawing loses its code but keeps its looks', async () => {
    const r = await page.evaluate(async () => {
      window.__hit = 0
      const bad = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" onload="window.__hit++"><script>window.__hit++</' + 'script><style>@import url(https://example.org/a.css);.a{fill:#00ff00}</style><rect class="a" width="10" height="10" onclick="window.__hit++"/><a xlink:href="javascript:window.__hit++"><circle r="2" fill="#f00"/></a><image href="https://example.org/spy.png"/><foreignObject><iframe src="https://example.org"/></foreignObject></svg>'
      const { prepareFile } = await window.__mod('/src/services/assets.ts'), out = await prepareFile(new File([bad], 'bad.svg', { type: 'image/svg+xml' })), blob = out instanceof Blob ? out : out.blob ?? out.file, text = await blob.text()
      const i = document.createElement('div'); i.innerHTML = text; document.body.append(i); await new Promise((ok) => setTimeout(ok, 200)); i.remove()
      return { text, hit: window.__hit }
    })
    equal(r.hit, 0, 'nothing ran'); for (const w of ['script', 'onload', 'onclick', 'javascript', 'example.org', 'iframe', 'foreignObject']) check(!r.text.includes(w), `${w} in ${r.text}`)
    check(/<rect/.test(r.text) && /#00ff00/.test(r.text), 'the drawing is still there')
  })
}
