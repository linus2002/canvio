import { BASE, equal, ready, until } from '../helpers.mjs'
import { ask, bell, inTurn, live, person } from '../people.mjs'

/* An interactive project that somebody has to approve before it goes out. */
export default async function (_, step) {
  let ana, ben, id, url
  const review = (p) => p.getByRole('dialog', { name: 'Review' }), state = async () => (await ask(ana.page, 'GET', `/projects/${id}/review`)).body.state
  const chip = (p, name) => p.getByRole('button', { name: `Review: ${name}` })
  const shot = (p, n) => (process.env.E2E_SHOTS ? p.screenshot({ path: `${process.env.E2E_SHOTS}/play-review-${n}.png` }) : undefined)
  try {
    await step('a template is put online, and Ben may comment on it', async () => {
      [ana, ben] = await Promise.all([person('Ana Lim'), person('Ben Ong')]); const p = ana.page
      await p.goto(`${BASE}/interactive`); await p.getByRole('region', { name: 'Templates' }).getByRole('button', { name: /^Use the template Product tour/ }).click(); await p.waitForURL(/\/design\//); await ready(p, 30000); id = p.url().split('/').pop().split('?')[0]; url = `${BASE}/design/${id}`
      await p.getByRole('button', { name: 'Share', exact: true }).click(); const d = p.getByRole('dialog'); await d.getByRole('button', { name: 'Put online and share' }).click()
      await d.getByLabel('Username or email').fill(ben.username); await d.getByLabel('Access for this person').selectOption('comment'); await d.getByRole('button', { name: 'Add', exact: true }).click(); await d.getByText('Ben Ong').first().waitFor(); await p.keyboard.press('Escape'); await live(p)
      equal(await chip(p, 'Not reviewed').count(), 0, 'nothing about reviews in the bar before somebody asks')
    })
    await step('Ana asks for a review from the Publish window', async () => {
      const p = ana.page; await p.getByRole('banner').getByRole('button', { name: 'Publish' }).click(); const d = p.getByRole('dialog', { name: 'Publish' }); await d.getByText('Not reviewed').waitFor(); await shot(p, 'publish'); await d.getByRole('button', { name: 'Ask someone to look first' }).click()
      await review(p).getByLabel('Message').fill('Is the tour clear?'); await review(p).getByRole('button', { name: 'Send for review' }).click(); await review(p).getByTestId('review-state').getByText('Waiting for review').waitFor(); await p.keyboard.press('Escape'); await chip(p, 'Waiting for review').waitFor()
    })
    await step('Ben is told, looks, and approves', async () => {
      const p = ben.page; await p.goto(BASE); await (await bell(p)).getByText(/Ana Lim.*review/).first().click(); await p.waitForURL(url)
      // He tries the real thing, not pictures of it.
      await p.getByRole('button', { name: 'Try it' }).click(); const d = p.getByRole('dialog', { name: 'Preview' }), at = () => d.getByTestId('player').evaluate((el) => el.player.state().at); await d.getByTestId('player').waitFor(); const from = await at()
      equal(await d.getByRole('button', { name: /^Use/ }).count(), 0, 'nothing to use, he is only looking'); await d.getByRole('button', { name: /Take the tour/ }).click(); await until(async () => (await at()) !== from, 'the next page opens'); await shot(p, 'try'); await d.getByRole('button', { name: 'Close preview' }).click()
      await chip(p, 'Waiting for review').click(); await review(p).getByText('Is the tour clear?').waitFor(); await p.waitForTimeout(1200); await shot(p, 'decide'); await review(p).getByLabel('Your note').fill('Very clear'); await review(p).getByRole('button', { name: 'Approve' }).click()
      await review(p).getByTestId('review-state').getByText('Approved').waitFor(); await p.keyboard.press('Escape'); await chip(ana.page, 'Approved').waitFor()
    })
    await step('looking at it again leaves the approval, and a change takes it back', async () => {
      const p = ana.page; await p.reload(); await ready(p, 30000); await live(p); await p.waitForTimeout(2500); equal(await state(), 'approved', 'after opening')
      await p.evaluate(() => { const ed = window.__editor, o = ed.canvas.getObjects().find((x) => x.text?.startsWith('Small')); o.set('text', 'Big enough\nto stay home'); ed.touch() })
      await chip(p, 'Changed after approval').waitFor(); await chip(ben.page, 'Changed after approval').waitFor(); equal(await state(), 'outdated', 'after a change')
      await p.goto(`${BASE}/interactive`); await p.locator('article').getByText('Changed after approval').waitFor()
    })
    await inTurn([ana, ben])
  } finally { for (const x of [ana, ben]) await x?.close() }
}
