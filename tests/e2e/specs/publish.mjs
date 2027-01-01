import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { BASE, check, equal, ready, until } from '../helpers.mjs'
import { ask, bell, person } from '../people.mjs'

/* An interactive project on a page of its own: publishing, what strangers see and send, and what comes back. */
export default async function (_, step) {
  let ana, browser, guest, url, id, code
  const shot = (p, n) => (process.env.E2E_SHOTS ? p.waitForTimeout(700).then(() => p.screenshot({ path: `${process.env.E2E_SHOTS}/publish-${n}.png` })) : undefined)
  const dialog = () => ana.page.getByRole('dialog', { name: 'Publish' })
  const card = async () => (await ask(ana.page, 'GET', `/projects/${id}/play`)).body.play
  const trouble = [], visitor = async (o = {}) => { const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...o }), p = await c.newPage(); p.on('pageerror', (e) => trouble.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of 4/.test(m.text())) trouble.push(m.text()) }); return p }
  const publishing = async () => { await ana.page.getByRole('banner').getByRole('button', { name: 'Publish' }).click(); await dialog().waitFor() }
  try {
    await step('a form is put online and published from its own window', async () => {
      ana = await person('Ana Lim'); browser = await chromium.launch({ channel: 'chrome' })
      await ana.page.goto(`${BASE}/interactive`)
      await ana.page.getByRole('button', { name: /^Form/ }).click(); await ana.page.waitForURL(/\/design\//); await ready(ana.page, 30000)
      id = ana.page.url().split('/').pop().split('?')[0]
      await publishing()
      await dialog().getByRole('button', { name: 'Put online' }).click()
      await dialog().getByText('Anyone with the link').waitFor({ timeout: 30000 })
      await dialog().getByLabel('What you use the answers for').fill('To plan the food.')
      await dialog().getByText('Ask people to agree first').click()
      await shot(ana.page, 'dialog')
      await dialog().getByRole('button', { name: 'Publish', exact: true }).click()
      await dialog().getByText('Your page is online').waitFor({ timeout: 60000 })
      url = await dialog().getByLabel('Address of the page').inputValue()
      check(/\/p\/[\w-]{16}$/.test(url), `an address nobody can guess: ${url}`)
      await dialog().getByText('The page shows the latest version.').waitFor()
      await shot(ana.page, 'online')
    })
    await step('a stranger opens it, and only answers what applies', async () => {
      guest = await visitor(); const r = await guest.goto(url)
      equal(r.status(), 200, 'the page'); equal((await guest.context().cookies()).length, 0, 'no cookies')
      await guest.getByRole('button', { name: 'Sign up' }).click()
      await guest.getByRole('textbox', { name: /your name/ }).fill('=Zoë "Z" Cruz')
      await guest.getByRole('textbox', { name: /email address/ }).fill('zoe@example')
      await guest.getByRole('button', { name: 'Next page' }).click()
      await guest.locator('.q').getByText(/full email|email address/).first().waitFor()
      await guest.getByRole('textbox', { name: /email address/ }).fill('zoe@example.com')
      await guest.getByRole('button', { name: 'Next page' }).click()
      await guest.getByRole('radio', { name: /No, not this time/ }).waitFor()
      equal(await guest.getByText('How many people are you bringing?').filter({ visible: true }).count(), 0, 'not asked yet')
      await guest.locator('.q').getByText('Yes, I will be there').click()
      await guest.getByRole('textbox', { name: /How many people/ }).or(guest.getByRole('spinbutton', { name: /How many people/ })).fill('3')
      await shot(guest, 'answering')
      await guest.getByRole('button', { name: 'Next page' }).click()
    })
    await step('it says what the answers are for, waits for a yes, and gives a reference', async () => {
      await guest.getByText('To plan the food.').filter({ visible: true }).first().waitFor()
      await shot(guest, 'agree')
      await guest.getByRole('checkbox', { name: /I agree/ }).check({ force: true })
      await guest.getByRole('button', { name: 'Send', exact: true }).click()
      await guest.getByText('Thank you. We have your answer.').filter({ visible: true }).first().waitFor()
      await shot(guest, 'sent'); await until(async () => { code = /[A-Z2-9]{4}-[A-Z2-9]{4}/.exec(await guest.getByText(/Your reference is/).filter({ visible: true }).first().innerText())?.[0]; return code }, 'a reference to ask for deletion with')
    })
    await step('the maker is told, and reads the answer', async () => {
      await ana.page.keyboard.press('Escape'); await ana.page.goto(`${BASE}/interactive`)
      await (await bell(ana.page)).getByText(/answered "Untitled form"/).waitFor(); await ana.page.keyboard.press('Escape')
      await ana.page.getByRole('region', { name: 'Results' }).getByText('1 answer').waitFor(); await shot(ana.page, 'list')
      await ana.page.goto(`${BASE}/notifications`); await ana.page.getByText(/answered "Untitled form"/).first().click()
      await ana.page.waitForURL(/\/interactive\/.*\/results/)
      await until(async () => /Visits\s*1/.test(await ana.page.locator('main').innerText()), 'the visit is counted'); await shot(ana.page, 'overview')
      await ana.page.getByText('Single answers', { exact: true }).click()
      await ana.page.locator(`[data-answer="${code}"]`).getByRole('button').first().click()
      const words = await ana.page.locator(`[data-answer="${code}"]`).innerText()
      for (const w of ['=Zoë "Z" Cruz', 'zoe@example.com', 'Yes, I will be there', '3']) check(words.includes(w), `${w} in ${words}`)
      await shot(ana.page, 'answers')
      const [file] = await Promise.all([ana.page.waitForEvent('download'), ana.page.getByRole('button', { name: 'Download as a table' }).click()]), s = await file.createReadStream(); let text = ''; for await (const c of s) text += c
      check(text.includes(`"'=Zoë ""Z"" Cruz"`) && text.includes(code), `a table no program runs: ${text}`)
      await ana.page.getByText('Questions', { exact: true }).first().click(); await ana.page.getByText('Can you come?').waitFor(); await ana.page.getByText('Average 3').waitFor(); await shot(ana.page, 'questions')
    })
    await step('changes reach the page when they are published, and not before', async () => {
      await ana.page.goto(`${BASE}/design/${id}`); await ready(ana.page, 30000); await publishing()
      await dialog().getByText('Your page is online').waitFor(); await shot(ana.page, 'again'); await ana.page.keyboard.press('Escape')
      await ana.page.evaluate(() => { const e = window.__editor, t = e.canvas.getObjects().find((o) => /open day/.test(o.text ?? '')); e.select([t.id]); e.replaceText('Come to our winter party') })
      await guest.goto(url); check(/open day/.test(await guest.content()), 'still the old words')
      await publishing(); await dialog().getByText('The project has changed since you published it.').waitFor()
      await dialog().getByRole('button', { name: 'Publish changes' }).click(); await dialog().getByText('The page shows the latest version.').waitFor({ timeout: 60000 })
      await guest.reload(); await until(async () => /winter party/.test(await guest.content()), 'the new words')
      equal((await card()).slug, url.split('/').pop(), 'the same address')
    })
    await step('a password keeps it shut, on a phone too', async () => {
      await dialog().getByText('With a password', { exact: true }).click()
      await dialog().getByRole('button', { name: 'Save settings' }).click(); await dialog().getByText('Choose a password first.').waitFor()
      await dialog().getByRole('textbox', { name: /^Password/ }).fill('moonlight'); await dialog().getByRole('button', { name: 'Save settings' }).click()
      await until(async () => (await card()).mode === 'password', 'saved')
      const phone = await visitor({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await phone.goto(url)
      check(!/winter party|Ana/.test(await phone.content()), 'nothing of it is given away'); await shot(phone, 'locked')
      await phone.getByLabel('Password').fill('sunlight'); await phone.keyboard.press('Enter'); await phone.getByRole('alert').waitFor()
      await phone.getByLabel('Password').fill('moonlight'); await phone.keyboard.press('Enter')
      await phone.getByRole('button', { name: 'Sign up' }).waitFor(); await shot(phone, 'phone'); await phone.context().close()
    })
    await step('it can sit inside another site only when that is allowed', async () => {
      const site = createServer((_, r) => r.writeHead(200, { 'Content-Type': 'text/html' }).end(`<h1>Another site</h1><iframe src="${url}" width="800" height="600"></iframe>`)).listen(0, '127.0.0.1'); await new Promise((ok) => site.once('listening', ok))
      const host = await visitor(), frame = async () => { await host.goto(`http://127.0.0.1:${site.address().port}/`); await host.waitForTimeout(1500); return host.frames()[1]?.locator('#play').count().catch(() => 0) ?? 0 }
      await dialog().getByText('Anyone with the link', { exact: true }).click(); await dialog().getByRole('button', { name: 'Save settings' }).click(); await until(async () => (await card()).mode === 'link', 'open again')
      equal(await frame(), 0, 'refused'); trouble.length = 0
      await dialog().getByText('Allow it inside other websites').click(); await dialog().getByRole('button', { name: 'Save settings' }).click(); await dialog().getByLabel('Code for your website').waitFor()
      check((await dialog().getByLabel('Code for your website').inputValue()).includes(`src="${url}"`), 'the code'); equal(await frame(), 1, 'shown inside another site'); await shot(host, 'inside'); await host.context().close(); site.close()
    })
    await step('only people of the project, after signing in', async () => {
      await dialog().getByText('Only people of this project', { exact: true }).click(); await dialog().getByRole('button', { name: 'Save settings' }).click(); await until(async () => (await card()).mode === 'people', 'saved')
      const p = await visitor(); equal((await p.goto(url)).status(), 403, 'not for strangers'); await shot(p, 'people'); await p.getByRole('link', { name: /Sign in/ }).click(); await p.waitForURL(/\/signin\?next=/); await p.context().close()
      const own = await ana.page.context().newPage(); await own.goto(url); await own.getByRole('button', { name: 'Sign up' }).waitFor(); await own.close()
    })
    await step('offline is offline, and deleted answers are gone', async () => {
      await dialog().getByRole('button', { name: 'Take offline' }).click(); await dialog().getByText('Your page is offline').waitFor()
      equal((await guest.goto(url)).status(), 404, 'gone for visitors'); await shot(guest, 'gone')
      await dialog().getByRole('link', { name: /Results/ }).click(); await ana.page.getByText('Single answers', { exact: true }).click()
      await ana.page.getByRole('button', { name: `Delete answer ${code}` }).click(); await ana.page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click(); await ana.page.getByText('No answers yet').waitFor()
      equal(trouble, [], 'no errors on the page')
    })
  } finally { await browser?.close(); await ana?.close?.() }
}
