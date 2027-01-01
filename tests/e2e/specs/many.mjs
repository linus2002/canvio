import { check, drag, equal, newDesign, objects, ready, saved, screen, state, until } from '../helpers.mjs'

/* 400 elements. The limits are loose, because tests share the computer; the printed times are the interesting part. */
export default async function ({ page }, step) {
  const times = {}
  await step('fill a page with 400 elements', async () => {
    await newDesign(page, 'Social media post')
    await page.evaluate(async () => {
      const list = Array.from({ length: 400 }, (_, i) => {
        const base = { left: (i % 20) * 54 + 6, top: Math.floor(i / 20) * 54 + 6, originX: 'left', originY: 'top', strokeWidth: 0 }
        return i % 4 === 3
          ? { type: 'Textbox', ...base, kind: 'text', text: `T${i}`, fontSize: 18, width: 42, fontFamily: 'Poppins', fill: '#16211d' }
          : { type: 'Rect', ...base, kind: 'shape', width: 42, height: 42, rx: 6, ry: 6, fill: `hsl(${i % 360} 60% 60%)` }
      })
      await window.__editor.addSerialized(list)
      window.__editor.deselect()
    })
    equal((await objects(page)).length, 400, 'elements')
    await page.getByRole('button', { name: 'Layers', exact: true }).click()
    await saved(page)
  })
  await step('dragging stays smooth', async () => {
    await page.evaluate(() => {
      const slow = (window.__frames = []); let last = performance.now()
      const tick = (t) => { slow.push(t - last); last = t; if (window.__frames === slow) requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
    })
    await drag(page, await screen(page, 6 + 21, 6 + 21), await screen(page, 700, 700), 60)
    const frames = await page.evaluate(() => { const f = window.__frames.slice(2).sort((a, b) => a - b); window.__frames = null; return f })
    times.dragFrame = frames[Math.floor(frames.length / 2)]
    check(times.dragFrame < 60, `middle frame ${times.dragFrame.toFixed(0)} ms`)
  })
  await step('saving one change reuses the other 399', async () => {
    const out = await page.evaluate(async () => {
      const { useEditor } = await window.__mod('/src/stores/editor.ts')
      const e = window.__editor
      e.commit()
      const before = useEditor.getState().pages[0].objects
      e.select([before[5].id])
      e.setFill({ type: 'color', color: '#123456' })
      const t = performance.now()
      e.commit()
      const ms = performance.now() - t, after = useEditor.getState().pages[0].objects
      return { ms, shared: after.filter((o) => before.includes(o)).length }
    })
    times.commit = out.ms
    equal(out.shared, 399, 'shared elements')
    check(out.ms < 150, `commit took ${out.ms.toFixed(0)} ms`)
  })
  await step('undo only redraws what changed', async () => {
    const out = await page.evaluate(async () => {
      const e = window.__editor, before = new Set(e.canvas.getObjects())
      const t = performance.now()
      e.undo()
      while (e.loading) await new Promise((r) => setTimeout(r, 1))
      return { ms: performance.now() - t, kept: e.canvas.getObjects().filter((o) => before.has(o)).length }
    })
    times.undo = out.ms
    equal(out.kept, 399, 'objects kept on the canvas')
    check(out.ms < 400, `undo took ${out.ms.toFixed(0)} ms`)
  })
  await step('nothing is left behind after closing the editor', async () => {
    const id = (await state(page)).designId
    await saved(page)
    await page.evaluate(() => { window.__old = new WeakRef(window.__editor) })
    await page.getByRole('link', { name: 'CANVIO home' }).click()
    await until(async () => (await page.getByTestId('stage').count()) === 0, 'editor closed')
    await page.evaluate(() => { window.__editor = null })
    const cdp = await page.context().newCDPSession(page)
    await until(async () => { await cdp.send('HeapProfiler.collectGarbage'); return page.evaluate(() => !window.__old.deref()) }, 'the closed editor is freed from memory')
    await page.goBack()
    await ready(page)
    equal([(await state(page)).designId, (await objects(page)).length], [id, 400], 'reopened')
  })
  if (process.env.E2E_TIMES) console.log(Object.entries(times).map(([k, v]) => `      ${k} ${v.toFixed(1)} ms`).join('\n'))
}
