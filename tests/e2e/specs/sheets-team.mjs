import { BASE, check, equal, until } from '../helpers.mjs'
import { ask, bell, inTurn, person } from '../people.mjs'
import { blank, click, item, openSheet, pick, savedSheet, session, shown, side, tool, type, typed } from '../sheet.mjs'

/* Three people with their own account in one spreadsheet. Nothing is shared between them but the server. */

const same = (pages, range, want, what) => until(async () => (await Promise.all(pages.map((p) => shown(p, range)))).every((x) => JSON.stringify(x) === JSON.stringify(want)), what, 15000)
const online = (page) => until(() => page.evaluate(async () => (await window.__mod('/src/features/sheets/book.ts')).useBook.getState().link === 'live'), 'the shared spreadsheet is open', 30000)
const file = async (page, name) => { await page.getByRole('button', { name: 'File menu' }).click(); await item(page, name) }

export default async function (_, step) {
  let ana, ben, cy, id, url
  try {
    await step('a spreadsheet of Ana, private until it is shared', async () => {
      [ana, ben, cy] = await Promise.all([person('Ana Lim'), person('Ben Ong'), person('Cy Tan')])
      id = await blank(ana.page); url = ana.page.url()
      await type(ana.page, 'A1', [['Item', 'Price', 'Units', 'Total'], ['Desk', '200', '2', '=B2*C2'], ['Lamp', '50', '4', '=B3*C3'], ['Sum', '', '', '=SUM(D2:D3)']]); await savedSheet(ana.page)
      equal((await ask(ben.page, 'GET', `/projects/${id}`)).status, 404, 'not known to others')
    })
    await step('13. shared: Ben can edit, Cy can view', async () => {
      await ana.page.getByRole('button', { name: 'Share' }).click(); const d = ana.page.getByRole('dialog')
      await d.getByRole('button', { name: 'Put online and share' }).click(); await d.getByLabel('Username or email').waitFor()
      for (const [p, level] of [[ben, 'edit'], [cy, 'view']]) { await d.getByLabel('Username or email').fill(p.username); await d.getByLabel('Access for this person').selectOption(level); await d.getByRole('button', { name: 'Add', exact: true }).click(); await d.getByLabel(`Access for ${p.name}`).waitFor() }
      await ana.page.keyboard.press('Escape')
      const box = await bell(ben.page); await box.getByText('with you. You can edit').click(); await ben.page.waitForURL(url); await openSheet(ben.page); await cy.page.goto(url); await openSheet(cy.page)
      await Promise.all([online(ana.page), online(ben.page)]); await same([ana.page, ben.page, cy.page], 'D4', '600', 'everyone sees the same')
    })
    await step('14. both type at the same moment, in different cells and in the same row', async () => {
      await Promise.all([type(ana.page, 'B2', [['210']]), type(ben.page, 'C2', [['3']]), ])
      await same([ana.page, ben.page, cy.page], 'A2:D2', [['Desk', '210', '3', '630']], 'both changes are there and worked out for all')
      await Promise.all([type(ana.page, 'F1', [['a1'], ['a2'], ['a3']]), type(ben.page, 'G1', [['b1'], ['b2'], ['b3']])])
      await same([ana.page, ben.page], 'F1:G3', [['a1', 'b1'], ['a2', 'b2'], ['a3', 'b3']], 'nothing is lost')
    })
    await step('a row comes in while the other one types below it', async () => {
      await click(ben.page, 'A4'); await ben.page.keyboard.type('Grand')
      await click(ana.page, 'A3'); await ana.page.mouse.click(12, (await (await import('../sheet.mjs')).spot(ana.page, 'A3')).y, { button: 'right' }); await item(ana.page, /^Insert .*above/)
      await until(async () => (await shown(ben.page, 'A4')) === 'Lamp', 'the new row is there for Ben'); await ben.page.keyboard.type(' total'); await ben.page.keyboard.press('Enter')
      await same([ana.page, ben.page], 'A5', 'Grand total', 'the text went where Ben was typing, one row lower')
      equal(await typed(ana.page, 'D5'), '=SUM(D2:D4)', 'the sum grew with it'); await same([ana.page, ben.page, cy.page], 'D5', '830', 'the same total')
    })
    await step('faces and selections of others', async () => {
      await click(ben.page, 'C2'); await until(() => ana.page.evaluate(async () => (await window.__mod('/src/features/sheets/book.ts')).useBook.getState().peers.some((p) => p.name === 'Ben Ong' && p.selected?.[0] === 'cell_2_3')), 'where Ben is')
      await ana.page.getByRole('button', { name: /Ben Ong.* here/ }).waitFor()
      const { seen, spot } = await import('../sheet.mjs'); await click(ana.page, 'H12'); const color = await ana.page.evaluate(async () => (await window.__mod('/src/features/sheets/book.ts')).useBook.getState().peers.find((p) => p.name === 'Ben Ong').color)
      const p = await spot(ana.page, 'C2'), want = color.match(/\w\w/g).slice(0, 3).map((h) => parseInt(h, 16)), got = []; for (const dx of [-2, -1, 0, 1, 2]) got.push(await seen(ana.page, p.left + dx, p.top + p.h / 2)); check(got.some((x) => x.every((v, i) => Math.abs(v - want[i]) < 60)), `his cell has a frame in his colour: ${got.join(' / ')} for ${color}`)
    })
    await step('a viewer sees changes but cannot make any, not even around the page', async () => {
      await click(cy.page, 'A2'); await cy.page.keyboard.type('Mine'); await cy.page.keyboard.press('Enter'); equal(await shown(cy.page, 'A2'), 'Desk', 'typing does nothing')
      equal(await cy.page.getByRole('toolbar', { name: 'Spreadsheet tools' }).count(), 0, 'no tools')
      // Goes around the page: writes straight into the shared document, as a changed program would.
      await cy.page.evaluate(async (id) => { const Y = await import('/node_modules/.vite-w/deps/yjs.js').catch(() => null); void Y; const { useBook } = await window.__mod('/src/features/sheets/book.ts'); const doc = useBook.getState().session?.model.doc; doc?.transact(() => { const s = [...doc.getMap('sheets').values()][0]; s.get('cells').set('2_1', 'Hacked') }, 'local'); void id }, id)
      await ana.page.waitForTimeout(700); equal(await shown(ana.page, 'A2'), 'Desk', 'the server takes nothing from a viewer')
      check([401, 403, 404, 405].includes((await ask(cy.page, 'PUT', `/projects/${id}/content`, { content: { sheet: { sheets: [] } } })).status), 'nor through the other door')
    })
    await step('protected cells hold for others, on the server too', async () => {
      await pick(ana.page, 'B2:B4'); await tool(ana.page, 'Protected cells'); await side(ana.page).getByRole('button', { name: 'Protect the selected cells' }).click(); await side(ana.page).getByLabel('Name (optional)').fill('Prices'); await side(ana.page).getByRole('button', { name: 'Protect', exact: true }).click()
      await until(() => session(ben.page, (s) => s.view.locks.size === 1), 'Ben knows'); await type(ben.page, 'B2', [['1']]); await ben.page.keyboard.press('Escape'); await ben.page.getByText(/protected/i).first().waitFor(); equal(await shown(ben.page, 'B2'), '210', 'refused')
      await session(ben.page, (s) => { const d = s.model.doc; d.transact(() => d.getMap('sheets').get(s.view.id).get('cells').set('2_2', 1), 'local') }); await until(async () => (await shown(ben.page, 'B2')) === '210', 'the server puts it back', 10000); equal(await shown(ana.page, 'B2'), '210', 'Ana never saw it change')
      await type(ben.page, 'C3', [['7']]); await same([ana.page, ben.page], 'C3', '7', 'other cells go on as before'); await type(ana.page, 'B2', [['220']]); await same([ana.page, ben.page], 'B2', '220', 'Ana may')
      await type(ben.page, 'C3', [['']]); await click(ben.page, 'C3'); await ben.page.keyboard.press('Delete'); await same([ana.page, ben.page], 'C3', '', 'emptied'); await side(ana.page).getByRole('button', { name: 'Close' }).click()
    })
    await step('a comment on a cell with a mention, answered and resolved', async () => {
      await click(ben.page, 'D5'); await tool(ben.page, 'Comments'); const box = ben.page.getByLabel('Add a comment'); await box.pressSequentially(`Is this right, @${ana.username.slice(0, 4)}`); await ben.page.getByRole('option', { name: /Ana Lim/ }).click(); await ben.page.getByRole('button', { name: 'Comment', exact: true }).click()
      const p = await ana.ctx.newPage(); ana.watch(p); await p.goto(BASE); await (await bell(p)).getByText('mentioned you on').click(); await p.waitForURL(url); const t = p.locator('li[data-thread]', { hasText: 'Is this right' }); await t.getByText(/D5/).waitFor()
      await t.getByLabel('Reply').fill('Yes'); await t.getByRole('button', { name: 'Reply', exact: true }).click(); const his = ben.page.locator('li[data-thread]', { hasText: 'Is this right' }); await his.getByText('Yes').waitFor(); await t.getByRole('button', { name: 'Mark as resolved' }).click(); await his.waitFor({ state: 'detached' }); await p.close()
      await side(ben.page).getByRole('button', { name: 'Close' }).click()
    })
    await step('edits made without a connection arrive afterwards', async () => {
      await ben.ctx.setOffline(true); await type(ben.page, 'A8', [['Written offline']]); await ben.page.locator('[data-status="offline"]').waitFor(); await type(ana.page, 'A9', [['Written meanwhile']]); equal(await shown(ana.page, 'A8'), '', 'not there yet')
      await ben.ctx.setOffline(false); await same([ana.page, ben.page], 'A8:A9', [['Written offline'], ['Written meanwhile']], 'both are there')
    })
    await step('15. a version, compared with now and restored for everyone', async () => {
      await file(ana.page, 'History'); let d = ana.page.getByRole('dialog', { name: 'History' }); await d.getByRole('button', { name: 'Save a version now' }).click(); await d.getByLabel('Name', { exact: true }).fill('Approved'); await d.getByRole('button', { name: 'Save', exact: true }).click(); await d.getByRole('list', { name: 'Versions' }).getByText('Approved').waitFor(); await d.getByRole('button', { name: 'Close' }).click()
      await type(ben.page, 'A2', [['Wrong name']]); await same([ana.page, ben.page], 'A2', 'Wrong name', 'a later change'); await savedSheet(ben.page)
      await file(ana.page, 'History'); d = ana.page.getByRole('dialog', { name: 'History' }); await d.getByRole('list', { name: 'Versions' }).getByText('Approved').click(); await d.getByTestId('sheet-viewer').waitFor(); equal(await shown(ana.page, 'A2'), 'Desk', 'the version shows how it was')
      await d.getByText('Compare with now').click(); await d.getByRole('list', { name: 'Changes since this version' }).getByText(/1 cell/).waitFor(); await ana.page.screenshot({ path: `${process.env.E2E_SHOTS ?? '.'}/sheets-compare.png` })
      await d.getByRole('button', { name: 'Go back to it' }).click(); await ana.page.getByRole('dialog').getByRole('button', { name: 'Go back to it' }).last().click(); await same([ana.page, ben.page, cy.page], 'A2', 'Desk', 'everyone is back'); await same([ana.page, ben.page], 'A8', 'Written offline', 'with the rest as it was')
      check((await ask(ana.page, 'GET', `/projects/${id}/versions`)).body.some((v) => v.kind === 'restore'), 'how it was before is kept')
    })
    await step('who changed what', async () => {
      await file(ana.page, 'Who changed what'); await side(ana.page).getByText(/Wrong name/).first().waitFor(); await side(ana.page).getByText(/Ben Ong/).first().waitFor(); await side(ana.page).getByRole('button', { name: 'Close' }).click()
      equal((await ask(ben.page, 'GET', `/projects/${id}/changes`)).status, 200, 'an editor may read it'); check([403, 404].includes((await ask(cy.page, 'GET', `/projects/${id}/changes`)).status), 'a viewer may not, as it holds values that were removed')
    })
    await step('a link anyone can open shows the cells and nothing to change', async () => {
      const made = await ask(ana.page, 'GET', `/projects/${id}/sharing`); equal(made.status, 200, 'sharing')
      const link = await ask(ana.page, 'POST', `/projects/${id}/links`, { level: 'view' }); check(link.status < 300, `a link: ${JSON.stringify(link)}`)
      const { open } = await import('../helpers.mjs'), guest = await open(); try { await guest.page.goto(`${BASE}/s/${link.body.token}`); await guest.page.getByTestId('sheet-viewer').waitFor({ timeout: 30000 }); equal(await shown(guest.page, 'A2'), 'Desk', 'cells') } finally { await guest.browser.close() }
    })
    await step('access is taken away while it is open, and the data is refused', async () => {
      await ana.page.getByRole('button', { name: 'Share' }).click(); await ana.page.getByRole('dialog').getByRole('button', { name: 'Remove Ben Ong' }).click(); await ben.page.getByText(/You cannot open this/).waitFor(); equal((await ask(ben.page, 'GET', `/projects/${id}/content`)).status, 404, 'the server refuses')
    })
    await inTurn([ana, ben, cy])
  } catch (e) {
    for (const [n, p] of [['ana', ana], ['ben', ben], ['cy', cy]]) if (p && process.env.E2E_SHOTS) await p.page.screenshot({ path: `${process.env.E2E_SHOTS}/sheets-team-${n}.png` }).catch(() => {})
    throw e
  } finally { for (const p of [ana, ben, cy]) await p?.close() }
}
