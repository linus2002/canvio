import { BASE, check, equal, until } from '../helpers.mjs'
import { content, going, noCountdown, options, prepare, session, stored } from '../recorder.mjs'

export { options }
const COLOURS = { One: [200, 40, 40], Two: [40, 160, 60], Three: [40, 70, 210] }, hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
const like = (a, b, e = 40) => a.every((v, i) => Math.abs(v - b[i]) <= e)

/** The colour of every picture of a stored video that is on screen between two moments, left of the middle where no camera is. Read with the decoder that downloads use, because a player skips pictures when the computer is busy. */
const colours = (page, id, from, to) => page.evaluate(async ([id, from, to]) => {
  const { local, files } = await __mod('/src/services/storage.ts'), blob = await files.get((await local.get('assets', id)).fileRef)
  const mb = await import(/"([^"]*mediabunny[^"]*)"/.exec(await (await fetch('/src/features/recording/finish.ts')).text())[1])
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) }), out = []
  for await (const { canvas, timestamp } of new mb.CanvasSink(await input.getPrimaryVideoTrack(), { width: 64, height: 36, fit: 'fill' }).canvases(from, to - 0.001)) out.push({ t: timestamp, c: [...canvas.getContext('2d').getImageData(16, 9, 1, 1).data].slice(0, 3) })
  input.dispose()
  return out
}, [id, from, to])

