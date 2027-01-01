import { strFromU8, unzipSync } from 'fflate'
import { BASE, check, download, equal, media, until } from '../helpers.mjs'
import { blank, type as typeCells, savedSheet } from '../sheet.mjs'

/* One person and one email, from the template to the files that go out. */

export const mail = (page) => page.evaluate(async () => { const { useMail } = await window.__mod('/src/features/email/store.ts'), { id, title, doc, status, selected, typing, panel } = useMail.getState(); return { id, title, doc, status, selected, typing, panel } })
export const ready = (page) => page.getByTestId('mail-canvas').waitFor({ timeout: 60000 })
export const saved = (page) => page.locator('[data-status="saved"]').waitFor()
export const tab = async (page, name) => { const b = page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true }); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click() }
const side = (page, name) => page.getByRole('complementary', { name, exact: true })
const canvas = (page) => page.getByTestId('mail-canvas')
const flat = (blocks) => blocks.flatMap((b) => [b, ...(b.cols ?? []).flatMap((c) => flat(c))])
const blocksOf = async (page, kind) => flat((await mail(page)).doc.blocks).filter((b) => b.type === kind)
const at = (page, id) => canvas(page).locator(`[data-block="${id}"]`).first()
const bar = (page) => page.getByRole('toolbar', { name: / block$/ })
const settings = (page) => page.getByRole('complementary', { name: /settings$/i })
const save = async (page, kind, set) => {
  await page.getByRole('button', { name: 'Download', exact: true }).first().click()
  const d = page.getByRole('dialog', { name: 'Download email' })
  await d.getByRole('radio', { name: new RegExp(`^${kind}`) }).click(); await set?.(d)
  const f = await download(page, () => d.getByRole('button', { name: 'Download', exact: true }).click()); await d.waitFor({ state: 'detached' })
  return f
}
/** A page on its own, opened the way a mailbox would show it, without any script running. */
async function view(page, html, width) {
  const ctx = await page.context().browser().newContext({ viewport: { width, height: 900 }, javaScriptEnabled: false }), p = await ctx.newPage()
  await p.setContent(html, { waitUntil: 'load' })
  return { p, close: () => ctx.close() }
}

/** The order of the keys in a saved project says nothing. */
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v

