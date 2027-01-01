import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { check, download, equal, media, newDesign, objects, open, panel, ready, until, upload } from '../helpers.mjs'

/* Two separate browsers stand in for two computers. They share nothing except the relay. */
export default async function ({ page, errors }, step) {
  const relay = spawn(process.execPath, [fileURLToPath(new URL('../../../server/collab.mjs', import.meta.url))], { env: { ...process.env, PORT: '4417' } })
  process.env.VITE_COLLAB_WS_URL = 'ws://127.0.0.1:4417'
  const server = await createServer({ server: { port: 5196, strictPort: true }, cacheDir: 'node_modules/.vite-relay', logLevel: 'error' })
  const base = 'http://localhost:5196'
  const there = await open()
  const other = there.page
  try {
    await server.listen()
    await step('open the same file on two computers', async () => {
      await newDesign(page, 'Social media post', base)
      await panel(page, 'Text')
      await page.getByRole('button', { name: 'Add a heading' }).click()
      await until(async () => (await objects(page)).length === 1, 'heading')
      await page.getByRole('button', { name: 'Share' }).click()
      const file = await download(page, () => page.getByRole('button', { name: 'Download .canvio file' }).click())
      await page.keyboard.press('Escape')
      await other.goto(`${base}/shared`)
      await other.locator('input[accept=".canvio"]').first().setInputFiles({ name: file.name, mimeType: 'application/zip', buffer: file.data })
      await other.waitForURL(/\/design\//)
      await ready(other)
    })
    await step('edits and photos cross over', async () => {
      const f = await media(page)
      await panel(page, 'Uploads')
      await upload(page, [f['photo.png']])
      await page.getByRole('button', { name: 'Add photo.png' }).click()
      const color = () => other.evaluate(() => {
        const o = window.__editor.canvas.getObjects().find((x) => x.assetId)
        if (!o) return null
        const c = document.createElement('canvas'); c.width = c.height = 1
        c.getContext('2d').drawImage(o.getElement(), 5, 5, 1, 1, 0, 0, 1, 1)
        return [...c.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3)
      })
      await until(async () => { const c = await color(); return c && Math.abs(c[0] - 0x33) < 6 && Math.abs(c[2] - 0xcc) < 6 }, 'the photo itself reaches the other computer')
    })
    await step('edits return', async () => {
      await panel(other, 'Text')
      await other.getByRole('button', { name: 'Add body text' }).click()
      await until(async () => (await objects(page)).length === 3, 'text from the other computer')
      equal((await objects(page)).map((o) => o.id), (await objects(other)).map((o) => o.id), 'same elements in the same order')
    })
    await step('the other cursor is shown', async () => {
      await other.mouse.move(700, 400)
      await other.mouse.move(720, 420, { steps: 4 })
      check(await until(() => page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().peers.length === 1), 'one other person'), '')
    })
    errors.push(...there.errors)
  } finally {
    await there.browser.close()
    await server.close()
    relay.kill()
  }
}
