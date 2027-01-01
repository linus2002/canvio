import { BASE, check, equal, media, until, upload } from '../helpers.mjs'
import { PASSWORD, ask, bell, inTurn, person } from '../people.mjs'

export default async function (_, step) {
  let ana, ben, team, project
  const pick = async (page, name) => { await page.getByRole('button', { name: 'Switch workspace' }).click(); await page.getByRole('menuitem', { name, exact: true }).click() }
  try {
    await step('two people create accounts', async () => { [ana, ben] = await Promise.all([person('Ana Reyes', { form: true }), person('Ben Cruz', { form: true })]) })
    await step('sign out, a wrong password, and sign in again', async () => {
      await ben.page.goto(`${BASE}/account`)
      await ben.page.getByRole('button', { name: 'Sign out', exact: true }).click()
      await ben.page.goto(`${BASE}/signin`)
      await ben.page.getByLabel('Email address or username').fill(ben.email)
      await ben.page.getByLabel('Password').fill('not the password')
      await ben.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await ben.page.getByRole('alert').waitFor()
      await ben.page.getByLabel('Password').fill(PASSWORD)
      await ben.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await ben.page.getByRole('button', { name: 'Switch workspace' }).waitFor()
    })
    await step('create a team', async () => {
      await ana.page.getByRole('button', { name: 'Switch workspace' }).click()
      await ana.page.getByRole('menuitem', { name: 'Create a team' }).click()
      await ana.page.getByLabel('Team name').fill('Studio North')
      await ana.page.getByRole('button', { name: 'Create team' }).click()
      await ana.page.waitForURL(/\/team\/[^/]+\/members/)
      team = ana.page.url().match(/team\/([^/]+)/)[1]
    })
    await step('invite someone, who accepts from the notification', async () => {
      await ana.page.getByRole('button', { name: 'Invite people' }).click()
      await ana.page.getByLabel('Username or email address').fill(`@${ben.username}`)
      await ana.page.getByLabel('Role', { exact: true }).selectOption('viewer')
      await ana.page.getByRole('dialog').getByRole('button', { name: 'Invite', exact: true }).click()
      await ana.page.getByRole('button', { name: 'Done' }).click()
      await until(async () => (await ben.page.getByRole('button', { name: /^Notifications, 1 unread/ }).count()) > 0, 'Ben is told')
      const box = await bell(ben.page)
      await box.getByText('invited you to Studio North').waitFor()
      await box.getByRole('button', { name: 'Accept' }).click()
      await ben.page.getByRole('button', { name: 'Switch workspace' }).filter({ hasText: 'Studio North' }).waitFor()
      await ana.page.locator('li', { hasText: 'Ben Cruz' }).getByLabel('Role of Ben Cruz').waitFor()
    })
    await step('new work in the team belongs to the team', async () => {
      await ana.page.getByRole('link', { name: 'Home', exact: true }).click()
      await ana.page.getByRole('button', { name: 'Create a design' }).first().click()
      await ana.page.getByRole('dialog').getByRole('button', { name: /^Poster/ }).first().click()
      await ana.page.waitForURL(/\/design\//)
      project = ana.page.url().split('/').pop()
      await until(async () => (await ask(ben.page, 'GET', `/projects/${project}`)).status === 200, 'the team can open it')
      await ben.page.locator(`a[href*="${project}"]`).first().waitFor()
    })
    await step('a viewer cannot change anything, also not by asking the server', async () => {
      equal(await ben.page.getByRole('button', { name: 'Create a design' }).count(), 0, 'no create button')
      await ben.page.goto(`${BASE}/design/${project}`)
      await ben.page.getByText('view only').waitFor()
      equal([await ben.page.getByRole('navigation', { name: 'Tools' }).count(), await ben.page.getByLabel('Add a comment').count()], [0, 0], 'no tools, no comment box')
      const tries = [['PATCH', `/projects/${project}`, { title: 'Mine' }], ['DELETE', `/projects/${project}`], ['POST', `/projects/${project}/links`, { level: 'edit' }], ['POST', `/projects/${project}/people`, { to: ben.username, level: 'edit' }], ['POST', `/projects/${project}/comments`, { text: 'hi' }], ['PATCH', `/teams/${team}/members/${(await ask(ben.page, 'GET', '/session')).body.user.id}`, { role: 'admin' }], ['POST', `/teams/${team}/delete`, { name: 'Studio North' }], ['GET', `/teams/${team}/audit`]]
      for (const [m, p, b] of tries) { const r = await ask(ben.page, m, p, b); check(r.status === 403, `${m} ${p} answered ${r.status}`) }
    })
    await step('a new role takes effect at once', async () => {
      await ana.page.goto(`${BASE}/team/${team}/members`)
      await ana.page.getByLabel('Role of Ben Cruz').selectOption('commenter')
      await ben.page.getByText('you can comment').waitFor()
      await ben.page.getByLabel('Add a comment').waitFor()
      await ana.page.getByLabel('Role of Ben Cruz').selectOption('editor')
      await ben.page.getByRole('navigation', { name: 'Tools' }).waitFor()
    })
    await step('team files, and personal files that stay personal', async () => {
      const f = await media(ben.page)
      await ben.page.goto(`${BASE}/library`)
      await upload(ben.page, [f['photo.png']])
      await until(async () => ((await ask(ana.page, 'GET', `/teams/${team}/library`)).body.assets ?? []).some((a) => a.name === 'photo.png'), 'the file is in the team')
      await ana.page.goto(`${BASE}/library`)
      await ana.page.getByText('photo.png').first().waitFor()
      await pick(ben.page, 'Personal')
      await ben.page.goto(`${BASE}/library`)
      equal(await ben.page.getByText('photo.png').count(), 0, 'not in the personal library')
      await upload(ben.page, [{ ...f['photo.png'], name: 'private.png' }])
      await ben.page.getByText('private.png').first().waitFor()
      check(!((await ask(ana.page, 'GET', `/teams/${team}/library`)).body.assets ?? []).some((a) => a.name === 'private.png'), 'the personal file reached the team')
    })
    await step('activity of the team', async () => {
      await ana.page.goto(`${BASE}/team/${team}/activity`)
      for (const t of ['joined Studio North', 'created "', 'added the file "photo.png"', 'made Ben Cruz editor']) await ana.page.getByText(t).first().waitFor()
    })
    await step('a profile change shows for others', async () => {
      await ben.page.goto(`${BASE}/account`)
      await ben.page.getByLabel('Full name').fill('Ben C. Cruz')
      await ben.page.getByRole('button', { name: /^Save/ }).first().click()
      await ana.page.goto(`${BASE}/team/${team}/members`)
      await ana.page.locator('li', { hasText: 'Ben C. Cruz' }).waitFor()
    })
    await step('someone who is removed loses access everywhere', async () => {
      await ben.page.goto(`${BASE}/design/${project}`)
      await ben.page.getByRole('navigation', { name: 'Tools' }).waitFor()
      await ana.page.locator('li', { hasText: 'Ben C. Cruz' }).getByRole('button', { name: 'Remove' }).click()
      await ana.page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
      await ben.page.getByText('You cannot open this design').waitFor()
      equal([(await ask(ben.page, 'GET', `/projects/${project}`)).status, (await ask(ben.page, 'GET', `/projects/${project}/content`)).status, (await ask(ben.page, 'GET', `/teams/${team}`)).status], [404, 404, 404], 'the server answers nothing')
    })
    await inTurn([ana, ben])
  } finally { await Promise.all([ana?.close(), ben?.close()]) }
}
