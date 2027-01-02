import { BASE, check, equal, until } from '../helpers.mjs'
import { ask, bell, inTurn, person, stamp } from '../people.mjs'
import { admin, shot } from './market.mjs'

/* Looking after the marketplace: sending back, reports, prices that cannot be paid yet, and who may do what. */
const ABOUT = 'Three simple shapes to put behind a title or a picture.'
/** Shares a picture the short way, through the same requests the page makes. */
const share = (p, title, more = {}) => p.evaluate(async ([title, about, more]) => {
  const { api } = await window.__mod('/src/services/workspace/api.ts'), { importFile, saveAsset } = await window.__mod('/src/services/assets.ts'), { addAssets } = await window.__mod('/src/stores/library.ts'), { sendAssets } = await window.__mod('/src/features/market/offer.ts')
  void saveAsset
  const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), g = c.getContext('2d'); g.fillStyle = `hsl(${Math.random() * 360} 70% 50%)`; g.fillRect(0, 0, 400, 300); g.fillStyle = '#fff'; g.fillText(title, 20, 40)
  const a = await importFile(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], `${title}.png`, { type: 'image/png' })); addAssets([a])
  const d = await api('POST', '/market/items', { kind: 'file', category: 'graphics', title }); await sendAssets(d.id, [a], { had: [], pics: [], step: () => undefined })
  await api('PATCH', `/market/items/${d.id}/draft`, { about, tags: ['shape', 'simple'], licence: 'commercial' }); if (more.price) await api('PATCH', `/market/items/${d.id}`, { plan: 'paid', price: more.price, currency: 'USD' })
  await api('POST', `/market/items/${d.id}/submit`, { agree: true }); return d.id
}, [title, ABOUT, more])

