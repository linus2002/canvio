import { BASE, check, equal, until } from '../helpers.mjs'
import { ask, bell, inTurn } from '../people.mjs'
import { agree, choose, connect, kept, maker, okay, postId, reaches, sent, stored, write } from '../social.mjs'

const shot = (page, name) => process.env.E2E_SHOTS && page.screenshot({ path: `${process.env.E2E_SHOTS}/team-${name}.png`, fullPage: true })

/** A team where an editor writes, two people approve one after the other, and only then a post goes out. */
export default async function (_, step) {
  let olga, ed, team, post
  const mark = Date.now().toString(36), text = `Team news ${mark}`
  try {
    await step('an owner and an editor share a team', async () => {
      olga = await maker('Olga Berg'); ed = await maker('Ed Moss')
      const t = await ask(olga.page, 'POST', '/teams', { name: `Bakery ${mark}` }); okay(t, 'team')
      team = t.body.id
      okay(await ask(olga.page, 'POST', `/teams/${team}/invitations`, { to: `@${ed.username}`, role: 'editor' }), 'invitation')
      const box = await bell(ed.page)
      await box.getByRole('button', { name: 'Accept' }).click()
      await ed.page.getByRole('button', { name: 'Switch workspace' }).filter({ hasText: `Bakery ${mark}` }).waitFor()
      await olga.page.reload()
      await olga.page.getByRole('button', { name: 'Switch workspace' }).click()
      await olga.page.getByRole('menuitem', { name: `Bakery ${mark}` }).click()
      // Leaving the page at once keeps the choice, and a second tab with another choice does not change it.
      await olga.page.reload()
      const mine = olga.page.getByRole('button', { name: 'Switch workspace' })
      await mine.filter({ hasText: `Bakery ${mark}` }).waitFor()
      const tab = await olga.page.context().newPage(); await tab.goto(BASE)
      await tab.getByRole('button', { name: 'Switch workspace' }).click(); await tab.getByRole('menuitem', { name: /^Personal/ }).click()
      await tab.getByRole('button', { name: 'Switch workspace' }).filter({ hasText: 'Personal' }).waitFor(); await tab.waitForTimeout(500); await tab.close()
      await olga.page.reload(); await mine.filter({ hasText: `Bakery ${mark}` }).waitFor()
    })
    await step('the owner connects the account and sets two approval steps', async () => {
      const { page } = olga
      await connect(page, 'X')
      await page.getByRole('link', { name: 'Settings', exact: true }).last().click()
      for (const [i, n, who] of [[0, 'Wording', 'Olga Berg'], [1, 'Final check', 'Olga Berg']]) {
        await page.getByRole('button', { name: 'Add a step' }).click()
        await page.getByLabel(`Name of step ${i + 1}`).fill(n)
        await page.getByRole('listitem').filter({ has: page.getByLabel(`Name of step ${i + 1}`) }).getByRole('checkbox', { name: who }).check()
      }
      await page.getByRole('button', { name: 'Save steps' }).click()
      await until(async () => (await ask(page, 'GET', `/social?team=${team}`)).body.settings.stages.length === 2, 'two steps')
      await shot(page, 'settings')
    })
    await step('the editor sees the account of the team but cannot manage it', async () => {
      const { page } = ed
      await page.goto(`${BASE}/social/accounts`)
      const row = page.locator('[data-account="x"]')
      await row.waitFor()
      check(await page.getByRole('button', { name: 'Connect X', exact: true }).isDisabled(), 'no connecting')
      const id = (await ask(page, 'GET', `/social?team=${team}`)).body.accounts[0].id
      for (const [m, p, b] of [['DELETE', `/social/accounts/${id}`], ['POST', '/social/connect/x', { team }], ['PATCH', '/social/settings', { team, stages: [] }]]) { const r = await ask(page, m, p, b); equal(r.status, 403, `${m} ${p}`) }
    })
    await step('the editor writes, and can only send it for review', async () => {
      const { page } = ed
      await page.goto(`${BASE}/social/new`)
      await write(page, text)
      if (!(await page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('checkbox', { checked: true }).count())) await choose(page, 'X', 'Bakery')
      await kept(page)
      post = postId(page)
      equal(await page.getByRole('button', { name: 'Publish now' }).count(), 0, 'no button to publish')
      equal((await ask(page, 'POST', `/social/posts/${post}/publish`)).status, 403, 'nor by asking the server')
      await page.getByRole('button', { name: 'Send for review' }).click()
      await until(async () => (await stored(page, post)).review === 'pending', 'it is in review')
    })
    await step('the reviewer is told, comments and asks for changes', async () => {
      const { page } = olga
      await (await bell(page)).getByText(/asks you to approve/).first().click()
      await page.waitForURL(new RegExp(`/social/post/${post}`))
      await page.getByLabel('Write a comment').fill(`Nice one, @${ed.username}`); await page.getByRole('button', { name: 'Comment', exact: true }).click()
      await page.getByText(`Nice one, @${ed.username}`).waitFor()
      check(await page.getByRole('button', { name: 'Ask for changes' }).isDisabled(), 'a reason is needed')
      await page.getByLabel('Your note').fill('Please say when we open')
      await shot(page, 'review')
      await page.getByRole('button', { name: 'Ask for changes' }).click()
      await until(async () => (await stored(page, post)).review === 'changes', 'changes asked for')
    })
    await step('the editor reads why without a refresh, changes it and asks again', async () => {
      const { page } = ed
      await page.getByText('Please say when we open').first().waitFor()
      await page.getByLabel('Text of the post').fill(`${text}. We open at seven.`); await kept(page)
      await page.getByRole('button', { name: 'Send for review' }).click()
      await until(async () => (await stored(page, post)).review === 'pending', 'in review again')
      await (await bell(page)).getByText(/changes|mentioned/i).first().waitFor(); await page.keyboard.press('Escape')
    })
    await step('both steps have to approve, then it goes out', async () => {
      const { page } = olga
      await page.getByRole('button', { name: 'Approve', exact: true }).click()
      await until(async () => (await stored(page, post)).stage === 1, 'the first step is done')
      equal((await stored(page, post)).review, 'pending', 'one is not enough')
      await page.getByRole('button', { name: 'Approve', exact: true }).click()
      await until(async () => (await stored(page, post)).review === 'approved', 'approved')
      await page.getByRole('button', { name: 'Publish now' }).click(); await agree(page, 'Publish now')
      await reaches(page, 'published', 30000, post)
      equal((await sent(`${text}. We open at seven.`, 'x')).length, 1, 'X has the approved text')
      await ed.page.locator('[data-target="x"][data-status="published"]').waitFor()
    })
    await step('changing an approved post asks for approval again', async () => {
      const r = await ask(olga.page, 'POST', '/social/posts', { team, text: `Second ${mark}`, targets: (await stored(olga.page, post)).targets.map((t) => ({ accountId: t.accountId, format: t.format })) }); okay(r, 'post')
      const id = r.body.id, go = async (action, extra) => okay(await ask(olga.page, 'POST', `/social/posts/${id}/review`, { action, ...extra }), action)
      await go('ask'); await go('approve'); await go('approve')
      equal((await stored(olga.page, id)).review, 'approved', 'approved')
      okay(await ask(olga.page, 'PATCH', `/social/posts/${id}`, { text: `Something else ${mark}` }), 'change')
      check((await stored(olga.page, id)).review !== 'approved', 'the approval is gone')
      equal((await ask(olga.page, 'POST', `/social/posts/${id}/publish`)).status < 300, false, 'and it cannot go out')
    })
    await step('a rejection reaches the writer', async () => {
      const { page } = ed
      await page.goto(`${BASE}/social/new`); await write(page, `Third ${mark}`)
      if (!(await page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('checkbox', { checked: true }).count())) await choose(page, 'X', 'Bakery')
      await kept(page)
      const id = postId(page)
      await page.getByRole('button', { name: 'Send for review' }).click()
      await until(async () => (await stored(page, id)).review === 'pending', 'in review')
      await olga.page.goto(`${BASE}/social/post/${id}`)
      await olga.page.getByLabel('Your note').fill('Not this month'); await olga.page.getByRole('button', { name: 'Reject' }).click()
      await page.getByText('Not this month').first().waitFor()
      equal((await stored(page, id)).review, 'rejected', 'rejected')
    })
    await step('someone outside the team sees none of it', async () => {
      const x = await maker('Xan Hale')
      try {
        for (const p of [`/social?team=${team}`, `/social/posts?team=${team}`, `/social/posts/${post}`, `/social/numbers?team=${team}&from=0&to=${Date.now()}`]) { const r = await ask(x.page, 'GET', p); check([403, 404].includes(r.status) && !JSON.stringify(r.body).includes(mark), `${p} answered ${r.status}`) }
        equal((await ask(x.page, 'GET', '/social/posts')).body.posts.length, 0, 'their own list is empty')
      } finally { await x.close() }
    })
    await inTurn([olga, ed])
  } catch (e) { for (const [n, p] of Object.entries({ olga, ed })) if (p) await shot(p.page, `stop-${n}`); throw e } finally { await olga?.close(); await ed?.close() }
}
