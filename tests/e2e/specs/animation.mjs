import { check, drag, equal, exportAs, film, near, objects, ready, saved, startStudio, state, until } from '../helpers.mjs'

/* A purple square that enters, moves and changes colour with keyframes, then leaves as a film. */
export default async function ({ page }, step) {
  const timeline = page.getByRole('region', { name: 'Animation timeline' })
  const square = async () => (await state(page)).pages[0].objects.find((o) => o.kind === 'shape')
  const seek = (t) => page.evaluate((t) => window.__editor.motion.seek(t), t)
  const place = () => page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => x.kind === 'shape'), c = o.getCenterPoint(); return { x: c.x, y: c.y, angle: o.angle, opacity: o.opacity, fill: o.fill } })

  await step('open a blank animation with its timeline', async () => {
    await startStudio(page, 'animation', 'Square')
    check(page.url().includes('/animation/'), page.url())
    await timeline.waitFor()
    await page.keyboard.press('r')
    await until(async () => (await objects(page)).length === 1, 'a square')
  })
  await step('every entrance changes the real element', async () => {
    const names = await page.evaluate(async () => (await window.__mod('/src/features/animation/engine.ts')).EFFECTS.map((e) => e.value).filter((v) => v !== 'none'))
    for (const n of ['fade', 'bounce', 'zoom', 'slide', 'spin', 'pop', 'rise', 'pan', 'pulse']) check(names.includes(n), `${n} is offered`)
    const same = await page.evaluate(async (names) => {
      const e = window.__editor, o = e.canvas.getObjects()[0], look = () => JSON.stringify([o.getCenterPoint(), o.scaleX, o.scaleY, o.angle, o.opacity, !!o.clipPath].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)))
      const still = look(), bad = []
      for (const effect of names) {
        e.motion.set([o.id], { animation: { effect, delay: 0.2, duration: 1 } })
        e.motion.seek(0.35)
        if (look() === still) bad.push(`${effect} does nothing`)
        e.motion.seek(null)
        if (look() !== still) bad.push(`${effect} leaves the element changed`)
      }
      e.motion.clear([o.id])
      return bad
    }, names)
    equal(same, [], 'entrances')
  })
  await step('keyframes from the timeline move, turn and recolour', async () => {
    await seek(0)
    await timeline.getByRole('button', { name: 'Add keyframe', exact: true }).click()
    await seek(2)
    await timeline.getByRole('button', { name: 'Add keyframe', exact: true }).click()
    await page.evaluate(() => { const e = window.__editor, o = e.canvas.getObjects()[0]; e.motion.patchKey(o.id, 1, { dx: 300, dy: 0, angle: 90, fill: '#ff4fcb' }) })
    const o = await square().then(async () => until(async () => ((await square())?.keys?.length === 2 && (await square())), 'two keyframes'))
    equal(o.keys.map((k) => k.at), [0, 2], 'times')
    await seek(0); const a = await place()
    await seek(1); const b = await place()
    await seek(2); const c = await place()
    check(Math.abs(c.x - a.x - 300) < 1 && b.x > a.x + 20 && b.x < c.x - 20, `moves ${a.x} ${b.x} ${c.x}`)
    check(Math.abs(c.angle - 90) < 0.5, `turns to ${c.angle}`)
    check(a.fill !== c.fill && b.fill !== a.fill && b.fill !== c.fill, `colours ${a.fill} ${b.fill} ${c.fill}`)
  })
  await step('drag a keyframe, duplicate one, delete one, undo', async () => {
    const k = await timeline.getByRole('button', { name: 'Keyframe at 2.00 seconds' }).boundingBox(), first = await timeline.getByRole('button', { name: 'Keyframe at 0.00 seconds' }).boundingBox()
    const perSecond = (k.x - first.x) / 2, y = k.y + k.height / 2, x = k.x + k.width / 2
    await drag(page, { x, y }, { x: x - perSecond * 0.5, y })
    await until(async () => (await square()).keys[1].at === 1.5, 'moved to 1.5 seconds')
    await timeline.getByRole('button', { name: 'Duplicate keyframe' }).click()
    await until(async () => (await square()).keys.length === 3, 'duplicated')
    await timeline.getByRole('button', { name: 'Delete keyframe' }).click()
    await until(async () => (await square()).keys.length === 2, 'deleted')
    await page.keyboard.press('Control+z')
    await until(async () => (await square()).keys.length === 3, 'undone')
    await page.keyboard.press('Control+Shift+z')
    await until(async () => (await square()).keys.length === 2, 'redone')
  })
  await step('enter, leave and repeat from the panel', async () => {
    await page.getByRole('button', { name: 'Animate' }).first().click()
    await page.getByRole('button', { name: 'Pop', exact: true }).click()
    await until(async () => (await square()).animation?.effect === 'pop', 'entrance')
    await page.getByRole('radio', { name: 'Leave' }).or(page.getByRole('tab', { name: 'Leave' })).first().click()
    await page.getByRole('button', { name: 'Fade', exact: true }).click()
    await until(async () => (await square()).exit?.effect === 'fade', 'exit')
    await page.getByRole('radio', { name: 'Repeat' }).or(page.getByRole('tab', { name: 'Repeat' })).first().click()
    await page.getByRole('button', { name: 'Pulse', exact: true }).click()
    await until(async () => (await square()).loop?.effect === 'pulse', 'repeat')
  })
  await step('play runs the playhead and leaves the design as it was', async () => {
    await seek(null)
    const before = JSON.stringify(await square())
    await timeline.getByRole('button', { name: 'Play animation' }).click()
    const t = await until(async () => { const v = await page.evaluate(async () => (await window.__mod('/src/stores/editor.ts')).useEditor.getState().time); return v > 0.4 && v }, 'playing')
    check(t > 0, 'time runs')
    await timeline.getByRole('button', { name: 'Pause animation' }).click()
    await seek(null)
    equal(JSON.stringify(await square()), before, 'saved element')
  })
  await step('saved and there again after a refresh', async () => {
    await saved(page)
    await page.reload()
    await ready(page)
    const o = await square()
    equal([o.animation.effect, o.exit.effect, o.loop.effect, o.keys.length], ['pop', 'fade', 'pulse', 2], 'animation')
    await timeline.waitFor()
  })
  await step('MP4, WebM and GIF show the movement', async () => {
    await page.evaluate(() => {
      const e = window.__editor, o = e.canvas.getObjects()[0]
      e.select([o.id]); e.motion.clear([o.id]); e.transform({ left: 440, top: 440, width: 200 }); e.setFill({ type: 'color', color: '#7100d6' })
      e.motion.set([o.id], { keys: [{ at: 0, dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1, ease: 'linear' }, { at: 1.6, dx: 400, dy: 0, scale: 1, angle: 0, opacity: 1, ease: 'linear' }] })
      e.patchPage(e.pageId ?? undefined, {})
    }).catch(() => undefined)
    await page.getByRole('spinbutton', { name: 'Animation length' }).or(page.getByLabel('Animation length')).first().fill('2')
    await page.keyboard.press('Enter')
    await until(async () => (await state(page)).pages[0].duration === 2, 'two seconds')
    const purple = [113, 0, 214], white = [255, 255, 255]
    for (const [name, type] of [['MP4', 'video/mp4'], ['WEBM', 'video/webm']]) {
      const f = await exportAs(page, name === 'WEBM' ? 'WebM' : name, (d) => d.getByLabel('Size').fill('0.5')).catch(async () => { throw new Error(`${name} did not download`) })
      const v = await film(page, f.data, type, [0.05, 1.8])
      equal([v.width, v.height], [540, 540], `${name} size`)
      check(Math.abs(v.duration - 2) < 0.15, `${name} lasts ${v.duration}`)
      check(near(v.at[0], purple) && near(v.at[1], white), `${name} moves: ${JSON.stringify(v.at)}`)
    }
    const g = await exportAs(page, 'GIF', (d) => d.getByLabel('Size').fill('0.5'))
    equal(g.data.subarray(0, 3).toString(), 'GIF', 'signature')
  })
}
