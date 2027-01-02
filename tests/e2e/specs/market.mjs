import { execFileSync } from 'node:child_process'
import { BASE, check, download, equal, media, newDesign, objects, ready, saved, until } from '../helpers.mjs'
import { ask, bell, inTurn, person, stamp } from '../people.mjs'

/* Sharing in the marketplace, from a private project to somebody else's own copy of it. */
export const admin = (p) => execFileSync(process.execPath, ['--no-warnings', 'server/index.mjs', 'admin', p.username], { env: { ...process.env, CANVIO_DATA_DIR: process.env.CANVIO_DATA_DIR ?? '.canvio-data' } })
export const shot = async (p, n) => { if (process.env.E2E_SHOTS) { await p.waitForTimeout(900); await p.screenshot({ path: `${process.env.E2E_SHOTS}/market-${n}.png`, fullPage: true }) } }
/** Fills in what every resource needs and sends it in. */
export async function describe(p, { title, about, tags, licence = 'commercial' }) {
  await p.getByLabel('Name', { exact: true }).fill(title); await p.getByLabel(/^Description/).fill(about); await p.getByLabel(/^Tags/).fill(tags); await p.getByLabel('Licence', { exact: true }).selectOption(licence)
  await p.getByRole('checkbox', { name: /I made this/ }).check()
}