export default async function (_, step) {
  const [ONE, TWO, THREE] = ['Shapes', 'Waves', 'Dots'].map((x) => `${x} ${stamp}`)
  let eva, max, boss, one, two, three
  const row = (p, name) => p.getByRole('listitem').filter({ hasText: name }).first()
  const answer = async (p, text, button) => { const d = p.getByRole('dialog').last(); await d.getByRole('textbox').fill(text); await d.getByRole('button', { name: button, exact: true }).click() }
  const approve = async (id) => { const v = (await ask(boss.page, 'GET', '/market/manage/queue')).body.items.find((x) => x.item === id); equal((await ask(boss.page, 'POST', `/market/manage/versions/${v.id}/decide`, { to: 'live' })).status, 200, 'approved') }
  try {
    await step('a reviewer asks for changes, and the maker answers with a better version', async () => {
      [eva, max, boss] = await Promise.all([person('Eva Reyes'), person('Max Tan'), person('Boss Lee')]); admin(boss); one = await share(eva.page, ONE)
      const p = boss.page; await p.goto(`${BASE}/market/manage`); await row(p, ONE).getByRole('button', { name: 'Review' }).click(); await p.getByRole('dialog', { name: ONE }).getByRole('button', { name: 'Ask for changes' }).click(); await answer(p, 'Please say which sizes it has.', 'Ask for changes'); await until(async () => !(await row(p, ONE).count()), 'it left the list')
      const q = eva.page; await q.goto(BASE); await (await bell(q)).getByText(/asks for changes/).first().click(); await q.waitForURL(/\/market\/publish/); await q.getByText('Please say which sizes it has.').waitFor(); await shot(q, 'changes'); await q.getByLabel(/^Description/).fill(`${ABOUT} They are 400 by 300.`); await q.getByRole('checkbox', { name: /I made this/ }).check(); await q.getByRole('button', { name: 'Send for review' }).click(); await q.waitForURL(/\/market\/studio/); await approve(one)
      await max.page.goto(`${BASE}/market/item/${one}`); await max.page.getByText('They are 400 by 300.').waitFor()
    })
    await step('another one is not approved, with the reason, and never shows up', async () => {
      two = await share(eva.page, TWO); const p = boss.page; await p.goto(`${BASE}/market/manage`); await row(p, TWO).getByRole('button', { name: 'Review' }).click(); await p.getByRole('dialog', { name: TWO }).getByRole('button', { name: 'Do not approve' }).click(); await answer(p, 'This is too close to somebody elses work.', 'Do not approve'); await until(async () => !(await row(p, TWO).count()), 'it left the list')
      const q = eva.page; await q.goto(`${BASE}/market/studio`); await row(q, TWO).getByText('Not approved').waitFor(); await row(q, TWO).getByText(/too close/).waitFor(); equal((await ask(max.page, 'GET', `/market/items/${two}`)).status, 404, 'others cannot open it')
    })
    await step('a price without a payment service says so and lets nobody through', async () => {
      three = await share(eva.page, THREE, { price: 900 }); await approve(three); const p = max.page; await p.goto(`${BASE}/market/item/${three}`); await p.getByText('$9.00').first().waitFor(); await p.getByText(/no payment service is connected/i).waitFor(); await shot(p, 'paid')
      equal(await p.getByRole('button', { name: /Buy|Add to my library|Download/ }).count(), 0, 'no button that does nothing'); equal((await ask(p, 'POST', `/market/items/${three}/get`, { licence: 'commercial' })).status, 402, 'the server says no as well'); equal((await ask(p, 'POST', `/market/items/${three}/buy`, { price: 900, currency: 'USD', licence: 'commercial' })).status >= 400, true, 'and sells nothing')
    })
    await step('a copyright claim needs both statements, and takes the resource down while somebody looks', async () => {
      const p = max.page; await p.goto(`${BASE}/market/item/${one}`); await p.getByRole('button', { name: 'Report or claim copyright' }).click(); const d = p.getByRole('dialog'); await d.getByRole('combobox').or(d.getByRole('radio', { name: /uses my work/ })).first().waitFor(); await shot(p, 'claim')
      if (await d.getByRole('radio', { name: /uses my work/ }).count()) await d.getByRole('radio', { name: /uses my work/ }).check(); else await d.getByRole('combobox').selectOption('copyright')
      const boxes = d.getByRole('textbox'); await until(async () => (await boxes.count()) >= 4, 'it asks for the work and the person'); for (const [name, v] of [[/^What belongs to you/, 'These are my shapes, published in my portfolio last year.'], [/^Where can your original/, 'https://portfolio.example/shapes'], ['Your name', 'Max Tan'], ['Your email address', max.email]]) await d.getByLabel(name).first().fill(v)
      for (const c of await d.getByRole('checkbox').all()) await c.check(); await d.getByRole('button', { name: /^Send/ }).click(); await p.getByRole('dialog', { name: 'Report sent' }).getByRole('button', { name: 'Close' }).last().click(); await d.waitFor({ state: 'detached' })
      const q = boss.page; await q.goto(`${BASE}/market/manage/reports`); await row(q, ONE).getByText('https://portfolio.example/shapes').waitFor(); await shot(q, 'reports'); await row(q, ONE).getByRole('button', { name: 'Take down while you look' }).click(); await row(q, ONE).getByText('Off the shelves for now').waitFor(); equal((await ask(p, 'GET', `/market/items/${one}`)).status, 404, 'gone for now')
    })
    await step('the maker gives their side, and the reviewer decides', async () => {
      const p = eva.page; await p.goto(`${BASE}/market/studio`); await row(p, ONE).getByText('Held after a report').waitFor(); await row(p, ONE).getByRole('button', { name: 'Answer this' }).click(); await answer(p, 'I drew these myself in June and have the sketches.', 'Send'); await p.getByText(/have the sketches/).waitFor(); await shot(p, 'held')
      const q = boss.page; await q.goto(`${BASE}/market/manage/reports`); await row(q, ONE).getByText('I drew these myself in June and have the sketches.').waitFor(); await row(q, ONE).getByRole('button', { name: 'Leave it as it is' }).click(); await answer(q, 'The sketches are older.', 'Leave it as it is'); await until(async () => (await ask(max.page, 'GET', `/market/items/${one}`)).status === 200, 'it is back'); await max.page.goto(`${BASE}/notifications`); await max.page.getByText(/looked at your report/).waitFor()
    })
    await step('an administrator features, verifies, and makes a collection and a category', async () => {
      const p = boss.page; await p.goto(`${BASE}/market/manage/resources`); await row(p, ONE).getByRole('button', { name: `More for ${ONE}` }).click(); await p.getByRole('menuitem', { name: 'Feature' }).click(); await row(p, ONE).getByText('Featured').waitFor()
      await p.goto(`${BASE}/market/manage/creators`); await row(p, 'Eva Reyes').getByRole('button', { name: 'More for Eva Reyes' }).click(); await p.getByRole('menuitem', { name: 'Mark as verified' }).click(); await row(p, 'Eva Reyes').getByText(/verified/).waitFor()
      await p.goto(`${BASE}/market/manage/collections`); await p.getByRole('button', { name: 'New collection' }).click(); const d = p.getByRole('dialog'); await d.getByLabel('Name').fill(`Calm shapes ${stamp}`); await d.getByLabel('Where it is shown').selectOption('season'); await d.getByLabel('Find resources to add').fill(ONE); await d.getByRole('button', { name: new RegExp(`${ONE}.*Add`) }).click(); await shot(p, 'collection'); await d.getByRole('button', { name: 'Save', exact: true }).click(); await p.getByText(`Calm shapes ${stamp}`).first().waitFor()
      await p.goto(`${BASE}/market/manage/categories`); await p.getByRole('button', { name: 'New category' }).click(); await p.getByRole('dialog').getByLabel('Name').fill(`Nature ${stamp}`); await p.getByRole('dialog').getByRole('checkbox', { name: 'Photos' }).check(); await p.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click(); await p.getByText(`Nature ${stamp}`, { exact: true }).first().waitFor(); await p.goto(`${BASE}/market/manage/activity`); await p.getByText(/resource featured/).first().waitFor(); await shot(p, 'activity')
      const q = max.page; await q.goto(`${BASE}/market`); await q.getByText(`Calm shapes ${stamp}`).first().waitFor(); await q.getByRole('heading', { name: /Featured/ }).first().waitFor(); await shot(q, 'front-full'); await q.goto(`${BASE}/market/creator/${eva.username}`); await q.getByRole('img', { name: 'Verified creator' }).first().waitFor()
    })
    await step('a reviewer can review but not run the place, and everybody else gets in nowhere', async () => {
      const p = boss.page; await p.goto(`${BASE}/market/manage/people`); await p.getByLabel('Add a reviewer').fill(max.username); await p.getByRole('button', { name: 'Add', exact: true }).click(); await row(p, 'Max Tan').getByText('Reviewer').waitFor()
      const q = max.page; await q.goto(`${BASE}/market/manage/resources`); await row(q, ONE).getByRole('button', { name: `More for ${ONE}` }).click(); await q.getByRole('menuitem', { name: 'Remove' }).waitFor(); equal(await q.getByRole('menuitem', { name: /eature/ }).count(), 0, 'he cannot feature'); equal((await ask(q, 'PATCH', `/market/manage/items/${one}`, { featured: false })).status, 403, 'and the server agrees'); equal((await ask(q, 'PUT', '/market/manage/staff', { who: eva.username })).status, 403, 'nor add people')
      const r = eva.page; await r.goto(`${BASE}/market/manage`); await r.getByText('Only reviewers can open this').waitFor(); for (const path of ['', '/queue', '/reports', '/items', '/log']) equal((await ask(r, 'GET', `/market/manage${path}`)).status, 403, `she cannot read ${path || 'the desk'}`)
      check((await ask(r, 'DELETE', `/market/creators/${eva.username}/follow`)).status < 500, 'and nothing breaks')
    })
    await step('taking something off the shelves and putting it back is up to its maker', async () => {
      const p = eva.page; await p.goto(`${BASE}/market/studio`); await row(p, ONE).getByRole('button', { name: `More for ${ONE}` }).click(); await p.getByRole('menuitem', { name: 'Take off the shelves' }).click(); await row(p, ONE).getByText('Taken off by you').waitFor(); equal(await p.evaluate((id) => fetch(`/api/workspace/market/items/${id}`, { credentials: 'omit' }).then((r) => r.status), one), 404, 'a visitor does not see it')
      await row(p, ONE).getByRole('button', { name: `More for ${ONE}` }).click(); await p.getByRole('menuitem', { name: 'Put back on the shelves' }).click(); await row(p, ONE).getByText('On the shelves', { exact: true }).waitFor(); await shot(p, 'studio-list')
    })
    await inTurn([eva, max, boss])
  } catch (e) { for (const x of [eva, max, boss]) if (x) await shot(x.page, `last-${x.name.slice(0, 3)}`); throw e } finally { for (const x of [eva, max, boss]) await x?.close() }
}
