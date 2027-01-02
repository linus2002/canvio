import { BASE, check, ready, until } from '../helpers.mjs'

/* A graphics card can stop answering, for one after the computer slept. The model then runs without it. */
export default async function ({ page }, step) {
  const lab = page.getByRole('dialog', { name: 'Photo workspace' }), side = page.getByRole('complementary', { name: 'Edit photo' }), press = (name) => lab.getByRole('button', { name, exact: true }).click()
  page.setDefaultTimeout(8000)
  const open = async (what) => { if (!(await side.isVisible())) await page.getByRole('button', { name: 'Edit photo' }).first().click(); await side.getByRole('button', { name: what, exact: true }).click(); await lab.getByTestId('photo-bench').waitFor(); await page.waitForTimeout(200) }
  const idle = (ms = 30000) => until(() => page.evaluate(() => !window.__lab.busy), 'the work is done', ms)
  const photo = (w = 800, h = 600) => page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#9fd0f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#c83232'; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1] }, [w, h])
  const start = async (name, w) => { await page.goto(`${BASE}/photos`); await page.getByTestId('studio-import').setInputFiles([{ name, mimeType: 'image/png', buffer: Buffer.from(await photo(w), 'base64') }]); await page.waitForURL(/\/design\//); await ready(page) }

  await step('a graphics card that never answers does not hold up the work', async () => {
    let asked = 0
    await page.context().route('**/ai/ort.jspi.min.mjs', (r) => { asked++; return r.fulfill({ contentType: 'text/javascript', body: 'export const env = { wasm: {} }; export class Tensor {}; export const InferenceSession = { create: () => new Promise(() => undefined) }' }) })
    await page.goto(`${BASE}/photos`); await start('ball.png'); await open('Select')
    await press('Select the subject'); await idle(60000)
    const share = await page.evaluate(() => { const m = window.__lab.sel; return m ? m.d.reduce((n, v) => n + v, 0) / 255 / m.d.length : 0 })
    check(Math.abs(share - 0.147) < 0.03, `the ball is selected: ${share}`)
    if (!asked) console.log('          (no graphics card here, so the processor did it from the start)')
    await page.evaluate(() => window.__lab.setSel(null, 'Clear selection')); await press('Select the subject'); await idle(12000); check(await page.evaluate(() => !!window.__lab.sel), 'the next time it is not asked again')
    await page.context().unroute('**/ai/ort.jspi.min.mjs')
  })
}
