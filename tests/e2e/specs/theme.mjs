import { BASE, check, equal, exportAs, newDesign, pixels, saved, screen, until } from '../helpers.mjs'

/* Light, dark, or the same as the device. What people make looks the same in all of them. */
export default async function ({ page, ctx }, step) {
  const shown = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, paper: getComputedStyle(document.body).backgroundColor, scheme: getComputedStyle(document.documentElement).colorScheme }))
  const pick = (name) => page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name }).click()
  const chosen = () => page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { checked: true }).textContent()
  const LIGHT = 'rgb(255, 255, 255)', DARK = 'rgb(24, 17, 33)'

  await step('a new visitor starts in the light theme, also on a dark device', async () => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(BASE)
    await page.getByRole('radiogroup', { name: 'Theme' }).waitFor()
    equal([(await shown()).theme, (await shown()).paper, await chosen()], ['light', LIGHT, 'Light'], 'first visit')
  })

  await step('dark is kept after a refresh and is there before anything is drawn', async () => {
    await pick('Dark')
    equal(await shown(), { theme: 'dark', paper: DARK, scheme: 'dark' }, 'dark')
    // The app's own code is held back, so this is what the page looks like before it has loaded.
    let go
    const held = new Promise((ok) => { go = ok })
    await page.route('**/src/main.tsx*', async (r) => { await held; await r.continue() })
    await page.reload({ waitUntil: 'commit' })
    const splash = await until(() => page.evaluate(() => { const s = document.getElementById('splash'); return s && !document.getElementById('root').childElementCount && getComputedStyle(s).backgroundColor }).catch(() => null), 'the opening screen')
    equal(splash, DARK, 'opening screen')
    go()
    await page.getByRole('radiogroup', { name: 'Theme' }).waitFor()
    await page.unroute('**/src/main.tsx*')
    equal([(await shown()).theme, await chosen()], ['dark', 'Dark'], 'after the refresh')
  })

  await step('system follows the device while the page is open', async () => {
    await pick('System')
    equal((await shown()).theme, 'dark', 'dark device')
    await page.emulateMedia({ colorScheme: 'light' })
    await until(async () => (await shown()).theme === 'light', 'the light theme on a light device')
    await page.emulateMedia({ colorScheme: 'dark' })
    await until(async () => (await shown()).theme === 'dark', 'the dark theme on a dark device')
    equal(await chosen(), 'System', 'the choice itself')
  })

  await step('another open tab changes with it', async () => {
    const other = await ctx.newPage()
    await other.goto(BASE); await other.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Light' }).click()
    await until(async () => (await shown()).theme === 'light', 'the light theme in the first tab')
    await other.close()
  })

  let light
  const look = async () => {
    const at = await screen(page, 200, 200), off = await screen(page, -60, 300)
    return page.evaluate(([a, b]) => { const c = window.__editor.canvas.lowerCanvasEl, r = c.getBoundingClientRect(), k = c.width / r.width, px = (p) => [...c.getContext('2d').getImageData(Math.round((p.x - r.left) * k), Math.round((p.y - r.top) * k), 1, 1).data]; return { page: px(a), around: px(b) } }, [at, off])
  }
  await step('in the editor the surroundings change and the page does not', async () => {
    await newDesign(page, 'Social media post')
    await page.evaluate(() => window.__editor.setBackground({ type: 'color', color: '#ffe88a' }))
    await saved(page)
    light = { file: (await exportAs(page, 'PNG')).data, view: await until(async () => { const v = await look(); return v.page[2] === 138 && v }, 'the yellow page') }
    await page.getByRole('button', { name: 'File menu' }).click()
    await pick('Dark')
    const dark = await until(async () => { const v = await look(); return v.around[0] < 60 && v }, 'dark surroundings')
    equal(dark.page, light.view.page, 'colour of the page')
    check(light.view.around[0] > 200, 'the surroundings were light before')
  })

  await step('a download is the same file in both themes', async () => {
    await page.keyboard.press('Escape')
    const file = (await exportAs(page, 'PNG')).data
    check(Buffer.compare(Buffer.from(file), Buffer.from(light.file)) === 0, 'the pictures differ')
    equal((await pixels(page, file, 'image/png', [[0.5, 0.5]])).at[0], [255, 232, 138, 255], 'the page colour in the file')
  })
}
