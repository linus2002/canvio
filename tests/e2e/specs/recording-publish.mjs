import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { BASE, check, equal, media, until, upload } from '../helpers.mjs'
import { ask, person } from '../people.mjs'

/* A recording on a page of its own: making it, what viewers can do, and what comes back. */
const RED = [200, 40, 40], GREEN = [40, 160, 60], like = (a, b, e = 45) => a.every((v, i) => Math.abs(v - b[i]) <= e)
/** The colour in the middle of a video or picture on a page. */
const middle = (page, sel, t) => page.evaluate(async ([sel, t]) => {
  const el = document.querySelector(sel); if (!el) return [-999, 0, 0]
  const c = document.createElement('canvas'); c.width = 64; c.height = 36
  if (t !== undefined) {
    // A picture is only there once it was shown, which is a moment after the jump.
    el.pause(); await new Promise((ok) => { el.requestVideoFrameCallback(function see(_, m) { if (Math.abs(m.mediaTime - t) < 0.1) ok(); else el.requestVideoFrameCallback(see) }); el.currentTime = t })
  } else if (el.decode && !(await el.decode().then(() => true, () => false))) return [-999, 0, 0]
  const g = c.getContext('2d'); g.drawImage(el, 0, 0, 64, 36); return [...g.getImageData(32, 18, 1, 1).data].slice(0, 3)
}, [sel, t])

