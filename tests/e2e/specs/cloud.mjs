import { createServer } from 'vite'
import { fakeSanity } from '../../fake-sanity.mjs'
import { check, equal, media, newDesign, objects, open, panel, ready, saved, until, upload } from '../helpers.mjs'

/* Two separate browsers stand in for two computers that use the same Sanity project. Sanity itself is a stand-in
   (tests/fake-sanity.mjs), so this shows that CANVIO does its part, not that a real account is set up well. */
export default async function ({ page, errors }, step) {
  const cloud = await fakeSanity()
  // An empty name also hides a real project in .env.local, so a test can never write to it.
  Object.assign(process.env, cloud.env, { SANITY_PROJECT_ID: '' })
  const base = 'http://localhost:5195'
  const server = await createServer({ server: { port: 5195, strictPort: true, hmr: false }, cacheDir: 'node_modules/.vite-cloud', logLevel: 'error' })
  const there = await open(), other = there.page
  // This server starts cold, with every module still to prepare.
  for (const p of [page, other]) { p.setDefaultNavigationTimeout(240000); p.setDefaultTimeout(90000) }
  const screen = async (p) => { await p.goto(`${base}/library?view=cloud`); await p.getByRole('tab', { name: 'Cloud', selected: true }).waitFor() }
  const connect = async (p) => {
    await screen(p)
    await p.getByRole('button', { name: 'Connect', exact: true }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Connect and copy' }).click()
    await p.getByText('Everything here has a copy in the cloud').waitFor({ timeout: 90000 })
  }
  const sync = async (p) => {
    await screen(p)
    const before = await p.evaluate(async () => (await window.__mod('/src/stores/cloud.ts')).useCloud.getState().last)
    await p.getByRole('button', { name: 'Sync now' }).click()
    await p.waitForFunction(async (t) => { const s = (await window.__mod('/src/stores/cloud.ts')).useCloud.getState(); return s.phase === 'ready' && s.last !== t && s.waiting === 0 }, before, { timeout: 60000 })
  }
  const titles = (p) => p.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.filter((d) => !d.trashedAt).map((d) => d.title).sort())
  const openDesign = async (p, id) => { await p.goto(`${base}/design/${id}`); await ready(p) }
  const addText = async (p, name) => { if (!(await p.getByRole('button', { name }).isVisible())) await panel(p, 'Text'); const n = (await objects(p)).length; await p.getByRole('button', { name }).click(); await until(async () => (await objects(p)).length === n + 1, name); await saved(p) }
  const records = (c) => [...cloud.docs.values()].filter((d) => d._type === 'canvioRecord' && d.collection === c && !d.gone)
  let id
  try {
    await server.listen()
    await step('without a project it explains how to set one up', async () => {
      await page.goto(`${base}/library?view=cloud`)
      await page.getByRole('heading', { name: 'No cloud library yet' }).waitFor()
      process.env.SANITY_PROJECT_ID = cloud.env.SANITY_PROJECT_ID
      await page.getByRole('button', { name: 'Check again' }).click()
      await page.getByRole('heading', { name: 'Sanity is ready to connect' }).waitFor()
    })
    await step('nothing is sent before connecting', async () => {
      await newDesign(page, 'Social media post', base)
      id = page.url().split('/').pop()
      const f = await media(page)
      await panel(page, 'Uploads')
      await upload(page, [f['photo.png'], f['clip.mp4']])
      await page.getByRole('button', { name: 'Add photo.png' }).click()
      await until(async () => (await objects(page)).length === 1, 'photo')
      await saved(page)
      await until(() => page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().assets.length === 2), 'both uploads')
      equal(cloud.docs.size, 0, 'documents before connecting')
    })
    await step('connecting copies projects and files', async () => {
      await connect(page)
      equal([records('designs').length, records('contents').length, records('assets').length], [1, 1, 2], 'records')
      equal(records('assets').map((d) => d.kind).sort(), ['Image', 'Video'], 'readable kinds')
      check(cloud.blobs.size >= 2, 'file bytes went up')
      check(records('designs')[0].usesFiles.length === 1, 'the project names the file it uses')
      check(!JSON.stringify([...cloud.docs.values()]).includes('data:image/png'), 'no picture inside the records')
    })
    await step('the token never reaches the browser', async () => {
      const seen = await page.evaluate(async () => (await fetch('/api/cloud/status', { headers: { 'X-Canvio': '1' } })).text())
      check(seen.includes('test1234') && !seen.includes(cloud.env.SANITY_TOKEN), 'status without the token')
      equal(await page.evaluate(async () => (await fetch('/api/cloud/status')).status), 403, 'a request that is not from the app')
      errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('403')))
    })
    await step('a second computer gets the project and its photo', async () => {
      await connect(other)
      equal((await titles(other)).length, 1, 'projects on the second computer')
      await openDesign(other, id)
      const color = await until(() => other.evaluate(() => {
        const o = window.__editor.canvas.getObjects().find((x) => x.assetId)
        if (!o?.getElement?.()?.width) return null
        const c = document.createElement('canvas'); c.width = c.height = 1
        c.getContext('2d').drawImage(o.getElement(), 5, 5, 1, 1, 0, 0, 1, 1)
        return [...c.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3)
      }), 'photo on the second computer', 20000)
      check(Math.abs(color[0] - 0x33) < 12 && Math.abs(color[2] - 0xcc) < 12, `photo colour ${color}`)
    })
    await step('an edit there comes back here', async () => {
      await addText(other, 'Add a heading')
      await sync(other)
      await sync(page)
      await openDesign(page, id)
      equal((await objects(page)).length, 2, 'objects after the edit came in')
    })
    await step('edits wait while Sanity is away, and both versions survive a clash', async () => {
      cloud.failWith(() => 503)
      await addText(page, 'Add a subheading')
      await openDesign(other, id)
      await addText(other, 'Add body text')
      await addText(other, 'Add body text')
      await screen(page)
      await page.getByRole('button', { name: 'Sync now' }).click()
      await page.getByText('Sanity is not available right now').first().waitFor()
      cloud.failWith(null)
      for (const l of [errors, there.errors]) l.splice(0, l.length, ...l.filter((e) => !/50[23]/.test(e)))
      await sync(page)
      await sync(other)
      const names = await titles(other)
      equal(names.length, 2, 'the project and the copy')
      check(names.some((t) => t.includes("this computer's version")), `copy is named: ${names}`)
      const sizes = await other.evaluate(async () => { const { local } = await window.__mod('/src/services/storage.ts'); return (await local.list('contents')).map((c) => c.pages[0].objects.length).sort() })
      equal(sizes, [3, 4], 'objects in each version')
      await sync(page)
      equal((await titles(page)).length, 2, 'the first computer has both too')
    })
    await step('deleting for good on one computer deletes on the other', async () => {
      await page.evaluate(async (id) => { const s = await window.__mod('/src/stores/library.ts'); await s.destroyDesign(id) }, id)
      await sync(page)
      await sync(other)
      equal((await titles(other)).length, 1, 'only the copy is left')
      check(!records('contents').some((d) => d.itemId === id), 'its content is gone from the cloud')
    })
    await step('a refused token says what to do', async () => {
      cloud.failWith(() => 401)
      await screen(page)
      await page.getByText('Sanity did not accept the token').first().waitFor()
      cloud.failWith(null)
      // Both computers may have met the refusal that was forced here.
      for (const l of [errors, there.errors]) l.splice(0, l.length, ...l.filter((e) => !/50[23]/.test(e)))
    })
    await step('disconnecting deletes nothing', async () => {
      await screen(page)
      const n = cloud.docs.size
      await page.getByRole('button', { name: 'Disconnect' }).click()
      await page.getByRole('heading', { name: 'Sanity is ready to connect' }).waitFor()
      equal([cloud.docs.size, (await titles(page)).length], [n, 1], 'documents in the cloud and projects here')
      equal(there.errors, [], 'errors on the second computer')
    })
  } catch (e) {
    if (process.env.E2E_SHOTS) await other.screenshot({ path: `${process.env.E2E_SHOTS}/cloud-other.png` }).catch(() => {})
    throw e
  } finally {
    await there.browser.close()
    await server.close()
    await cloud.close()
  }
}
