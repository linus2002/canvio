import { check, equal, newDesign, objects, panel, ready, state, until } from '../helpers.mjs'

const app = async (page, name) => {
  // The rail button closes a panel that is already open.
  if (!(await page.getByRole('heading', { name: 'Apps', exact: true }).count())) await panel(page, 'Apps')
  const back = page.getByRole('button', { name: 'All apps' }), entry = page.getByRole('button', { name: new RegExp(`^${name}`) })
  await back.or(entry).first().waitFor()
  if (await back.count()) await back.click()
  await entry.click()
}

export default async function ({ page }, step) {
  await step('QR code', async () => {
    await newDesign(page, 'Social media post')
    await panel(page, 'Apps')
    await page.getByRole('button', { name: /^QR code/ }).click()
    await page.getByLabel('Link or text').fill('https://example.com/menu')
    await page.getByAltText('QR code preview').waitFor()
    // Chrome on some systems has no barcode reader, so the finder squares are checked instead.
    const corner = await page.getByAltText('QR code preview').evaluate(async (img) => { await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 290; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 290, 290); g.drawImage(img, 0, 0, 290, 290); return [...g.getImageData(0, 0, 290, 290).data].filter((v, i) => i % 4 === 0 && v < 90).length / 290 ** 2 })
    check(corner > 0.2 && corner < 0.7, `dark share ${corner}`)
    await page.getByRole('button', { name: 'Add to page' }).click()
    await until(async () => (await objects(page)).length === 1, 'code on the page')
  })
  await step('design check finds and fixes faint text', async () => {
    await page.evaluate(() => { const e = window.__editor; e.select([e.canvas.getObjects()[0].id]) })
    await page.keyboard.press('Delete')
    await panel(page, 'Text')
    await page.getByRole('button', { name: 'Add a heading' }).click()
    await page.evaluate(() => { const e = window.__editor, o = e.canvas.getActiveObject(); o.set({ fill: '#f4f4f4' }); e.canvas.fire('object:modified', { target: o }) })
    await app(page, 'Design check')
    const fix = page.locator('aside li, section li, li').filter({ hasText: /read|contrast/i }).getByRole('button').first()
    await fix.click()
    await until(async () => (await objects(page)).at(-1).fill?.toLowerCase() !== '#f4f4f4', 'text colour changed')
  })
  await step('palettes recolour the page and undo', async () => {
    const paint = () => page.evaluate(() => JSON.stringify(window.__editor.canvas.toObject().objects.map((o) => o.fill)))
    const before = await paint()
    await app(page, 'Palettes')
    await page.getByRole('button', { name: 'Recolour' }).nth(2).click()
    await until(async () => (await paint()) !== before, 'colours changed')
    await page.getByRole('button', { name: 'Undo' }).click()
    await until(async () => (await paint()) === before, 'colours return')
  })
  await step('backgrounds', async () => {
    await app(page, 'Backgrounds')
    await page.getByRole('button', { name: 'Use background 1' }).click()
    await until(async () => { const s = await state(page); return s.pages[0].background.type === 'gradient' }, 'gradient background')
  })
  await step('outline to slides', async () => {
    await app(page, 'Outline to slides')
    await page.getByLabel('Outline').fill('Kickoff\n- Goals\nTimeline\n- March\n- April')
    await page.getByRole('button', { name: 'Create 2 slides' }).click()
    await until(async () => (await state(page)).pages.length === 3, 'two slides added')
  })
  await step('the AI assistant asks the server, shows failures, and can be called off', async () => {
    await app(page, 'AI assistant')
    await page.getByText('Sign in to use AI').waitFor()
    const calls = [], gone = []
    let mode = 'off'
    page.on('requestfailed', (r) => { if (r.url().includes('/ai/')) gone.push(r.url()) })
    await page.route('**/api/workspace/ai**', async (r) => {
      const path = new URL(r.request().url()).pathname.split('/workspace')[1]
      if (path === '/ai') return r.fulfill({ json: { on: mode !== 'off', used: calls.length, daily: 100 } })
      calls.push([path, r.request().postDataJSON(), r.request().headers().authorization])
      if (mode === 'wait') return
      if (mode === 'broken') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ image: 'data:image/png;base64,AAAA' }) })
      const image = path.endsWith('image') ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' : undefined
      await r.fulfill({ json: { text: 'Fresh leaves, happy homes', image } })
    })
    await page.evaluate(async () => {
      const { useWorkspace } = await window.__mod('/src/stores/workspace.ts')
      useWorkspace.setState({ phase: 'in' })
    })
    await page.getByText('Not connected').waitFor()
    mode = 'ok'
    await page.evaluate(async () => { await (await window.__mod('/src/features/ai/provider.ts')).refreshAi() })
    await page.getByLabel('What do you need?').fill('A plant sale')
    await page.getByRole('button', { name: 'Write text' }).click()
    await until(async () => (await objects(page)).some((o) => o.text === 'Fresh leaves, happy homes'), 'generated text on the page')
    await page.getByRole('button', { name: 'Create image' }).click()
    await until(async () => (await objects(page)).some((o) => o.assetId), 'generated image on the page')
    equal(calls.map((c) => c[0]), ['/ai/text', '/ai/image'], 'paths')
    equal([calls[0][1], calls[0][2]], [{ task: 'write', prompt: 'A plant sale' }, undefined], 'request holds no key')
    await page.getByText('2 of 100 requests used').waitFor()
    const before = (await objects(page)).length
    mode = 'broken'
    await page.getByRole('button', { name: 'Create image' }).click()
    await page.locator('.shadow-pop', { hasText: /image|picture|decode/i }).first().waitFor()
    mode = 'wait'
    await page.getByRole('button', { name: 'Write text' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await until(() => gone.length === 1, 'the request is called off')
    equal((await objects(page)).length, before, 'nothing was added')
    check(await page.getByRole('button', { name: 'Write text' }).isEnabled(), 'the panel is ready again')
  })
  await step('an AI key from an older version is removed from the browser', async () => {
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('canvio-profile') ?? '{}'); localStorage.setItem('canvio-profile', JSON.stringify({ state: { ...p.state, name: 'Kim', ai: { endpoint: 'https://ai.test', key: 'old-secret-key' } }, version: 0 })) })
    await page.reload(); await ready(page)
    await page.evaluate(async () => { (await window.__mod('/src/stores/profile.ts')).useProfile.getState().pushColor('#123456') })
    const kept = await page.evaluate(() => localStorage.getItem('canvio-profile'))
    check(kept.includes('Kim') && !kept.includes('old-secret-key'), `the key is gone and the rest stays: ${kept.slice(0, 200)}`)
  })
}