export default async function (_, step) {
  let ana, browser, guest, url, id
  const shot = (p, n) => (process.env.E2E_SHOTS ? p.waitForTimeout(600).then(() => p.screenshot({ path: `${process.env.E2E_SHOTS}/film-${n}.png` })) : undefined)
  const dialog = () => ana.page.getByRole('dialog', { name: 'Publish' }), card = async () => (await ask(ana.page, 'GET', `/projects/${id}/play`)).body.play
  const trouble = [], visitor = async (o = {}) => { const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...o }), p = await c.newPage(); p.on('pageerror', (e) => trouble.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of 40[134]/.test(m.text())) trouble.push(m.text()) }); return p }
  const change = (fn, arg) => ana.page.evaluate(async ([fn, arg]) => { const { useVideo, change } = await __mod('/src/features/video/store.ts'); change(new Function('doc', 'arg', `return (${fn})(doc, arg)`)(useVideo.getState().doc, arg)) }, [fn.toString(), arg])
  const done = (text) => dialog().getByText(text).waitFor({ timeout: 20000 })
  try {
    await step('a recording is published from Video Studio', async () => {
      ana = await person('Ana Cruz'); browser = await chromium.launch({ channel: 'chrome' })
      await ana.page.goto(BASE)
      const files = await media(ana.page)
      id = await ana.page.evaluate(async ([red, green]) => {
        const { createDesign } = await __mod('/src/stores/library.ts'), { putVideo } = await __mod('/src/features/video/bridge.ts'), hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
        const card = (id, color, name) => ({ id, kind: 'color', color, name, in: 0, out: 2, sourceDuration: 2, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, slide: { page: id } })
        const made = await createDesign({ title: 'How we pack', categoryId: 'recording', kind: 'video', width: 1280, height: 720 })
        await putVideo(made.id, {
          background: '#000000', clips: [card('a', hex(red), 'The box'), card('b', hex(green), 'The label')], audio: [],
          overlays: [{ id: 's', role: 'subtitle', kind: 'text', text: 'Fold it first', start: 0.2, end: 1.8, x: 0.5, y: 0.5, width: 0.9, fontFamily: 'Poppins', fontSize: 120, fontWeight: 700, color: '#ffffff', align: 'center', opacity: 1, rotation: 0, animation: 'none' }],
        })
        return made.id
      }, [RED, GREEN])
      await ana.page.goto(`${BASE}/video/${id}`)
      await ana.page.getByRole('tab', { name: 'Media' }).or(ana.page.getByRole('radio', { name: 'Media', exact: true })).first().click()
      await upload(ana.page, [files['tone.wav']])
      await change((doc) => ({ ...doc }))
      await ana.page.getByRole('button', { name: 'Publish', exact: true }).click(); await dialog().waitFor()
      await dialog().getByRole('button', { name: 'Put online' }).click()
      await done('Anyone with the link');
      await done('1 subtitle, which viewers can switch on and off')
      await done('2 parts that viewers can jump to')
      await dialog().getByLabel('Description').fill('For new people.\nIt takes a minute.')
      await until(async () => like(await middle(ana.page, 'dialog img'), RED), 'the picture before it plays is the first card')
      await dialog().getByLabel('Picture before it plays').fill('3')
      await until(async () => like(await middle(ana.page, 'dialog img'), GREEN), 'another moment, another picture')
      await shot(ana.page, 'dialog')
      await dialog().getByRole('button', { name: 'Publish', exact: true }).click()
     await done('Your page is online');
      url = await dialog().getByLabel('Address of the page').inputValue()
      check(/\/p\/[\w-]{16}$/.test(url), `an address nobody can guess: ${url}`)
      await done('The page shows the latest version.')
      await shot(ana.page, 'online')
    })
    await step('a stranger watches it, without the subtitles burnt in', async () => {
      guest = await visitor(); equal((await guest.goto(url)).status(), 200, 'the page'); equal((await guest.context().cookies()).length, 0, 'no cookies')
      await guest.getByRole('heading', { name: 'How we pack' }).waitFor(); await guest.getByText('It takes a minute.').waitFor()
      await until(() => guest.evaluate(() => document.querySelector('video').readyState > 0), 'the video loads')
      equal(await guest.evaluate(() => { const v = document.querySelector('video'); return [v.videoWidth, v.videoHeight, Math.round(v.duration), v.textTracks[0].cues[0].text, v.textTracks[0].mode] }), [1280, 720, 4, 'Fold it first', 'showing'], 'its size, length and words')
      { const c = await middle(guest, 'video', 1); check(like(c, RED), `no white letters in the picture itself, but ${c}`) }
      const poster = await guest.evaluate(async () => { const i = new Image(); i.src = document.querySelector('video').poster; await i.decode(); i.id = 'poster-check'; document.body.append(i); return i.naturalWidth })
      check(poster >= 1200 && like(await middle(guest, '#poster-check'), GREEN), 'the chosen picture stands before it')
      equal(await guest.getByRole('link', { name: 'Download' }).count(), 0, 'no download unless it is allowed')
      await shot(guest, 'page')
    })
    await step('chapters jump, the speed changes, and watching is counted once', async () => {
      await guest.getByLabel('Speed').selectOption('2')
      await guest.evaluate(() => { const v = document.querySelector('video'); v.muted = true; v.currentTime = 0; return v.play() })
      await until(() => guest.evaluate(() => document.querySelector('video').ended), 'it plays to the end', 15000)
      await guest.getByRole('button', { name: /The label/ }).click()
      check(await guest.evaluate(() => { const v = document.querySelector('video'); return v.currentTime >= 2 && v.playbackRate === 2 }), 'the second part starts at two seconds')
      await until(async () => (await guest.getByRole('button', { name: /The label/ }).getAttribute('aria-current')) === 'true', 'the part that plays is marked')
      await until(async () => { const n = (await ask(ana.page, 'GET', `/projects/${id}/play/numbers`)).body; return n.ended === 1 && n.pages.every((p) => p.n === 1) }, 'each point counted once', 40000)
    })
    await step('the results speak of watching, not of answers', async () => {
      await dialog().getByRole('link', { name: 'Results' }).click()
      await ana.page.getByText('How far people watched').waitFor(); await ana.page.getByText('Saw three quarters').waitFor()
      equal(await ana.page.getByText(/Answers sent|Single answers/).count(), 0, 'nothing about answers')
      await shot(ana.page, 'results')
      await ana.page.getByRole('link', { name: 'Recordings' }).last().click()
      await ana.page.getByLabel('Show').selectOption('live'); await ana.page.getByText('How we pack').first().waitFor()
      await ana.page.getByLabel('Show').selectOption('draft'); await ana.page.getByText('No recordings here').waitFor()
    })
    await step('changing the words keeps the video, changing the picture makes a new one', async () => {
      const before = await card()
      await ana.page.goto(`${BASE}/video/${id}`); await ana.page.getByRole('button', { name: 'Publish', exact: true }).click()
      await done('The page shows the latest version.')
      await dialog().getByLabel('Description').fill('For everybody.'); await dialog().getByText('Let people download the video').click()
      await dialog().getByRole('button', { name: 'Save settings' }).click(); await done('The page shows the latest version.')
      const saved = await card()
      equal([saved.film.hash, saved.film.about, saved.film.download], [before.film.hash, 'For everybody.', true], 'the same video with new words')
      await guest.reload(); const [file] = await Promise.all([guest.waitForEvent('download'), guest.getByRole('link', { name: 'Download' }).click()])
      equal(file.suggestedFilename(), 'How we pack.mp4', 'the name of the file')
      await dialog().getByRole('button', { name: 'Close' }).click()
      await change((doc) => ({ ...doc, clips: doc.clips.map((c) => (c.id === 'a' ? { ...c, color: '#2846d2' } : c)) }))
      await ana.page.getByRole('button', { name: 'Publish', exact: true }).click(); await done('The video has changed since you published it.')
      await dialog().getByRole('button', { name: 'Publish changes' }).click(); await done('The page shows the latest version.')
      check((await card()).film.hash !== before.film.hash, 'a new video')
      await guest.reload(); await until(() => guest.evaluate(() => document.querySelector('video').readyState > 0), 'the new video loads')
      { const c = await middle(guest, 'video', 1); check(like(c, [40, 70, 210]), `with the new colour, not ${c}`) }
    })
    await step('an email takes the picture and the address of the published video', async () => {
      const p = await ana.page.context().newPage()
      await p.goto(`${BASE}/emails`); await p.getByRole('button', { name: 'New email', exact: true }).first().click(); await p.getByTestId('mail-canvas').waitFor({ timeout: 60000 })
      await p.evaluate(async () => { const { add } = await __mod('/src/features/email/store.ts'), { PIECES } = await __mod('/src/features/email/model.ts'); add(PIECES.find((b) => b.id === 'video').make()) })
      await p.getByRole('button', { name: 'Use one of your videos' }).click(); const box = p.getByRole('dialog', { name: 'Choose one of your videos' })
      await box.getByText('Published, so its address comes along').waitFor({ timeout: 20000 }); await box.getByRole('button', { name: /^How we pack/ }).click(); await box.waitFor({ state: 'detached', timeout: 30000 })
      const b = await p.evaluate(async () => (await __mod('/src/features/email/store.ts')).useMail.getState().doc.blocks.find((x) => x.type === 'video')); check(b.pic && b.href === url, `${b.href} is ${url}`)
      await p.close()
    })
    await step('a password, another website, and taking it offline', async () => {
      const site = createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(`<iframe src="${url}" width="640" height="360"></iframe>`) }); await new Promise((ok) => site.listen(0, ok))
      try {
        const there = await visitor(), frame = there.frameLocator('iframe'), at = `http://localhost:${site.address().port}`
        await there.goto(at); trouble.length = 0; equal(await frame.locator('video').count(), 0, 'not inside other websites yet')
        await dialog().getByText('Allow it inside other websites').click(); await dialog().getByRole('button', { name: 'Save settings' }).click(); await done('Code for your website')
        check(/aspect-ratio:1280\/720/.test(await dialog().getByRole('textbox', { name: 'Code for your website' }).inputValue()), 'the code has the shape of the video')
        await there.goto(at); await frame.locator('video').waitFor(); equal(await frame.getByRole('heading').count(), 0, 'only the video inside another website')
      } finally { site.close() }
      await dialog().getByText('With a password').click(); await dialog().getByRole('button', { name: 'Save settings' }).click(); await dialog().getByText('Choose a password first.').waitFor()
      await dialog().locator('#play-password').fill('open sesame'); await dialog().getByRole('button', { name: 'Save settings' }).click(); await done('The page shows the latest version.')
      const shut = await visitor(); await shut.goto(url); equal(await shut.locator('video').count(), 0, 'closed'); check(!(await shut.content()).includes('How we pack'), 'not even its name')
      await shut.getByLabel('Password').fill('open sesame'); await shut.keyboard.press('Enter'); await until(() => shut.evaluate(() => document.querySelector('video')?.readyState > 0), 'the password opens it')
      await dialog().getByRole('button', { name: 'Take offline' }).click(); await done('Your page is offline')
      equal((await guest.goto(url)).status(), 404, 'gone for everybody')
      check(!trouble.length, `no errors on the pages: ${trouble.join('\n')}`)
    })
    await step('stopping halfway leaves nothing behind', async () => {
      await change((doc) => ({ ...doc, clips: doc.clips.map((c) => ({ ...c, out: 240, sourceDuration: 240 })) }))
      const before = (await card()).version
      await dialog().getByRole('button', { name: 'Publish changes' }).click(); await dialog().getByText(/Making the video/).first().waitFor({ timeout: 20000 })
      await dialog().getByRole('button', { name: 'Close' }).click(); await ana.page.getByText('The video is not on its page yet.').waitFor()
      await ana.page.getByRole('button', { name: 'Stop', exact: true }).click(); await dialog().waitFor({ state: 'hidden' })
      equal((await card()).version, before, 'the page is as it was')
    })
  } catch (e) { if (ana) await shot(ana.page, 'failed').catch(() => undefined); throw e } finally { await browser?.close(); await ana?.close?.() }
}
