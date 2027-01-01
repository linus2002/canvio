import { BASE, check, equal, ready, saved, state, until } from '../helpers.mjs'

/* Ready-made interactive projects: found, tried out without making anything, and then used and published as one's own. */
export default async function ({ page }, step) {
  const shelf = page.getByRole('region', { name: 'Templates' }), show = page.getByRole('dialog', { name: 'Preview' }), host = show.getByTestId('player')
  const names = () => shelf.getByRole('listitem').count(), card = (name) => shelf.getByRole('button', { name: new RegExp(`^Use the template ${name}`) })
  const at = () => host.evaluate((h) => h.player.state().at), press = (name) => host.getByRole('button', { name, exact: true }).first().click()
  const shot = (n) => (process.env.E2E_SHOTS ? page.screenshot({ path: `${process.env.E2E_SHOTS}/play-templates-${n}.png` }) : undefined)
  const designs = () => page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.length)

  await step('every kind has a template, with a picture of its first page', async () => {
    await page.goto(`${BASE}/interactive`)
    await until(async () => (await names()) === 13, 'thirteen templates')
    const kinds = (await shelf.getByLabel('Kind of template').locator('option').allTextContents()).slice(2)
    equal(kinds.length, 13, 'kinds')
    for (const kind of kinds) { await shelf.getByLabel('Kind of template').selectOption(kind); check((await names()) >= 1, `something in ${kind}`) }
    await shelf.getByLabel('Kind of template').selectOption('')
    await shelf.scrollIntoViewIfNeeded()
    await until(() => shelf.locator('img').count().then((n) => n >= 4), 'pictures')
    await shot('shelf')
  })

  await step('search finds them by what they are about, and says so when nothing fits', async () => {
    const find = shelf.getByPlaceholder('Search templates')
    await find.fill('solar')
    await until(async () => (await names()) === 1, 'one found')
    await card('Solar system quiz').waitFor()
    await find.fill('zzzz')
    await shelf.getByText('No template matches').waitFor()
    await find.fill('')
  })

  await step('a heart keeps one, also after a reload', async () => {
    await shelf.getByLabel('Kind of template').selectOption('saved')
    await shelf.getByText('No favorites yet').waitFor()
    await shelf.getByLabel('Kind of template').selectOption('')
    await shelf.getByRole('listitem').filter({ hasText: 'Find your coffee' }).getByRole('button', { name: 'Save Find your coffee' }).click()
    await page.waitForTimeout(500)
    await page.reload()
    await until(async () => (await names()) === 13, 'the shelf')
    await shelf.getByLabel('Kind of template').selectOption('saved')
    await until(async () => (await names()) === 1, 'one favorite')
    await card('Find your coffee').waitFor()
    await shelf.getByLabel('Kind of template').selectOption('')
  })

  await step('trying one works like the real thing and makes no project', async () => {
    const before = await designs()
    await shelf.getByRole('button', { name: 'Try Find your coffee' }).click()
    await host.getByRole('region').waitFor({ timeout: 30000 })
    equal(await show.getByRole('button', { name: 'Publish' }).count(), 0, 'nothing to publish yet')
    await press('Find out')
    await until(async () => (await at()) === 1, 'the first question')
    await press('Running')
    await host.getByRole('button', { name: 'A snack', exact: true }).waitFor()
    equal(await host.getByRole('button', { name: 'Cake', exact: true }).count(), 0, 'the other path stays closed')
    await shot('try')
    await show.getByRole('button', { name: 'Close preview' }).click()
    equal(await designs(), before, 'projects')
  })

  await step('a tried template becomes a project that can be changed and is still there later', async () => {
    await shelf.getByRole('button', { name: 'Try Festival guide' }).click()
    await host.getByRole('region').waitFor({ timeout: 30000 })
    await show.getByRole('button', { name: /^Use/ }).click()
    await page.waitForURL(/\/design\//)
    await ready(page, 30000)
    const s = await state(page)
    equal([s.title, s.pages.filter((p) => p.popup).length], ['Festival guide', 4], 'name and popups')
    await page.evaluate(() => { const ed = window.__editor, o = ed.canvas.getObjects().find((x) => x.text?.startsWith('Lakeside')); o.set('text', 'Riverside\nweekend'); ed.touch() })
    await saved(page)
    await page.reload()
    await ready(page, 30000)
    check((await state(page)).pages[0].objects.some((o) => o.text?.startsWith('Riverside')), 'the new words')
    await page.getByRole('banner').getByRole('button', { name: 'Preview' }).first().click()
    await host.getByRole('region').waitFor({ timeout: 30000 })
    await press('Find your way')
    await until(async () => (await at()) === 2, 'the map')
    await press('Food')
    const box = host.getByRole('dialog', { name: 'Food' })
    await box.waitFor()
    check((await box.evaluate((d) => [d.textContent, ...[...d.querySelectorAll('[alt],[aria-label]')].map((x) => x.getAttribute('alt') ?? x.getAttribute('aria-label'))].join(' '))).includes('Twelve kitchens'), 'its words can be read out')
    await shot('popup')
    await show.getByRole('button', { name: 'Close preview' }).click()
  })

  await step('a quiz template can be answered to the end and counts the points', async () => {
    await page.goto(`${BASE}/interactive`)
    await card('Maths check').click()
    await page.waitForURL(/\/design\//)
    await ready(page, 30000)
    await page.getByRole('banner').getByRole('button', { name: 'Preview' }).first().click()
    await host.getByRole('region').waitFor({ timeout: 30000 })
    const say = (t) => host.locator('.q').getByText(t), next = async () => { const n = await at(); await press('Next page'); await until(async () => (await at()) === n + 1, 'the next page') }
    const sort = async (...names) => { for (const [i, name] of names.entries()) for (let n = 0; n < 5; n++) {
      const now = (await host.getByRole('listitem').allInnerTexts()).map((t) => t.trim().split(/\s/)[0]).indexOf(name)
      if (now === i) break
      await host.getByRole('button', { name: `Move ${name} up`, exact: true }).click()
    } }
    // The questions come in another order for everybody.
    const answers = [
      ['A coat costs', () => host.locator('.q input:visible').fill('60')], ['Which one is the largest', () => host.getByRole('radio', { name: '3/4' }).check()], ['Put these in order', () => sort('-3', '0.25', '1/2', '2')],
      ['A train leaves', () => host.locator('.q input:visible').fill('84')], ['four equal sides', async () => { await host.getByRole('checkbox', { name: 'A square' }).check(); await host.getByRole('checkbox', { name: 'A rhombus' }).check() }],
    ]
    await press('Start the clock')
    await until(async () => (await at()) === 1, 'the first question')
    for (let done = 0; done < 5; done++) {
      let mine
      await until(async () => { for (const a of answers) if (await say(a[0]).isVisible().catch(() => false)) mine = a; return !!mine }, 'a question')
      await mine[1]()
      equal(await say('That is right.').count(), 0, 'nothing is given away before the end')
      await next()
      await page.waitForTimeout(700)
    }
    await press('Hand it in')
    await host.locator('.q').getByText('80%').waitFor()
    await host.locator('.q').getByText('You passed. Well done.').waitFor()
    await shot('result')
  })
}