export default async function (_, step) {
  const NAME = `Harvest menu ${stamp}`, SOUND = `Soft tone ${stamp}`
  let ana, ben, ria, source, item, sound
  try {
    await step('the marketplace opens without an account and says honestly when it is empty', async () => {
      [ana, ben, ria] = await Promise.all([person('Ana Cruz'), person('Ben Diaz'), person('Ria Santos')]); admin(ria); const p = ben.page
      await p.goto(`${BASE}/market`); await p.getByRole('navigation', { name: 'Marketplace' }).waitFor(); await p.getByRole('searchbox').or(p.getByRole('combobox')).first().waitFor(); await shot(p, 'front-empty')
    })
    await step('a private project is offered from its own menu, and the project stays private', async () => {
      const p = ana.page; await newDesign(p, 'Poster'); await p.evaluate(() => window.__editor.addText('heading', { text: 'Harvest dinner' })).catch(() => undefined)
      if (!(await objects(p)).length) { await p.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Text' }).click(); await p.getByRole('button', { name: /heading/i }).first().click() }
      await until(async () => (await objects(p)).length > 0, 'something is on the page'); await saved(p); source = p.url().split('/').pop().split('?')[0]
      await p.goto(`${BASE}/market/publish?project=${source}`); await p.getByText(/Your name, comments, earlier versions/).waitFor(); await p.getByRole('button', { name: 'Continue' }).click()
      await p.getByRole('heading', { name: 'Publish to the marketplace' }).waitFor(); await p.getByLabel('Name', { exact: true }).waitFor({ timeout: 20000 }); item = new URL(p.url()).searchParams.get('item'); check(item, 'the draft has its own address')
      await p.getByRole('checkbox', { name: /I made this/ }).check(); await p.getByRole('button', { name: 'Send for review' }).click(); await p.getByText('Describe it in at least 20 characters.').waitFor(); await shot(p, 'publish-missing')
      await describe(p, { title: NAME, about: 'A warm menu for a harvest dinner. Change the dishes, the colours and the date.', tags: 'menu, autumn, dinner' }); await p.getByText('Use it in private and business projects, also for clients').waitFor()
      await p.getByRole('status').getByText('Saved').waitFor(); await shot(p, 'publish'); await p.getByRole('button', { name: 'Send for review' }).click(); await p.waitForURL(/\/market\/studio/); await p.getByText('Waiting for review').first().waitFor(); await shot(p, 'studio')
      equal((await ask(ben.page, 'GET', `/market/items/${item}`)).status, 404, 'nobody sees it before it was approved')
    })
    await step('a reviewer is told, looks at it and approves it', async () => {
      const p = ria.page; await p.goto(BASE); await (await bell(p)).getByText(new RegExp(`Ana Cruz.*${NAME}`)).first().click(); await p.waitForURL(/\/market\/manage/); await p.getByRole('listitem').filter({ hasText: NAME }).getByRole('button', { name: 'Review' }).click()
      const d = p.getByRole('dialog', { name: NAME }); await d.getByText('A warm menu for a harvest dinner').waitFor(); await shot(p, 'review'); await d.getByRole('button', { name: 'Approve', exact: true }).click(); await d.waitFor({ state: 'detached' })
      await ana.page.goto(`${BASE}/notifications`); await ana.page.getByText(new RegExp(`approved "${NAME}"`)).waitFor()
    })
    await step('people find it by category and by search, with suggestions and filters', async () => {
      const p = ben.page; await p.goto(`${BASE}/market`); await p.getByText(NAME).first().waitFor(); await shot(p, 'front'); const box = p.getByRole('combobox', { name: /search/i }); await box.click(); await box.fill('harvst'); await p.getByRole('option', { name: new RegExp(NAME) }).first().waitFor(); await shot(p, 'suggest')
      await box.press('Enter'); await p.waitForURL(/q=harvst/); await p.getByRole('link', { name: new RegExp(NAME) }).first().waitFor(); await shot(p, 'results')
      await box.fill(''); await box.click(); await p.getByRole('option', { name: /harvst/ }).first().waitFor(); await p.keyboard.press('Escape')
      await p.goto(`${BASE}/market?q=harvest&price=paid`); await p.getByText(/nothing|no resources/i).first().waitFor(); equal(await p.getByRole('link', { name: new RegExp(NAME) }).count(), 0, 'it is not for sale')
    })
    await step('the page of a resource shows what it is and on what terms, and can be saved and followed', async () => {
      const p = ben.page; await p.goto(`${BASE}/market/item/${item}`); await p.getByRole('heading', { level: 1, name: NAME }).waitFor(); await p.getByRole('region', { name: 'Licence' }).getByText('Commercial use').waitFor(); await p.getByText('Only people who got this resource can review it.').waitFor()
      await p.getByRole('button', { name: new RegExp(`Save ${NAME}`) }).first().click(); await p.getByRole('button', { name: 'Follow', exact: true }).click(); await p.getByRole('button', { name: 'Following' }).waitFor(); await shot(p, 'item')
      await p.goto(`${BASE}/market/yours`); await p.getByText(NAME).first().waitFor(); await p.goto(`${BASE}/market/creator/${ana.username}`); await p.getByRole('heading', { level: 1, name: 'Ana Cruz' }).waitFor(); await p.getByText(NAME).first().waitFor(); await shot(p, 'creator')
    })
    await step('using it makes a copy of ones own, and changing that leaves the original alone', async () => {
      const p = ben.page; await p.goto(`${BASE}/market/item/${item}`); await p.getByRole('button', { name: 'Use this template' }).click(); await p.waitForURL(/\/design\//, { timeout: 60000 }); await ready(p, 30000); const mine = p.url().split('/').pop().split('?')[0]; check(mine !== source, 'a project of its own')
      const before = (await objects(p)).length; check(before > 0, 'with everything in it'); await p.evaluate(() => { const ed = window.__editor, o = ed.canvas.getObjects().find((x) => x.text); o.set('text', 'Changed by Ben'); ed.touch() }); await saved(p); await p.reload(); await ready(p, 30000); check((await objects(p)).some((o) => o.text === 'Changed by Ben'), 'it is kept')
      await p.goto(`${BASE}/market/yours/got`); await p.getByText(NAME).waitFor(); const q = ana.page; await q.goto(`${BASE}/design/${source}`); await ready(q, 30000); check(!(await objects(q)).some((o) => o.text === 'Changed by Ben'), 'her project is as it was')
      equal((await ask(p, 'GET', `/projects/${source}`)).status, 404, 'and he cannot open it')
    })
    await step('somebody who got it can review it once, and its maker answers', async () => {
      const p = ben.page; await p.goto(`${BASE}/market/item/${item}`); await p.getByRole('radio', { name: '4 stars' }).check({ force: true }); await p.getByLabel('Your review').fill('Easy to change, and the colours are lovely.'); await p.getByRole('button', { name: 'Post review' }).click(); await p.getByRole('button', { name: 'Change your review' }).waitFor(); await p.getByText('Got it from the marketplace').waitFor()
      const q = ana.page; await q.goto(`${BASE}/market/studio/reviews`); await q.getByRole('button', { name: 'Answer' }).click(); await q.getByRole('dialog').getByRole('textbox').fill('Thank you, Ben!'); await q.getByRole('button', { name: 'Post answer' }).click(); await q.getByText('Thank you, Ben!').waitFor()
      const r = ria.page; await r.goto(`${BASE}/market/item/${item}`); await r.getByText('Thank you, Ben!').waitFor(); await r.getByRole('button', { name: /^Helpful/ }).click(); await r.getByRole('button', { name: 'Helpful (1)' }).waitFor(); await shot(r, 'reviews')
    })
    await step('files are shared with a picture made for them, played, added to a library and downloaded with their licence', async () => {
      const p = ana.page; await p.goto(`${BASE}/library`); const m = await media(p); await p.locator('[data-testid="upload-input"]').first().setInputFiles([m['tone.wav']]); await p.getByText('tone', { exact: false }).first().waitFor()
      await p.goto(`${BASE}/market/publish`); await p.getByRole('button', { name: 'Choose files' }).click(); const lib = p.getByRole('dialog').or(p.getByRole('complementary')); await lib.getByRole('button', { name: /tone/i }).first().click(); await lib.getByRole('button', { name: /^(Add|Use|Choose|Insert)/ }).last().click()
      await p.getByLabel('Name', { exact: true }).waitFor({ timeout: 60000 }); sound = new URL(p.url()).searchParams.get('item'); await describe(p, { title: SOUND, about: 'A soft tone of two seconds for the start of a video.', tags: 'sound, calm', licence: 'credit' }); await p.getByLabel(/^How people name you/).fill('Sound by Ana Cruz')
      await shot(p, 'publish-files'); await p.getByRole('button', { name: 'Send for review' }).click(); await p.waitForURL(/\/market\/studio/); const v = (await ask(ria.page, 'GET', '/market/manage/queue')).body.items.find((x) => x.item === sound); equal((await ask(ria.page, 'POST', `/market/manage/versions/${v.id}/decide`, { to: 'live' })).status, 200, 'approved')
      const q = ben.page; await q.goto(`${BASE}/notifications`); await q.getByText(new RegExp(`Ana Cruz.*published "${SOUND}"`)).first().waitFor(); await q.goto(`${BASE}/market/item/${sound}`); await q.getByLabel(/^Play tone/).waitFor(); await shot(q, 'sound')
      await q.getByRole('button', { name: 'Add to my library' }).click(); await q.getByText('1 file added to your library').waitFor({ timeout: 30000 })
      const f = await download(q, () => q.getByRole('button', { name: 'Download', exact: true }).click()); equal(f.name, `${SOUND}.zip`, 'named after it'); check(f.data.includes('Licence.txt') && f.data.includes('tone.wav'), 'the sound and its licence')
    })
    await step('the maker sees numbers that were really counted', async () => {
      const p = ana.page; await p.goto(`${BASE}/market/studio/numbers`); await p.getByRole('heading', { name: 'Per resource' }).waitFor(); const row = p.getByRole('row', { name: new RegExp(NAME) }); equal(await row.getByRole('cell').nth(1).innerText(), '1', 'got once'); await shot(p, 'numbers'); await p.getByRole('button', { name: 'Show as a table' }).click(); await p.getByRole('region', { name: 'Numbers as a table' }).waitFor()
      const f = await download(p, () => p.getByRole('button', { name: 'Download CSV' }).click()); check(f.data.toString().includes(NAME), 'in the file too'); await p.goto(`${BASE}/market/studio/earnings`); await p.getByText('No payment service is connected').waitFor(); await shot(p, 'earnings')
    })
    await inTurn([ana, ben, ria])
  } catch (e) { for (const x of [ana, ben, ria]) if (x) await shot(x.page, `last-${x.name.slice(0, 3)}`); throw e } finally { for (const x of [ana, ben, ria]) await x?.close() }
}
