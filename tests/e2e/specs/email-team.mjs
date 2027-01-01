import { MAIL_KEYS } from '../../platforms.mjs'
import { BASE, check, equal, media, until } from '../helpers.mjs'
import { ask, bell, inTurn, person } from '../people.mjs'
import { mail, ready, saved, tab } from './email.mjs'

/* An email that several people work on, and the services that would send it. The services are stand-ins that answer
   the way their documents say; nothing here reaches a real one. */

const file = async (page, name) => { await page.getByRole('button', { name: 'File menu' }).click(); await page.getByRole('menuitem', { name }).click() }
const shown = (page) => page.frameLocator('iframe[title="Email"]')
const review = (page) => page.getByRole('dialog', { name: 'Review' })
const open = async (page, state) => { await page.getByRole('button', { name: `Review: ${state}` }).click(); return review(page) }
const write = (page, subject) => page.evaluate(async (v) => { (await window.__mod('/src/features/email/store.ts')).setDoc({ subject: v }) }, subject)
const sent = (page) => until(() => page.evaluate(async () => { const s = (await window.__mod('/src/features/email/store.ts')).useMail.getState(); return s.status === 'saved' }), 'saved online', 20000)

export default async function (_, step) {
  let ana, ben, cy, id, url
  try {
    await step('an email of Ana, with a picture of her own, private until it is shared', async () => {
      [ana, ben, cy] = await Promise.all([person('Ana Lim'), person('Ben Ong'), person('Cy Tan')]); const p = ana.page, files = await media(p)
      await p.goto(`${BASE}/emails`); await p.getByRole('button', { name: 'New email', exact: true }).first().click(); await ready(p); id = (await mail(p)).id; url = p.url()
      await p.getByTestId('mail-canvas').getByRole('button', { name: 'Heading' }).click(); await tab(p, 'Pictures'); await p.getByRole('complementary', { name: 'Pictures', exact: true }).getByTestId('upload-input').first().setInputFiles([files['photo.jpg']])
      await until(async () => (await mail(p)).doc.blocks.some((b) => b.type === 'image' && b.pic), 'the picture'); await write(p, 'Spring news'); await saved(p)
      equal((await ask(ben.page, 'GET', `/projects/${id}`)).status, 404, 'not known to others')
    })
    await step('shared: Ben can edit, Cy can comment', async () => {
      await ana.page.getByRole('button', { name: 'Share', exact: true }).click(); const d = ana.page.getByRole('dialog'); await d.getByRole('button', { name: 'Put online and share' }).click(); await d.getByLabel('Username or email').waitFor()
      for (const [p, level] of [[ben, 'edit'], [cy, 'comment']]) { await d.getByLabel('Username or email').fill(p.username); await d.getByLabel('Access for this person').selectOption(level); await d.getByRole('button', { name: 'Add', exact: true }).click(); await d.getByLabel(`Access for ${p.name}`).waitFor() }
      await ana.page.keyboard.press('Escape'); await ready(ana.page)
      await (await bell(ben.page)).getByText('with you. You can edit').click(); await ben.page.waitForURL(url)
    })
    await step('one person edits at a time, and the others see it as it changes', async () => {
      await ben.page.getByText('Ana Lim is editing').waitFor(); await cy.page.goto(url); for (const p of [ben, cy]) { await p.page.getByText('Spring news').first().waitFor(); await until(() => shown(p.page).locator('img').first().evaluate((i) => i.complete && i.naturalWidth > 0), 'with the picture') }
      await write(ana.page, 'Summer news'); await sent(ana.page); for (const p of [ben, cy]) await p.page.getByText('Summer news').first().waitFor()
      equal((await ask(cy.page, 'PUT', `/projects/${id}/content`, { content: { pages: [], email: {} }, rev: 1, title: 'Mine', width: 600, height: 800, pageCount: 1 })).status, 403, 'the server takes no change from someone who may only comment')
    })
    await step('Ana leaves, Ben gets the turn', async () => {
      await ana.page.goto(`${BASE}/emails`); await ready(ben.page); await write(ben.page, 'Summer news from Ben'); await sent(ben.page)
      await ana.page.goto(url); await ana.page.getByText('Ben Ong is editing').waitFor(); await ana.page.getByText('Summer news from Ben').first().waitFor(); await ben.page.goto(`${BASE}/emails`); await ready(ana.page); equal((await mail(ana.page)).doc.subject, 'Summer news from Ben', 'his change is there')
    })
    await step('a comment, answered', async () => {
      await cy.page.getByLabel('Add a comment').fill('The sun is too big'); await cy.page.getByRole('button', { name: 'Comment', exact: true }).click()
      await ana.page.getByRole('button', { name: 'Comments' }).first().click(); const t = ana.page.locator('li[data-thread]', { hasText: 'The sun is too big' }); await t.getByLabel('Reply').fill('Smaller now'); await t.getByRole('button', { name: 'Reply', exact: true }).click(); await cy.page.locator('li[data-thread]').getByText('Smaller now').waitFor()
    })
    await step('review: asked, sent back with a reason, asked again and approved', async () => {
      let d = await open(ana.page, 'Not reviewed'); await d.getByLabel('Cy Tan').check(); await d.getByLabel('Message').fill('Is the tone right?'); await d.getByRole('button', { name: 'Send for review' }).click(); await d.getByText('Waiting for review', { exact: true }).waitFor(); await ana.page.keyboard.press('Escape')
      await cy.page.goto(`${BASE}/emails`); await (await bell(cy.page)).getByText(/Ana Lim.*review/).first().click(); await cy.page.waitForURL(url)
      d = await open(cy.page, 'Waiting for review'); await d.getByText('Is the tone right?').waitFor(); check(await d.getByRole('button', { name: 'Ask for changes' }).isDisabled(), 'a reason is needed'); await d.getByLabel('Your note').fill('Warmer, please'); await d.getByRole('button', { name: 'Ask for changes' }).click(); await d.getByTestId('review-state').getByText('Changes asked').waitFor(); await cy.page.keyboard.press('Escape')
      d = await open(ana.page, 'Changes asked'); await d.getByText('Warmer, please').waitFor(); await ana.page.keyboard.press('Escape'); await write(ana.page, 'Warm summer news'); await sent(ana.page)
      d = await open(ana.page, 'Changes asked'); await d.getByLabel('Cy Tan').check(); await d.getByRole('button', { name: 'Send for review' }).click(); await d.getByText('Waiting for review', { exact: true }).waitFor(); await ana.page.keyboard.press('Escape')
      d = await open(cy.page, 'Waiting for review'); await d.getByRole('button', { name: 'Approve' }).click(); await d.getByTestId('review-state').getByText('Approved').waitFor(); await cy.page.keyboard.press('Escape'); await ana.page.getByRole('button', { name: 'Review: Approved' }).waitFor()
    })
    await step('any change after the approval takes it back, and the dashboard says so', async () => {
      await ben.page.locator('article').getByText('Approved', { exact: true }).waitFor(); await write(ana.page, 'Warm summer news!'); await sent(ana.page); await ana.page.getByRole('button', { name: 'Review: Changed after approval' }).waitFor()
      await ben.page.locator('article').getByText('Changed after approval').waitFor()
    })
    await step('a version, looked at and restored', async () => {
      await file(ana.page, 'History'); let d = ana.page.getByRole('dialog', { name: 'History' }); await d.getByRole('button', { name: 'Save a version now' }).click(); await d.getByLabel('Name', { exact: true }).fill('Good one'); await d.getByRole('button', { name: 'Save', exact: true }).click(); await d.getByRole('list', { name: 'Versions' }).getByText('Good one').waitFor(); await d.getByRole('button', { name: 'Close' }).click()
      await write(ana.page, 'A mistake'); await sent(ana.page); await file(ana.page, 'History'); d = ana.page.getByRole('dialog', { name: 'History' }); await d.getByRole('list', { name: 'Versions' }).getByText('Good one').click(); await d.getByText('Warm summer news!').first().waitFor()
      await d.getByRole('button', { name: 'Go back to it' }).click(); await ana.page.getByRole('dialog').getByRole('button', { name: 'Go back to it' }).last().click(); await until(async () => (await mail(ana.page)).doc.subject === 'Warm summer news!', 'back'); await until(async () => !(await ana.page.getByRole('dialog').count()), 'closed')
    })
    await step('links in the email are opened on the server', async () => {
      const p = ana.page; await p.evaluate(async () => { const s = await window.__mod('/src/features/email/store.ts'), m = await window.__mod('/src/features/email/model.ts'); for (const href of ['https://site.example/shop', 'https://site.example/gone', 'https://site.example/inside']) { s.add(m.block('button', { button: { label: href.split('/').pop(), href }, look: {} })) } })
      await tab(p, 'Check'); const c = p.getByRole('complementary', { name: 'Check', exact: true }); await c.getByRole('button', { name: 'Open all links' }).click(); const l = c.getByRole('list', { name: 'Checked links' }); await l.getByText(/does not exist/).waitFor(); await l.getByText(/cannot be checked/).waitFor(); equal(await l.getByRole('listitem').count(), 3, 'three links')
    })
    await step('a sending service: a wrong key, the right one, saved as a template and a test', async () => {
      const p = ana.page; await file(p, 'Send to a service'); const d = p.getByRole('dialog', { name: 'Send to a service' }); await d.getByRole('radio', { name: 'Mailchimp' }).click(); await d.getByLabel(/API key/).fill(`${'1b'.repeat(16)}-us21`); await d.getByRole('button', { name: 'Connect' }).click(); await p.getByText(/did not accept|not accept|key/i).first().waitFor(); equal(await d.getByRole('list', { name: 'Services' }).count(), 0, 'nothing is connected')
      await d.getByLabel(/API key/).fill(MAIL_KEYS.mailchimp); await d.getByRole('button', { name: 'Connect' }).click(); await d.getByRole('list', { name: 'Services' }).getByText('Mailchimp').waitFor()
      await d.getByRole('button', { name: 'Save in Mailchimp' }).click(); await d.getByText(/^Mailchimp saved/).waitFor()
      await d.getByRole('button', { name: 'Connect another' }).click(); await d.getByRole('radio', { name: 'SendGrid' }).click(); await d.getByLabel(/API key/).fill(MAIL_KEYS.sendgrid); await d.getByRole('button', { name: 'Connect' }).click(); await d.getByRole('list', { name: 'Services' }).getByText('SendGrid').click()
      await d.getByRole('radio', { name: 'Send a test' }).click(); await d.getByLabel('To', { exact: true }).fill('me@home.example'); await d.getByRole('button', { name: 'Send the test' }).click(); await d.getByText(/accepted the test for me@home.example. That does not mean it has arrived/).waitFor()
      const all = JSON.stringify((await ask(p, 'GET', '/email/services')).body); check(!all.includes(MAIL_KEYS.mailchimp) && !all.includes(MAIL_KEYS.sendgrid), 'the keys never come back'); equal((await ask(ben.page, 'GET', '/email/services')).body, [], 'and belong to Ana only'); await p.keyboard.press('Escape')
    })
    await step('taken out of the email, Ben is shut out at once', async () => {
      await ben.page.goto(url); await ben.page.getByText('Ana Lim is editing').waitFor(); await ana.page.getByRole('button', { name: 'Share', exact: true }).click(); const d = ana.page.getByRole('dialog'); await d.getByLabel('Access for Ben Ong').waitFor()
      const him = await ben.page.evaluate(async () => (await window.__mod('/src/stores/workspace.ts')).useWorkspace.getState().me.id); equal((await ask(ana.page, 'DELETE', `/projects/${id}/people/${him}`)).status, 200, 'taken out')
      await ben.page.getByText('Ana Lim is editing').waitFor({ state: 'detached' }); equal((await ask(ben.page, 'GET', `/projects/${id}`)).status, 404, 'not known to him any more')
    })
    await step('no errors on any screen', () => inTurn([ana, ben, cy]))
  } finally { await Promise.all([ana, ben, cy].map((p) => p?.close())) }
}