export default async function ({ page }, step) {
  let id, files, zip, html
  await step('1. a new email from the dashboard, empty', async () => {
    await page.goto(`${BASE}/emails`); files = await media(page)
    await page.getByRole('button', { name: 'New email', exact: true }).first().click(); await ready(page)
    await page.getByText('This email is empty').waitFor(); equal((await mail(page)).doc.blocks.length, 0, 'nothing in it')
    await canvas(page).getByRole('button', { name: 'Heading' }).click(); equal((await blocksOf(page, 'heading')).length, 1, 'a heading')
  })
  await step('2. templates: searched, looked at, kept as a favourite and used', async () => {
    await page.goto(`${BASE}/emails`)
    const list = page.getByRole('button', { name: /^Use the template / }); await list.first().waitFor(); check((await list.count()) >= 24, 'many templates')
    await page.getByPlaceholder('Search email templates').fill('sale'); await until(async () => { const n = await list.count(); return n > 0 && n < 10 }, 'fewer')
    await page.getByPlaceholder('Search email templates').fill(''); await page.getByLabel('Kind of email').selectOption('Welcome emails'); await until(async () => (await list.count()) <= 4, 'one kind')
    const name = (await list.first().locator('.font-medium').last().textContent()).replace('Use the template ', '')
    await page.getByRole('button', { name: `Preview ${name}`, exact: true }).click(); await page.getByRole('dialog', { name }).locator('iframe').waitFor(); await page.keyboard.press('Escape')
    await page.getByRole('button', { name: `Save ${name} as a favorite` }).click(); await page.reload(); await page.getByLabel('Kind of email').selectOption('saved'); await until(async () => (await list.count()) === 1, 'the favourite is kept')
    await page.getByLabel('Kind of email').selectOption(''); await page.getByRole('region', { name: 'Start an email' }).getByRole('button', { name: /^Newsletter/ }).click(); await ready(page); id = page.url().split('/').pop()
    check((await mail(page)).doc.blocks.length >= 5, 'the newsletter is there'); check((await blocksOf(page, 'image'))[0].pic.assetId.startsWith('art:') === false, 'with pictures of its own')
  })
  await step('3. words: typed in place, styled, linked', async () => {
    const h = (await blocksOf(page, 'heading'))[1]; await at(page, h.id).locator('[data-text]').click(); await page.keyboard.press('Control+a'); await page.keyboard.type('Spring has come')
    await page.getByRole('toolbar', { name: 'Text' }).getByRole('button', { name: 'Italic' }).click(); await page.keyboard.press('Control+a'); await page.getByRole('toolbar', { name: 'Text' }).getByRole('button', { name: 'Underline' }).click()
    await page.getByRole('button', { name: 'Done' }).click()
    const now = (await blocksOf(page, 'heading')).find((b) => b.id === h.id); check(JSON.stringify(now.text).includes('Spring has come') && JSON.stringify(now.text).includes('underline'), `typed and underlined: ${JSON.stringify(now.text)}`)
    const t = (await blocksOf(page, 'text'))[0]; await at(page, t.id).locator('[data-text]').click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Look here'); for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.getByRole('toolbar', { name: 'Text' }).getByRole('button', { name: 'Link' }).click(); await page.getByLabel('Web or email address').fill('site.example/shop'); await page.getByRole('button', { name: 'Add link' }).click(); await page.getByRole('button', { name: 'Done' }).click()
    check(JSON.stringify((await blocksOf(page, 'text'))[0].text).includes('https://site.example/shop'), 'a whole address is kept')
  })
  await step('3. blocks: added, duplicated, moved, dragged, saved for reuse, deleted, undone', async () => {
    const before = (await mail(page)).doc.blocks.map((b) => b.id)
    await page.keyboard.press('Escape'); await tab(page, 'Blocks'); await side(page, 'Blocks').getByRole('button', { name: /^Button/ }).click()
    let b = (await blocksOf(page, 'button')).at(-1); equal((await mail(page)).selected, b.id, 'the new one is selected')
    await bar(page).getByRole('button', { name: 'Duplicate' }).click(); const copy = (await mail(page)).selected; check(copy !== b.id, 'a copy')
    await bar(page).getByRole('button', { name: 'Move up' }).click(); const order = (await mail(page)).doc.blocks.map((x) => x.id); check(order.indexOf(copy) < order.indexOf(b.id) || order.indexOf(copy) < 0, 'moved up')
    await bar(page).getByRole('button', { name: 'Delete' }).click(); equal((await blocksOf(page, 'button')).some((x) => x.id === copy), false, 'deleted')
    const first = (await mail(page)).doc.blocks[1].id; await side(page, 'Blocks').getByRole('button', { name: /^Divider/ }).dragTo(at(page, first), { targetPosition: { x: 200, y: 4 } })
    await until(async () => (await mail(page)).doc.blocks[1].type === 'divider', 'dropped above the second block')
    const d = (await mail(page)).doc.blocks[1].id
    await bar(page).getByRole('button', { name: 'Drag to move' }).dragTo(at(page, (await mail(page)).doc.blocks[3].id), { targetPosition: { x: 200, y: 4 } }); await until(async () => (await mail(page)).doc.blocks.findIndex((x) => x.id === d) > 1, 'dragged down')
    await page.keyboard.press('Escape'); for (let i = 0; i < 12 && (await mail(page)).doc.blocks.map((x) => x.id).join() !== before.join(); i++) await page.keyboard.press('Control+z')
    equal((await mail(page)).doc.blocks.map((x) => x.id), before, 'undone step by step'); await page.keyboard.press('Control+y'); check((await mail(page)).doc.blocks.map((x) => x.id).join() !== before.join(), 'and done again'); await page.keyboard.press('Control+z')
    const foot = (await mail(page)).doc.blocks.at(-1); await tab(page, 'Order'); await side(page, 'Order').getByRole('button', { name: /^Footer/ }).last().click(); equal((await mail(page)).selected, foot.id, 'chosen in the list')
    await bar(page).getByRole('button', { name: 'Save for reuse' }).click(); await page.getByRole('dialog').getByLabel('Name').fill('My footer'); await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await tab(page, 'Blocks'); await side(page, 'Blocks').getByRole('button', { name: 'My footer', exact: true }).click(); equal((await mail(page)).doc.blocks.filter((x) => x.name === 'Footer').length, 2, 'used again'); await page.keyboard.press('Control+z')
  })
  await step('3. every kind of block can be added and shows up', async () => {
    const n = await side(page, 'Blocks').getByRole('button', { name: /./ }).evaluateAll((l) => l.filter((b) => b.draggable && !b.closest('ul')).map((b) => b.textContent)); check(n.length >= 18, `${n.length} kinds`)
    const was = (await mail(page)).doc.blocks.length
    for (const name of n) { await page.keyboard.press('Escape'); await side(page, 'Blocks').locator('button[draggable=true]', { hasText: name }).first().click(); const s = (await mail(page)).selected; check(s && (await at(page, s).count()), `${name} is on the page`) }
    check((await mail(page)).doc.blocks.length >= was + n.length - 2, 'all added'); for (let i = 0; i < n.length; i++) await page.keyboard.press('Control+z'); equal((await mail(page)).doc.blocks.length, was, 'and taken back')
  })
  await step('3. settings of a block and of the whole email', async () => {
    const b = (await blocksOf(page, 'button'))[0]; await at(page, b.id).click(); const s = settings(page)
    await s.getByLabel('Link', { exact: true }).fill('site.example/shop'); await s.getByLabel('Link', { exact: true }).blur(); await s.getByLabel('Corner radius').first().fill('20'); await s.getByLabel('Corner radius').first().press('Enter'); await s.getByText('Full width', { exact: true }).click()
    const now = (await blocksOf(page, 'button')).find((x) => x.id === b.id).button; equal([now.href, now.radius, now.full], ['https://site.example/shop', 20, true], 'the button')
    await page.keyboard.press('Escape'); await s.getByLabel('Content width').fill('640'); await s.getByLabel('Content width').press('Enter'); await until(async () => Math.round((await canvas(page).boundingBox()).width) === 640, 'wider'); equal((await mail(page)).doc.style.width, 640, 'kept')
    await s.getByLabel('Content width').fill('600'); await s.getByLabel('Content width').press('Enter')
  })
  await step('4. pictures: uploaded, put in the place of another, described', async () => {
    await tab(page, 'Pictures'); await side(page, 'Pictures').getByTestId('upload-input').first().setInputFiles([files['photo.jpg']])
    const sun = async () => (await blocksOf(page, 'image')).filter((b) => b.pic?.w === 640 && b.pic.h === 400); await until(async () => (await sun()).length === 1, 'the photo is in the email')
    equal((await sun())[0].pic.alt, '', 'a file name is never passed off as a description')
    await settings(page).getByLabel(/^Description/).first().fill('A yellow sun on blue'); await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('button', { name: 'Redo' }).click()
    check((await blocksOf(page, 'image')).some((b) => b.pic.alt === 'A yellow sun on blue'), 'described')
    await side(page, 'Pictures').getByRole('button', { name: 'Find photos and graphics' }).click(); const d = page.getByRole('dialog', { name: 'Find elements' }); await d.getByRole('combobox').or(d.getByRole('searchbox')).first().fill('hexagon'); await page.keyboard.press('Enter')
    await d.getByRole('button', { name: 'Add Hexagon', exact: true }).first().click(); await until(async () => !(await sun()).length, 'the graphic took its place'); const now = (await blocksOf(page, 'image')).at(-1); equal([now.pic.alt, now.pic.w === now.pic.h], ['', true], 'without the description of the old picture'); await page.keyboard.press('Escape')
  })
  await step('4. a page of a design as a picture', async () => {
    await page.evaluate(async () => { const m = await window.__mod('/src/stores/library.ts'); await m.createDesign({ title: 'Poster for the fair', categoryId: 'poster', width: 800, height: 1200 }) })
    await tab(page, 'Blocks'); await page.keyboard.press('Escape'); const n = (await blocksOf(page, 'image')).length; await tab(page, 'Designs'); const d = side(page, 'Designs'); await d.getByRole('button', { name: /^Poster for the fair/ }).click(); await d.getByRole('button', { name: 'Page 1' }).click()
    await until(async () => (await blocksOf(page, 'image')).length === n + 1, 'the page is in the email'); const p = (await blocksOf(page, 'image')).at(-1).pic; check(Math.abs(p.h / p.w - 1.5) < 0.01, 'in its own shape')
  })
  await step('5. the brand in the email: colours, fonts and logo', async () => {
    await page.evaluate(async () => { const { useLibrary } = await window.__mod('/src/stores/library.ts'); const m = await window.__mod('/src/stores/library.ts'), k = useLibrary.getState().brandKits[0]; await (m.patchBrandKit)(k.id, { name: 'Bakery', roles: { ...k.roles, accent: ['#0b7a5b'], text: ['#102a43'], background: ['#ffffff'] }, fonts: { ...k.fonts, heading: 'Lora', body: 'Inter' } }) })
    await tab(page, 'Brand'); await side(page, 'Brand').getByRole('button', { name: 'Use this brand in the email' }).click()
    const s = (await mail(page)).doc.style; equal([s.button, s.heading, s.headingFont, s.fontFamily], ['#0b7a5b', '#102a43', 'Lora', 'Inter'], 'applied')
    await page.keyboard.press('Control+z'); check((await mail(page)).doc.style.button !== '#0b7a5b', 'can be undone'); await page.keyboard.press('Control+y')
  })
  await step('6. fields: in a text, in the subject, with a fallback, and one of your own', async () => {
    await page.getByLabel('Subject', { exact: true }).fill('News for '); await page.getByRole('button', { name: 'Insert a field in the subject' }).click(); await page.getByRole('menuitem', { name: /^First name/ }).click(); await until(async () => /first_name/.test((await mail(page)).doc.subject), 'in the subject')
    await tab(page, 'Fields'); await side(page, 'Fields').getByLabel('Name of a new field').fill('Order number'); await side(page, 'Fields').getByRole('button', { name: 'Add', exact: true }).click(); check((await mail(page)).doc.fields.some((f) => f.key === 'order_number'), 'made')
    const t = (await blocksOf(page, 'text'))[0]; await at(page, t.id).locator('[data-text]').click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Number '); await side(page, 'Fields').getByRole('button', { name: 'Insert Order number' }).click(); await page.getByRole('button', { name: 'Done' }).click()
    check(JSON.stringify((await blocksOf(page, 'text'))[0].text).includes('{{order_number}}'), 'in the text'); await tab(page, 'Check'); await side(page, 'Check').getByText(/Order number/).first().waitFor()
  })
  await step('6. people from a spreadsheet', async () => {
    await saved(page); const other = await page.context().newPage(); await blank(other); await typeCells(other, 'A1', [['First name', 'Surname', 'Email', 'Order number'], ['Maya', 'Cruz', 'maya@home.example', 'A-17'], ['Leo', 'Tan', 'leo@home.example', 'B-22']]); await savedSheet(other); await other.close()
    await tab(page, 'Fields'); await side(page, 'Fields').getByRole('button', { name: 'Choose a spreadsheet' }).click(); const d = page.getByRole('dialog', { name: 'People from a spreadsheet' }); await until(async () => (await d.getByLabel('Spreadsheet').locator('option').count()) > 1, 'the spreadsheet is known here')
    await d.getByLabel('Spreadsheet').selectOption({ index: 1 }); await d.getByText('2 people found').waitFor(); equal(await d.getByRole('combobox', { name: 'Last name' }).inputValue(), 'Surname', 'guessed'); equal(await d.getByRole('combobox', { name: 'Order number' }).inputValue(), 'Order number', 'my own field too'); await d.getByRole('button', { name: 'Use this list' }).click()
  })
  await step('7. preview for a real person, on a computer and a phone, as HTML and as text', async () => {
    await page.getByRole('button', { name: 'Preview', exact: true }).click(); const d = page.getByRole('dialog', { name: 'Preview' }), subject = d.getByTestId('preview-subject'); await d.getByRole('button', { name: 'Next person' }).click(); equal(await subject.textContent(), 'News for Maya', 'filled in')
    const frame = d.frameLocator('iframe'); await frame.getByText('Number A-17').waitFor(); await frame.locator('img').first().waitFor()
    await d.getByLabel('Screen').selectOption('phone'); await until(() => d.locator('iframe').evaluate((f) => f.clientWidth === 375 && f.contentDocument.documentElement.scrollWidth <= 375), 'fits a phone'); await d.getByLabel('Screen').selectOption('tablet'); await until(() => d.locator('iframe').evaluate((f) => f.clientWidth === 768), 'a tablet')
    await d.getByRole('button', { name: 'HTML' }).or(d.getByRole('radio', { name: 'HTML' })).first().click(); await until(async () => /<!doctype html/i.test(await d.getByLabel('HTML of the email').textContent()), 'the source'); await d.getByRole('button', { name: 'Plain text' }).or(d.getByRole('radio', { name: 'Plain text' })).first().click(); check(/Spring has come/i.test(await d.getByLabel('Plain text of the email').textContent()), 'the words'); await page.keyboard.press('Escape')
  })
  await step('8. saved by itself, and all there after closing and opening', async () => {
    await saved(page); const was = await mail(page); await page.reload(); await ready(page); equal(sorted((await mail(page)).doc), sorted(was.doc), 'the same email')
    await page.getByLabel('Subject', { exact: true }).fill('Typed just before leaving {{first_name}}'); await page.goto(`${BASE}/emails`); await page.goto(`${BASE}/email/${id}`); await ready(page); equal((await mail(page)).doc.subject, 'Typed just before leaving {{first_name}}', 'nothing is lost')
    await page.goto(`${BASE}/emails`); await page.getByRole('link', { name: /Weekly briefing/ }).or(page.getByText('Weekly briefing')).first().waitFor(); await page.goto(`${BASE}/email/${id}`); await ready(page)
  })
  await step('9. the HTML file', async () => {
    const f = await save(page, 'HTML file', (d) => d.getByLabel('Write the fields for').selectOption('mailchimp')); check(/\.html$/.test(f.name), f.name); html = f.data.toString()
    check(html.includes('*|FNAME|*') || html.includes('*|IF:FNAME|*'), 'fields the way Mailchimp reads them'); check(!/<script|javascript:|\son\w+=|{{/i.test(html), 'no scripts and no fields left'); check(!/display:\s*(flex|grid)|position:/i.test(html.replace(/<style[\s\S]*?<\/style>/g, '')), 'nothing mailboxes do not know')
  })
  await step('10, 11. the package: page, pictures, text and notes', async () => {
    const f = await save(page, 'Complete package'); zip = unzipSync(new Uint8Array(f.data)); const names = Object.keys(zip); html = strFromU8(zip['index.html'])
    check(names.includes('email.txt') && names.includes('readme.txt'), names.join()); const used = [...new Set([...html.matchAll(/(?:src|background)="(images\/[^"]+)"/g)].map((m) => decodeURIComponent(m[1])))]; check(used.length >= 3, 'pictures are used')
    equal(used.filter((n) => !zip[n]), [], 'every picture is in the package'); equal(names.filter((n) => n.startsWith('images/') && !used.includes(n)), [], 'and nothing else'); check(names.filter((n) => n.startsWith('images/')).every((n) => /\.(png|jpg|gif)$/.test(n)), 'in kinds every mailbox shows')
    check(names.every((n) => zip[n].length < 1_000_000), 'small enough'); check(!/<img(?![^>]*\balt=)/i.test(html), 'every picture has a description or is marked as decoration'); check(html.includes('{{first_name'), 'fields as written')
  })
  await step('12. what was downloaded works at every width, without scripts', async () => {
    const whole = html.replace(/(src|background)="(images\/[^"]+)"/g, (_, a, n) => `${a}="data:image/${n.endsWith('png') ? 'png' : n.endsWith('gif') ? 'gif' : 'jpeg'};base64,${Buffer.from(zip[decodeURIComponent(n)]).toString('base64')}"`)
    for (const w of [320, 375, 768, 1200]) { const { p, close } = await view(page, whole, w); const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, bad: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length, cols: new Set([...document.querySelectorAll('.stack, .col, [class*=col]')].map((e) => Math.round(e.getBoundingClientRect().left))).size })); await close(); check(r.over <= 0 && !r.bad, `${w}: ${JSON.stringify(r)}`) }
  })
  await step('a test message, and one email for every person', async () => {
    const e = (await save(page, 'Test message')).data.toString(); check(/^X-Unsent: 1/m.test(e) && /^Content-Type: multipart\/related/m.test(e) && /Content-ID: <picture1@email>/.test(e), 'a message mail programs open')
    const z = unzipSync(new Uint8Array((await save(page, 'One email per person')).data)), names = Object.keys(z).filter((n) => n.endsWith('.html')); equal(names, ['emails/0001 Maya Cruz.html', 'emails/0002 Leo Tan.html'], 'two people'); check(strFromU8(z[names[1]]).includes('B-22') && !strFromU8(z[names[1]]).includes('A-17'), 'each their own')
  })
  await step('the dashboard: rename, copy, folder, star, trash and back', async () => {
    await page.goto(`${BASE}/emails`); const card = (t) => page.locator('[data-design-card], li, article').filter({ hasText: t }).last(); await card('Weekly briefing').waitFor()
    const menu = async (t, item) => { await page.getByRole('button', { name: new RegExp(`^More for .*${t}`) }).first().click(); await page.getByRole('menuitem', { name: item }).first().click() }
    await menu('Weekly briefing', /^Rename/); await page.getByRole('dialog').getByRole('textbox').fill('March news'); await page.getByRole('dialog').getByRole('button', { name: /Rename|Save/ }).click(); await page.getByText('March news').first().waitFor()
    await menu('March news', /^(Duplicate|Make a copy)/); await page.getByText(/March news.*copy|Copy of March news/i).first().waitFor(); await menu('March news', /trash|Delete/i)
    await page.getByRole('button', { name: 'Trash', exact: true }).click(); await page.getByText(/March news/).first().waitFor(); await page.getByRole('button', { name: /^Restore/ }).or(page.getByRole('button', { name: /(Options|More|Actions).*March news/ })).first().click(); if (await page.getByRole('menuitem', { name: 'Restore' }).count()) await page.getByRole('menuitem', { name: 'Restore' }).click()
    await page.getByRole('button', { name: 'Recent', exact: true }).click(); await until(async () => (await page.getByText(/March news/).count()) >= 2, 'both are back')
  })
}