export default async function ({ page, ctx }, step) {
  await prepare(ctx, page)
  let deck, made, first

  await step('pick a presentation to record', async () => {
    await page.goto(BASE)
    deck = await page.evaluate(async (colours) => {
      const { createDesign, blankPage } = await __mod('/src/stores/library.ts')
      const pages = colours.map(([name, color], i) => ({ ...blankPage(i + 1), name, notes: `Say this about ${name}`, background: { type: 'color', color }, transition: 'none' }))
      pages.splice(2, 0, { ...blankPage(9), name: 'Secret', hidden: true, background: { type: 'color', color: '#000000' } })
      return (await createDesign({ title: 'Quarter in short', categoryId: 'presentation', width: 1920, height: 1080, pages })).id
    }, Object.entries(COLOURS).map(([n, c]) => [n, hex(c)]))
    await page.goto(`${BASE}/recordings`)
    await page.getByRole('button', { name: /Presentation with camera/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Quarter in short/ }).click()
    await page.waitForURL(new RegExp(`/record\\?design=${deck}`))
    await until(async () => (await page.getByTestId('slide').first().textContent()) === '1 of 3', 'three slides, the hidden one is left out')
    equal(await page.evaluate(() => window.__streams.length), 0, 'no camera or microphone was opened')
  })

  await step('present with the keys, see the notes, pause, and stop', async () => {
    await page.getByRole('region', { name: 'Camera' }).getByRole('button', { name: 'Turn camera on' }).click()
    await page.getByRole('switch', { name: 'Mirror' }).waitFor()
    await page.getByRole('switch', { name: 'Record my voice' }).dispatchEvent('click')
    await until(() => page.getByRole('region', { name: 'Microphone' }).getByTestId('level').getAttribute('data-heard').then((v) => v === 'true'), 'the microphone is heard')
    await noCountdown(page)
    await page.getByRole('button', { name: 'Start recording' }).click()
    await until(async () => (await session(page)).seconds >= 3, 'three seconds')
    equal(await page.getByTestId('notes').textContent(), 'Say this about One', 'the notes of the slide')
    await page.keyboard.press('ArrowRight')
    equal(await page.getByTestId('notes').textContent(), 'Say this about Two', 'the notes follow')
    await until(async () => (await session(page)).seconds >= 5, 'two more')
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Resume' }).click()
    await until(async () => (await session(page)).seconds >= 7, 'two more after the pause')
    await page.keyboard.press('PageDown')
    await until(async () => (await session(page)).seconds >= 10, 'the last slide')
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.getByRole('region', { name: 'Slides' }).waitFor({ timeout: 60000 })
    equal(await going(page), 0, 'camera and microphone are let go')
    const s = await stored(page)
    equal([s.designs.length, s.drafts, s.pieces], [1, 0, 0], 'one project, and no loose pieces')
    made = s.designs[0]
  })

  await step('every slide is a clip, and no clip starts on the slide before', async () => {
    const d = (first = await content(page, made.id))
    equal(d.clips.map((c) => c.name), ['One', 'Two', 'Three'], 'clips')
    equal([d.deck.id, d.overlays.length, d.audio.length], [deck, 1, 1], 'with the camera and the voice on rows of their own')
    let bad = 0
    for (const c of d.clips) {
      const seen = await colours(page, c.assetId, c.in, c.out), wrong = seen.filter((f) => !like(f.c, COLOURS[c.name]))
      console.log(`        ${c.name}: ${c.in.toFixed(4)} to ${c.out.toFixed(4)}, ${seen.length} pictures from ${seen[0]?.t.toFixed(4)}, wrong at ${wrong.map((f) => f.t.toFixed(3)).join(' ') || 'none'}`)
      bad += wrong.length + (seen.length > 5 ? 0 : 1)
    }
    equal(bad, 0, 'pictures of another slide')
  })

  await step('play one slide, then record it again', async () => {
    const list = page.getByRole('region', { name: 'Slides' })
    equal(await list.getByRole('listitem').count(), 3, 'three parts')
    await page.evaluate(() => { window.__streams = [] })
    await list.getByRole('button', { name: 'Record Two again, part 2' }).click()
    await page.waitForURL(/into=.*clip=/)
    await page.getByRole('button', { name: 'Start recording' }).waitFor()
    await until(() => page.evaluate(async () => { const { useSession } = await __mod('/src/features/recording/session.ts'); const s = useSession.getState(); return s.deck?.pages[s.slide]?.name === 'Two' }), 'it opens on that slide')
    const on = page.getByRole('region', { name: 'Camera' }).getByRole('button', { name: 'Turn camera on' })
    if (await on.count()) await on.click()
    await page.getByRole('switch', { name: 'Mirror' }).waitFor()
    await noCountdown(page)
    await page.getByRole('button', { name: 'Start recording' }).click()
    await until(async () => (await session(page)).seconds >= 6, 'a longer take')
    await page.keyboard.press('ArrowRight')
    equal((await page.getByTestId('notes').textContent()), 'Say this about Two', 'the other slides stay out of it')
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.getByText('The new take is in its place.').waitFor({ timeout: 60000 })
    const d = await content(page, made.id), total = (v) => v.clips.reduce((n, c) => n + c.out - c.in, 0)
    equal(d.clips.map((c) => c.name), ['One', 'Two', 'Three'], 'the same order')
    check(d.clips[1].assetId !== first.clips[1].assetId && d.clips[0].assetId === first.clips[0].assetId && d.clips[2].assetId === first.clips[2].assetId, 'only the middle one is new')
    check(total(d) > total(first) + 1, `longer: ${total(first)} then ${total(d)}`)
    const end = (v) => Math.max(...v.overlays.map((o) => o.end))
    check(Math.abs(end(d) - total(d)) < 0.6, `the camera goes on to the end: ${end(d)} of ${total(d)}`)
    const row = [...d.overlays].sort((a, b) => a.start - b.start)
    for (let i = 1; i < row.length; i++) check(row[i].start >= row[i - 1].end - 0.05, 'camera parts do not overlap')
    equal((await stored(page)).designs.length, 1, 'still one project')
    equal(await going(page), 0, 'everything is let go')
  })

  await step('go back to the old take', async () => {
    await page.getByRole('button', { name: 'Use the old take' }).click()
    await page.getByText('The new take is in its place.').waitFor({ state: 'detached' })
    const d = await content(page, made.id)
    equal(d.clips.map((c) => [c.assetId, c.in, c.out]), first.clips.map((c) => [c.assetId, c.in, c.out]), 'as it was')
  })

  await step('start from the File menu of the presentation', async () => {
    await page.goto(`${BASE}/design/${deck}`)
    await page.waitForFunction(() => window.__editor && !window.__editor.loading)
    await page.getByRole('button', { name: 'File menu' }).or(page.getByRole('button', { name: 'Menu', exact: true })).first().click()
    await page.getByRole('menuitem', { name: 'Record while presenting' }).click()
    await page.waitForURL(/\/record\?design=/)
    await until(async () => (await page.getByTestId('slide').first().textContent()) === '1 of 3', 'the slides are there')
  })
}
