import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as playwright from 'playwright-core'

/* One complete journey on the real server with the built app, in the browser named on the command line:
   chrome, edge, firefox or webkit. It only uses what a person can see and click. Run `npm run build` first. */
const name = process.argv[2] ?? 'chrome', port = Number(process.env.JOURNEY_PORT) || { chrome: 4401, edge: 4402, firefox: 4403, webkit: 4404 }[name]
const BASE = `http://localhost:${port}`, root = fileURLToPath(new URL('../..', import.meta.url)), data = mkdtempSync(join(tmpdir(), 'canvio-journey-'))
const PASSWORD = 'correct horse battery', PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const launch = { chrome: () => playwright.chromium.launch({ channel: 'chrome' }), edge: () => playwright.chromium.launch({ channel: 'msedge' }), firefox: () => playwright.firefox.launch(), webkit: () => playwright.webkit.launch() }[name]
if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('Run "npm run build" first.')

// Stands in for the AI service. It says no to anyone without the key.
const asked = []
const service = createServer((q, s) => { q.resume(); q.on('end', () => { asked.push([q.url, q.headers.authorization]); s.end(JSON.stringify({ text: 'Fresh leaves, happy homes' })) }) })
await new Promise((ok) => service.listen(0, '127.0.0.1', ok))
const server = spawn(process.execPath, ['server/index.mjs'], { cwd: root, env: { ...process.env, CANVIO_ENV: 'test', PORT: String(port), HOST: 'localhost', CANVIO_DATA_DIR: data, CANVIO_AI_URL: `http://127.0.0.1:${service.address().port}`, CANVIO_AI_KEY: 'journey-secret-key', CANVIO_PUBLIC_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
server.stderr.on('data', (d) => { log += d })
await new Promise((ok, no) => { server.stdout.on('data', (d) => { log += d; if (String(d).includes('started')) ok() }); server.once('exit', () => no(new Error(log))) })

let recorded = ''
const CAMERA = `(() => {
  window.__camera = []
  if (!navigator.mediaDevices) return
  navigator.mediaDevices.getUserMedia = async (o) => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), g = c.getContext('2d'), s = new MediaStream(), a = new AudioContext(), to = a.createMediaStreamDestination(), tone = a.createOscillator()
    let n = 0; setInterval(() => { g.fillStyle = 'hsl(' + (n++ * 3) + ' 70% 45%)'; g.fillRect(0, 0, 640, 480) }, 33); tone.connect(to); tone.start()
    if (o.video) s.addTrack(c.captureStream(30).getVideoTracks()[0]); if (o.audio) s.addTrack(to.stream.getAudioTracks()[0])
    window.__camera.push(...s.getTracks()); return s
  }
})()`
const browser = await launch(), problems = []
const until = async (fn, what, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const v = await fn(); if (v) return v } throw new Error(`Timed out: ${what}`) }
const visitor = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who}: ${m.text().slice(0, 500)}`) })
  page.on('pageerror', (e) => problems.push(`${who}: uncaught ${(e.stack ?? e.message).slice(0, 400)}`))
  return page
}
const register = async (page, n) => {
  await page.goto(`${BASE}/signin?new=1`)
  await page.getByLabel('Full name').fill(n); await page.getByLabel('Username').fill(n.toLowerCase().replace(' ', '_')); await page.getByLabel('Email address').fill(`${n.toLowerCase().replace(' ', '.')}@example.test`); await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('button', { name: 'Switch workspace' }).waitFor()
}
const layers = (page) => page.getByRole('list', { name: 'Layers, front to back' }).getByRole('listitem')
/** Opening a project puts the panels back, so this waits for the project first. */
const openLayers = async (page) => { await page.locator('[data-status="saved"], [data-status="offline"]').first().waitFor(); await until(async () => { if (await page.getByRole('list', { name: 'Layers, front to back' }).count()) return true; await page.getByRole('button', { name: 'Layers' }).first().click(); await page.waitForTimeout(300); return false }, 'the layers panel') }
const tool = async (page, t) => { await page.locator('[data-status="saved"], [data-status="offline"]').first().waitFor(); await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: t }).click() }
const save = async (page, format) => {
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const d = page.getByRole('dialog')
  await d.getByRole('radio', { name: new RegExp(`^${format}`) }).click()
  const said = page.locator('.shadow-pop', { hasText: 'This browser cannot' })
  const [file] = await Promise.all([Promise.race([page.waitForEvent('download', { timeout: 90000 }), said.waitFor({ timeout: 95000 }).then(() => { throw new Error('the browser cannot do this') })]), d.getByRole('button', { name: /^Download/ }).click()])
  const bytes = await readFile(await file.path())
  if (await d.count()) await page.keyboard.press('Escape')
  return bytes
}

const ana = await visitor('Ana'), ben = await visitor('Ben')
let url, current, done = 0
const steps = {
  'register an account': async () => { await register(ana, 'Ana Lim'); await register(ben, 'Ben Ong') },
  'sign in': async () => {
    await ben.goto(`${BASE}/account`); await ben.getByRole('button', { name: 'Sign out', exact: true }).click()
    await ben.waitForURL((u) => !u.pathname.startsWith('/account')); await ben.goto(`${BASE}/signin`)
    await ben.getByLabel('Email address or username').fill('ben_ong'); await ben.getByLabel('Password').fill(PASSWORD); await ben.getByRole('button', { name: 'Sign in', exact: true }).click()
    await ben.getByRole('button', { name: 'Switch workspace' }).waitFor()
  },
  'create a design': async () => { await ana.goto(BASE); await ana.getByRole('button', { name: 'Create a design' }).first().click(); await ana.getByRole('dialog').getByRole('button', { name: /^Poster/ }).first().click(); await ana.waitForURL(/\/design\//); url = ana.url() },
  'edit objects on the canvas': async () => {
    await tool(ana, 'Text'); await ana.getByRole('button', { name: 'Layers' }).first().click(); await ana.getByRole('button', { name: 'Add a heading' }).click()
    await until(async () => (await layers(ana).count()) === 1, 'a heading')
    await tool(ana, 'Elements'); await ana.getByRole('button', { name: 'Add Star', exact: true }).first().click()
    await until(async () => (await layers(ana).count()) === 2, 'a star')
    const box = await ana.getByTestId('stage').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2
    await ana.mouse.move(x, y); await ana.mouse.down(); await ana.mouse.move(x + 60, y + 40, { steps: 6 }); await ana.mouse.up()
    await ana.keyboard.press('Control+d'); await until(async () => (await layers(ana).count()) === 3, 'a copy')
    await ana.keyboard.press('Control+z'); await until(async () => (await layers(ana).count()) === 2, 'undone')
  },
  'upload media': async () => {
    await tool(ana, 'Uploads'); await ana.locator('[data-testid="upload-input"]').first().setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') })
    await ana.getByRole('button', { name: /dot/ }).first().click()
    await until(async () => (await layers(ana).count()) === 3, 'the picture is on the page')
  },
  'save the project': async () => { await ana.getByLabel('Design name').fill('Spring sale'); await ana.getByLabel('Design name').press('Enter'); await ana.waitForTimeout(900); await ana.locator('[data-status="saved"]').waitFor() },
  'refresh the browser': async () => { await ana.reload(); await openLayers(ana); await until(async () => (await layers(ana).count()) === 3, 'everything is still there') },
  'reopen the project': async () => { await ana.goto(BASE); await ana.getByRole('link', { name: /Spring sale/ }).or(ana.getByRole('button', { name: /Spring sale/ })).first().click(); await ana.waitForURL(url); await openLayers(ana); await until(async () => (await layers(ana).count()) === 3, 'the same three layers') },
  'export the design': async () => {
    const png = await save(ana, 'PNG'); if (png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(16) < 1000) throw new Error('the PNG is not a picture of the page')
    const pdf = await save(ana, 'PDF'); if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('not a PDF')
    if (process.argv[3] !== 'exports') return
    const kinds = { JPG: (b) => b[0] === 0xff && b[1] === 0xd8, SVG: (b) => b.toString('utf8').includes('<svg'), PPTX: (b) => b.subarray(0, 2).toString() === 'PK', GIF: (b) => b.subarray(0, 4).toString() === 'GIF8', MP4: (b) => b.subarray(4, 8).toString() === 'ftyp', WebM: (b) => b.readUInt32BE(0) === 0x1a45dfa3 }
    for (const [format, right] of Object.entries(kinds)) {
      const t = Date.now()
      try { const b = await save(ana, format); console.log(`      ${format}: ${right(b) ? 'ok' : 'WRONG FILE'}, ${Math.round(b.length / 1024)} KB, ${((Date.now() - t) / 1000).toFixed(1)} s`); if (!right(b)) throw new Error(`${format} is not what it says`) } catch (e) {
        // A browser that cannot do it has to say so.
        const said = await ana.locator('.shadow-pop, [role=alert]').allInnerTexts(); console.log(`      ${format}: no file. The app says: ${said.join(' / ').replace(/\s+/g, ' ') || 'NOTHING'}`)
        if (!said.length) throw e
        await ana.keyboard.press('Escape'); await ana.waitForTimeout(300)
      }
    }
  },
  'create a team': async () => { await ana.goto(BASE); await ana.getByRole('button', { name: 'Switch workspace' }).click(); await ana.getByRole('menuitem', { name: 'Create a team' }).click(); await ana.getByLabel('Team name').fill('Studio North'); await ana.getByRole('button', { name: 'Create team' }).click(); await ana.waitForURL(/\/team\/[^/]+\/members/); },
  'invite another person': async () => {
    await ana.getByRole('button', { name: 'Invite people' }).click(); await ana.getByLabel('Username or email address').fill('@ben_ong'); await ana.getByRole('dialog').getByRole('button', { name: 'Invite', exact: true }).click(); await ana.getByRole('button', { name: 'Done' }).click()
    await ben.getByRole('button', { name: /^Notifications, 1 unread/ }).first().click(); await ben.getByRole('button', { name: 'Accept' }).first().click()
    await ana.locator('li', { hasText: 'Ben Ong' }).getByLabel('Role of Ben Ong').waitFor()
  },
  'work on it together': async () => {
    await ana.goto(url); await ana.getByRole('button', { name: 'Share' }).click()
    const d = ana.getByRole('dialog'); await d.getByRole('button', { name: 'Put online and share' }).click(); await d.getByLabel('Username or email').fill('ben_ong'); await d.getByLabel('Access for this person').selectOption('edit'); await d.getByRole('button', { name: 'Add', exact: true }).click(); await d.getByLabel('Access for Ben Ong').waitFor(); await ana.keyboard.press('Escape')
    await ben.goto(url); for (const p of [ana, ben]) { await openLayers(p); await until(async () => (await layers(p).count()) === 3, 'both see three layers') }
    await tool(ben, 'Text'); await ben.getByRole('button', { name: 'Add a subheading' }).click(); await until(async () => (await layers(ana).count()) === 4, 'Ana sees what Ben adds')
  },
  'comment': async () => {
    await ben.getByRole('button', { name: 'Comments' }).click(); await ben.getByLabel('Add a comment').fill('Looks good'); await ben.getByRole('button', { name: 'Comment', exact: true }).click()
    await ana.getByRole('button', { name: 'Comments' }).click(); await ana.locator('li[data-thread]', { hasText: 'Looks good' }).waitFor()
  },
  // Made in the team, so it is online already.
  'publish a form and get an answer': async () => {
    await ana.goto(`${BASE}/interactive`); await ana.getByRole('region', { name: 'Templates' }).getByRole('listitem').first().waitFor(); await ana.getByRole('button', { name: /^Form/ }).click(); await ana.waitForURL(/\/design\//); await ana.locator('[data-status="saved"]').first().waitFor()
    await ana.getByRole('banner').getByRole('button', { name: 'Publish' }).click(); const d = ana.getByRole('dialog', { name: 'Publish' }); await d.getByText('Anyone with the link').waitFor({ timeout: 30000 })
    await d.getByRole('button', { name: 'Publish', exact: true }).click(); await d.getByText('Your page is online').waitFor({ timeout: 60000 })
    const guest = await visitor('Guest'), q = guest.locator('.q'), next = () => guest.getByRole('button', { name: 'Next page' }).click()
    await guest.goto(await d.getByLabel('Address of the page').inputValue()); await guest.getByRole('button', { name: 'Sign up' }).click()
    await guest.getByRole('textbox', { name: /your name/ }).fill('Zoe'); await guest.getByRole('textbox', { name: /email address/ }).fill('zoe@example.com'); await next()
    await q.getByText('No, not this time').click(); await next(); await guest.getByRole('button', { name: 'Send', exact: true }).click(); await guest.getByText(/Your reference is/).filter({ visible: true }).first().waitFor()
    await guest.context().close(); await ana.goto(`${BASE}/interactive`); await ana.getByRole('region', { name: 'Results' }).getByText('1 answer').waitFor()
    await ana.goto(url)
  },
  // A made-up camera, so no real one is opened. A browser that cannot record has to say so.
  'record the camera': async () => {
    // Leaving while the editor is still being fetched counts as an error in Firefox.
    await ana.getByRole('navigation', { name: 'Tools' }).waitFor(); await ana.addInitScript(CAMERA); await ana.goto(`${BASE}/record?layout=camera`)
    const on = ana.getByRole('region', { name: 'Camera' }).getByRole('button', { name: 'Turn camera on' }), no = ana.getByText(/cannot record|does not let a website record/i).first()
    await on.or(no).first().waitFor()
    if (!(await ana.evaluate(() => typeof MediaRecorder !== 'undefined')) || !(await on.count())) { await no.waitFor(); recorded = ''; console.log(`      ${name} cannot record, and CANVIO says so`); return }
    await on.click(); await ana.getByRole('switch', { name: 'Mirror' }).waitFor()
    await ana.getByLabel('Name', { exact: true }).fill('Hello from Ana'); await ana.getByRole('button', { name: 'Start recording' }).click(); await ana.getByRole('button', { name: 'Pause' }).waitFor(); await ana.waitForTimeout(3500)
    await ana.getByRole('button', { name: 'Pause' }).click(); await ana.getByRole('button', { name: 'Resume' }).click(); await ana.waitForTimeout(1500)
    await ana.getByRole('button', { name: 'Stop', exact: true }).click(); await ana.getByRole('button', { name: 'Edit in Video Studio' }).waitFor({ timeout: 60000 })
    if (await ana.evaluate(() => window.__camera.some((t) => t.readyState === 'live'))) throw new Error('the camera is still on')
    recorded = 'Hello from Ana'
  },
  'publish the recording and watch it': async () => {
    if (!recorded) return void (await ana.goto(url))
    await ana.getByRole('button', { name: 'Publish', exact: true }).click(); const d = ana.getByRole('dialog', { name: 'Publish' }); await d.getByText('Anyone with the link').waitFor({ timeout: 30000 })
    await d.getByLabel('Description').fill('A short hello'); await d.getByRole('button', { name: 'Publish', exact: true }).click()
    const there = d.getByText('Your page is online'), bad = d.getByText(/This browser (cannot|has no)/).first(); await there.or(bad).first().waitFor({ timeout: 90000 })
    if (await bad.count()) { console.log(`      ${name}: ${await bad.textContent()}`); return void (await ana.goto(url)) }
    const guest = await visitor('Viewer'); await guest.goto(await d.getByLabel('Address of the page').inputValue()); await guest.getByRole('heading', { name: recorded }).waitFor()
    const v = await guest.evaluate(async () => { const v = document.querySelector('video'); v.muted = true; await v.play(); await new Promise((ok) => setTimeout(ok, 1500)); return [v.videoWidth, v.currentTime, v.duration, v.error?.message] })
    if (!v[0] || v[1] < 0.5 || v[2] < 3.5 || v[3]) throw new Error(`the video does not play: ${v}`)
    console.log(`      ${name}: recorded, published and played, ${v[2].toFixed(1)} s`)
    await guest.context().close(); await ana.goto(url)
  },
  // Ben looks after the marketplace, so nothing of Ana's can be seen before he approves it.
  'share it in the marketplace and use it': async () => {
    execFileSync(process.execPath, ['--no-warnings', 'server/index.mjs', 'admin', 'ben_ong'], { cwd: root, env: { ...process.env, CANVIO_ENV: 'test', CANVIO_DATA_DIR: data, CANVIO_PUBLIC_URL: '' } })
    await ana.getByRole('navigation', { name: 'Tools' }).waitFor(); await ana.goto(`${BASE}/market/publish?project=${url.split('/').pop()}`); await ana.getByRole('button', { name: 'Continue' }).click()
    await ana.getByLabel('Name', { exact: true }).fill('Spring poster', { timeout: 40000 }); await ana.getByLabel(/^Description/).fill('A poster for a spring sale. Change the words and the star.'); await ana.getByLabel(/^Tags/).fill('spring, sale'); await ana.getByLabel('Licence', { exact: true }).selectOption('commercial')
    await ana.getByRole('checkbox', { name: /I made this/ }).check(); await ana.getByRole('button', { name: 'Send for review' }).click(); await ana.getByText('Waiting for review').first().waitFor()
    await ben.getByRole('navigation', { name: 'Tools' }).waitFor(); await ben.goto(`${BASE}/market/manage`); await ben.getByRole('listitem').filter({ hasText: 'Spring poster' }).getByRole('button', { name: 'Review' }).click(); const d = ben.getByRole('dialog', { name: 'Spring poster' }); await d.getByRole('button', { name: 'Approve', exact: true }).click(); await d.waitFor({ state: 'detached' })
    await ben.goto(`${BASE}/market`); await ben.getByRole('link', { name: /Spring poster/ }).first().click(); await ben.getByRole('button', { name: 'Use this template' }).click(); await ben.waitForURL(/\/design\//, { timeout: 60000 }); if (ben.url().split('?')[0] === url) throw new Error('this is the project of Ana, not a copy')
    await openLayers(ben); await until(async () => (await layers(ben).count()) === 4, 'everything is in the copy')
    await ana.goto(url)
  },
  'use AI': async () => {
    await tool(ana, 'Apps'); await ana.getByRole('button', { name: /^AI assistant/ }).click(); await ana.getByLabel('What do you need?').fill('A headline'); await ana.getByRole('button', { name: 'Write text' }).click()
    await ana.getByText('1 of 100 requests used').waitFor(); await openLayers(ana); await until(async () => (await layers(ana).count()) === 5, 'the text is on the page')
    if (JSON.stringify(asked) !== '[["/text","Bearer journey-secret-key"]]') throw new Error(`the service was asked ${JSON.stringify(asked)}`)
  },
  // The model runs in each browser in its own way: Chrome and Edge can use the graphics card, the others only the processor.
  'edit a photo and remove its background': async () => {
    await ana.goto(`${BASE}/photos`)
    const photo = await ana.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#9fd0f5'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#c83232'; g.beginPath(); g.arc(400, 300, 170, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1] })
    await ana.getByTestId('studio-import').setInputFiles([{ name: 'ball.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') }]); await ana.waitForURL(/\/design\//)
    const side = ana.getByRole('complementary', { name: 'Edit photo' }), lab = ana.getByRole('dialog', { name: 'Photo workspace' }); await ana.getByRole('button', { name: 'Edit photo' }).first().waitFor({ timeout: 30000 }); if (!(await side.isVisible())) await ana.getByRole('button', { name: 'Edit photo' }).first().click()
    await side.getByLabel('Kind of filter').selectOption('Black and white'); await side.locator('button[aria-pressed=false]:has(canvas)').first().click(); await side.getByLabel('Filter strength').first().waitFor()
    await side.getByRole('button', { name: 'Background', exact: true }).click(); await lab.getByRole('button', { name: 'Remove background', exact: true }).click(); await lab.getByText('Stop').waitFor(); await lab.getByText('Stop').waitFor({ state: 'detached', timeout: 90000 }); await lab.getByRole('button', { name: 'Done', exact: true }).click(); await lab.waitFor({ state: 'detached' })
    await ana.getByRole('button', { name: 'Download' }).first().click(); const d = ana.getByRole('dialog', { name: 'Download' }); await d.getByText('PNG', { exact: true }).first().click(); const clear = d.getByRole('switch', { name: /Transparent background/ }); if (!(await clear.isChecked())) await clear.press('Space')
    const [file] = await Promise.all([ana.waitForEvent('download', { timeout: 60000 }), d.getByRole('button', { name: /^Download/ }).click()]), png = (await readFile(await file.path())).toString('base64')
    const [middle, corner] = await ana.evaluate(async (b) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))])), g = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d'); g.drawImage(i, 0, 0); return [[i.width / 2, i.height / 2], [4, 4]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data]) }, png)
    if (corner[3] !== 0 || middle[3] < 250 || Math.abs(middle[0] - middle[2]) > 4) throw new Error(`the file shows ${middle} in the middle and ${corner} in the corner`)
  },
  // A browser without a video encoder has to say so.
  'make a video from a template': async () => {
    await ana.getByRole('button', { name: 'Edit photo' }).first().waitFor(); await ana.goto(`${BASE}/videos`); await ana.getByRole('button', { name: 'Product advert, Promo' }).click(); await ana.waitForURL(/\/video\//)
    await ana.getByRole('region', { name: 'Places to fill' }).getByRole('button', { name: 'Add your media' }).click(); const box = ana.getByRole('dialog', { name: 'Choose your videos and pictures' }); await box.getByRole('button', { name: /ball\.png/ }).first().click(); await box.getByRole('button', { name: /^(Add|Use|Choose|Insert)/ }).last().click()
    await ana.getByText('2 places left to fill').waitFor(); await ana.getByRole('button', { name: /^Vertical/ }).click(); await ana.getByRole('button', { name: 'Download', exact: true }).click(); const d = ana.getByRole('dialog', { name: 'Download video' }); await d.getByLabel('Resolution').selectOption('480')
    const go = d.getByRole('button', { name: 'Download MP4' }), no = ana.getByText(/cannot (make|encode)|has no video encoder/).first(), got = ana.waitForEvent('download', { timeout: 120000 }).catch(() => null)
    // What the browser can make is known a moment later.
    await ana.waitForTimeout(2500); if (!(await no.count())) await go.click(); const file = await Promise.race([got, no.waitFor({ timeout: 120000 }).then(() => null, () => null)])
    if (!file) { if (!(await no.count())) throw new Error('no video, and nothing was said'); console.log(`      ${name}: ${await no.textContent()}`); return }
    const b = (await readFile(await file.path())).toString('base64'), v = await ana.evaluate(async (b) => { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], { type: 'video/mp4' })); await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('the video cannot be opened')) }); return [v.videoWidth, v.videoHeight, v.duration] }, b)
    if (v[0] !== 480 || Math.abs(v[1] - 854) > 2 || v[2] < 5) throw new Error(`the video is ${v}`); console.log(`      ${name}: video of ${v[0]} by ${v[1]}, ${v[2].toFixed(1)} s`)
  },
  'sign out': async () => { await ana.goto(`${BASE}/account`); await ana.getByRole('button', { name: 'Sign out', exact: true }).click(); await ana.waitForURL((u) => !u.pathname.startsWith('/account')); const s = await ana.evaluate(async (p) => (await fetch(p)).status, `/api/workspace/projects/${url.split('/').pop()}`); if (s !== 404) throw new Error(`the project answers ${s} after signing out`) },
}
const began = Date.now()
let ok = true
try {
  for (const [what, act] of Object.entries(steps)) { current = what; await act(); done++ }
  current = 'nothing unexpected in the console'
  // The last step asks for a project it may not see, which every browser notes.
  // Firefox also notes every live connection and font (status 2152398850, "aborted") that ends because its page was left.
  const real = problems.filter((x) => !/status of 40[14]|Failed to load resource|(?:connection to|server at) '?ws:\/\/.*\/live|download failed.*status=2152398850/.test(x)); if (real.length) throw new Error([...new Set(real)].slice(0, 8).join('\n  '))
  if (/\[error\]/.test(log)) throw new Error(log)
  console.log(`ok    ${name} ${browser.version()}: ${done} steps, ${((Date.now() - began) / 1000).toFixed(0)} s`)
} catch (e) {
  ok = false
  console.log(`FAIL  ${name} ${browser.version()} at "${current}"\n  ${e.message.split('\n').slice(0, 10).join('\n  ')}\n  ${[...new Set(problems)].slice(0, 6).join('\n  ')}\n  ${log.slice(-600)}`)
  if (process.env.E2E_SHOTS) { await ana.screenshot({ path: `${process.env.E2E_SHOTS}/journey-${name}-ana.png` }).catch(() => {}); await ben.screenshot({ path: `${process.env.E2E_SHOTS}/journey-${name}-ben.png` }).catch(() => {}) }
}
await browser.close(); server.kill(); service.closeAllConnections(); service.close()
await new Promise((ok) => (server.exitCode !== null || server.signalCode ? ok() : server.once('exit', ok)))
rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
process.exit(ok ? 0 : 1)
