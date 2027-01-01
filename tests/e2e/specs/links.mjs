import { BASE, check, equal, ready, until } from '../helpers.mjs'
import { ask, inTurn, person } from '../people.mjs'

const make = (page, kind, extra = {}) => page.evaluate(async ([kind, extra]) => {
  const l = await window.__mod('/src/stores/library.ts'), d = await l.createDesign({ title: `A ${kind}`, kind, categoryId: 'custom', width: 1000, height: 800, ...extra })
  await (await window.__mod('/src/features/online/projects.ts')).putOnline(d.id)
  return d.id
}, [kind, extra])
const type = async (page, text) => { await page.getByRole('textbox', { name: 'Document text' }).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(text) }

export default async function ({ page: guest, errors }, step) {
  let ana, ben, id, doc, view
  try {
    await step('accounts and projects', async () => {
      [ana, ben] = await Promise.all([person('Ana Sy'), person('Ben Uy')])
      id = await make(ana.page, 'design')
      await ana.page.goto(`${BASE}/design/${id}`); await ready(ana.page)
    })
    await step('a link that only shows the project, for someone without an account', async () => {
      await ana.page.getByRole('button', { name: 'Share' }).click()
      const d = ana.page.getByRole('dialog')
      await d.getByRole('button', { name: 'Create link' }).click()
      view = await d.getByLabel('view link', { exact: true }).inputValue()
      await guest.goto(view)
      await guest.getByText('view only').waitFor()
      equal([await guest.getByRole('navigation', { name: 'Tools' }).count(), await guest.getByLabel('Add a comment').count()], [0, 0], 'nothing to change')
      await guest.getByRole('img', { name: 'A design, page 1' }).waitFor()
      await ana.page.keyboard.press('Escape')
    })
    await step('the guest sees changes as they happen', async () => {
      const pixel = () => guest.evaluate(() => { const c = document.querySelector('canvas[role=img]'); return c?.width ? [...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data].slice(0, 3).join() : '' })
      await until(async () => (await pixel()) === '255,255,255', 'the empty page')
      await ana.page.evaluate(async () => { const { insert } = await window.__mod('/src/editor/elements/insert.ts'); await insert({ type: 'shape', id: 'square' }, { x: 500, y: 400 }); window.__editor.setFill({ type: 'color', color: '#cc2200' }) })
      await until(async () => (await pixel()) === '204,34,0', 'the new square')
    })
    await step('a guest gets nowhere without the link', async () => {
      const r = await guest.evaluate(async (i) => Promise.all([`/projects/${i}`, `/projects/${i}/content`, `/projects/${i}/comments`, `/projects/${i}/assets`].map(async (p) => (await fetch(`/api/workspace${p}`)).status)), id)
      check(r.every((s) => s === 401 || s === 404), `answers ${r}`)
    })
    await step('the end of a link: a date in the past, then turned off', async () => {
      const { links } = (await ask(ana.page, 'GET', `/projects/${id}/sharing`)).body
      equal((await ask(ana.page, 'POST', `/projects/${id}/links`, { level: 'view', expiresAt: Date.now() - 1000 })).status, 400, 'no dates in the past')
      const short = (await ask(ana.page, 'POST', `/projects/${id}/links`, { level: 'edit', expiresAt: Date.now() + 5000 })).body
      await ben.page.goto(`${BASE}/s/${short.token}`)
      await ben.page.waitForURL(/\/design\//)
      await ben.page.getByRole('navigation', { name: 'Tools' }).waitFor()
      await ben.page.getByText('You cannot open this design').waitFor()
      await ana.page.getByRole('button', { name: 'Share' }).click()
      await ana.page.locator('li', { has: ana.page.getByLabel('view link', { exact: true }) }).getByRole('button', { name: 'Turn off this link' }).click()
      await guest.getByText('This link does not open here').waitFor()
      await guest.goto(view)
      await guest.getByText('This link does not open here').waitFor()
      check(links.length === 1, 'one link was made')
      await ana.page.keyboard.press('Escape')
    })
    await step('a document: one writes, the other follows', async () => {
      doc = await make(ana.page, 'document')
      equal((await ask(ana.page, 'POST', `/projects/${doc}/people`, { to: ben.username, level: 'edit' })).status, 200, 'shared')
      await ana.page.goto(`${BASE}/document/${doc}`)
      await type(ana.page, 'First line')
      await ana.page.locator('[data-status="saved"]').waitFor()
      await ben.page.goto(`${BASE}/document/${doc}`)
      await ben.page.getByText('Ana Sy is editing').waitFor()
      await ben.page.getByRole('document').getByText('First line').waitFor()
      await type(ana.page, ' and more')
      await ben.page.getByRole('document').getByText('First line and more').waitFor()
      const now = (await ask(ben.page, 'GET', `/projects/${doc}/content`)).body
      equal((await ask(ben.page, 'PUT', `/projects/${doc}/content`, { rev: now.rev, content: now.content, title: 'x', width: 794, height: 1123, pageCount: 1 })).status, 423, 'the server keeps the turn as well')
    })
    await step('the turn passes on when the first one leaves', async () => {
      await ana.page.goto(BASE)
      await ben.page.getByRole('textbox', { name: 'Document text' }).waitFor()
      await type(ben.page, ', from Ben')
      await ben.page.locator('[data-status="saved"]').waitFor()
      check(JSON.stringify((await ask(ana.page, 'GET', `/projects/${doc}/content`)).body).includes('from Ben'), 'it is on the server')
    })
    await step('two versions of a document are both kept', async () => {
      await ben.ctx.setOffline(true)
      await ben.page.evaluate(() => dispatchEvent(new Event('offline')))
      await type(ben.page, ', offline')
      await ben.page.locator('[data-status="offline"]').waitFor()
      await ana.page.goto(`${BASE}/document/${doc}`)
      await type(ana.page, ', by Ana meanwhile')
      await ana.page.locator('[data-status="saved"]').waitFor()
      await ben.ctx.setOffline(false)
      await until(() => ben.page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.some((d) => d.title === 'A document (your version)' && !d.online)), "Ben's own version is a project of its own", 30000)
      const text = JSON.stringify((await ask(ana.page, 'GET', `/projects/${doc}/content`)).body)
      check(text.includes('by Ana meanwhile') && !text.includes(', offline'), 'the shared document has the first version')
    })
    await step('a video is saved online and shown to others', async () => {
      const video = await make(ana.page, 'video')
      await ask(ana.page, 'POST', `/projects/${video}/people`, { to: ben.username, level: 'view' })
      await ana.page.goto(`${BASE}/video/${video}`)
      await ana.page.getByLabel('Design name').fill('Our film')
      await ana.page.getByLabel('Design name').press('Enter')
      await until(async () => (await ask(ana.page, 'GET', `/projects/${video}`)).body.title === 'Our film', 'the name is saved')
      await ben.page.goto(`${BASE}/video/${video}`)
      await ben.page.getByText('view only').waitFor()
      await ben.page.getByLabel('Position').waitFor()
    })
    await inTurn([ana, ben])
    // Being refused is what this spec is about, and browsers log every refused request.
    errors.splice(0, errors.length, ...errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e)))
  } finally { await Promise.all([ana?.close(), ben?.close()]) }
}
