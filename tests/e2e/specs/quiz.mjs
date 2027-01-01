import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BASE, check, download, equal, ready, saved, state, until } from '../helpers.mjs'

/* Quizzes, questionnaires and lessons: making the questions, answering them, and what comes out. */
export default async function ({ page, ctx }, step) {
  // A page change lasts half a second: a picture should show what comes after it.
  const shot = (n) => (process.env.E2E_SHOTS ? page.waitForTimeout(700).then(() => page.screenshot({ path: `${process.env.E2E_SHOTS}/quiz-${n}.png` })) : undefined)
  const side = page.getByRole('complementary', { name: 'Interact', exact: true }), left = page.getByRole('region', { name: 'Interact', exact: true }), show = page.getByRole('dialog', { name: 'Preview' }), player = show.getByTestId('player')
  // What a question says is also read out, in a place nobody sees; this looks at what is seen.
  const say = (t, o) => player.locator('.q').getByText(t, o)
  const at = () => page.evaluate(() => document.querySelector('[data-testid="player"]').player?.state())
  const preview = async () => { await page.getByRole('banner').getByRole('button', { name: 'Preview' }).first().click(); await player.getByRole('region').waitFor({ timeout: 30000 }) }
  const close = () => show.getByRole('button', { name: 'Close preview' }).click()
  const next = async () => { const n = (await at()).at; await player.getByRole('button', { name: 'Next page' }).click(); await until(async () => (await at()).at === n + 1, 'the next page') }
  const go = (id) => page.evaluate((p) => document.querySelector('[data-testid="player"]').player.go(p), id)
  const begin = async (name) => { await page.goto(`${BASE}/interactive`); await page.getByRole('button', { name: new RegExp(`^${name}`) }).click(); await page.waitForURL(/\/design\//); await ready(page, 30000) }
  const setPlay = (p) => page.evaluate((x) => { const s = window.__editor; return window.__mod('/src/stores/editor.ts').then(({ useEditor }) => s.setPlay({ ...useEditor.getState().base.play, ...x })) }, p)

  await step('a new quiz works at once: answers, what is right, and why', async () => {
    await begin('Quiz')
    await preview()
    await player.getByRole('button', { name: 'Start the quiz' }).click()
    await say('Which is the largest ocean?').waitFor()
    await player.getByRole('button', { name: 'Check' }).click()
    await say('Give your answer first.').waitFor()
    await say('Indian Ocean').click()
    await player.getByRole('button', { name: 'Check' }).click()
    await say('Not quite.').waitFor()
    await say('The Pacific covers about a third').waitFor()
    check(await player.getByRole('radio', { name: /Arctic/ }).isDisabled(), 'an answer that was checked stays')
    await shot('answered')
    await next()
    await player.getByRole('radio', { name: /True/ }).focus()
    await page.keyboard.press('ArrowDown')
    equal((await at()).at, 2, 'arrow keys in the choices do not turn the page')
    await page.keyboard.press('ArrowUp')
    await player.getByRole('button', { name: 'Check' }).last().click()
    await say('That is right.').last().waitFor()
  })

  await step('the end says what is missing, then the score, and people can try again', async () => {
    await next(); await next()
    await player.getByRole('button', { name: 'See my result' }).click()
    await say('1 question still needs an answer.').waitFor()
    await player.getByRole('button', { name: 'Take me there' }).click()
    await until(async () => (await at()).at === 3, 'the open question')
    // Put in order with the buttons only.
    for (const [i, name] of ['Moon', 'Earth', 'Jupiter', 'Sun'].entries()) for (let n = 0; n < 5; n++) {
      const list = await player.getByRole('listitem').allInnerTexts(), now = list.findIndex((t) => t.startsWith(name))
      if (now === i) break
      await player.getByRole('button', { name: `Move ${name} up` }).click()
    }
    await player.getByRole('button', { name: 'Check' }).last().click()
    await say('That is right.').last().waitFor()
    await next()
    await player.getByRole('button', { name: 'See my result' }).click()
    await say('67%').waitFor()
    await say('2 of 3 points').waitFor()
    await say('You passed').waitFor()
    await say('Your answer: Indian Ocean. Right answer: Pacific Ocean.').waitFor()
    await say('This is a preview, so nothing was sent.').waitFor()
    equal((await at()).result.pass, true, 'passed')
    await shot('result')
    await player.getByRole('button', { name: 'Try again' }).click()
    await until(async () => { const s = await at(); return s.at === 0 && !s.result && !s.answered }, 'a new start')
  })

  await step('on a phone the questions are large enough to read and press', async () => {
    await show.getByRole('radio', { name: 'Phone' }).click()
    await player.getByRole('region').waitFor()
    await next()
    const m = await page.evaluate(() => { const r = document.querySelector('[data-testid="player"]').shadowRoot, q = [...r.querySelectorAll('.q')].find((x) => x.getClientRects().length), o = q.querySelector('.opt'); let k = 1; for (let n = o; n; n = n.parentElement) { const t = getComputedStyle(n).transform; if (t !== 'none') k *= new DOMMatrix(t).a } return { font: parseFloat(getComputedStyle(o).fontSize) * k, tall: o.offsetHeight * k, wide: r.querySelector('.deck').scrollWidth <= r.querySelector('.deck').clientWidth } })
    check(m.font >= 13 && m.tall >= 32 && m.wide, `readable: ${JSON.stringify(m)}`)
    await shot('phone')
    await close()
  })

  const kinds = ['One answer', 'Several answers', 'True or false', 'Yes or no', 'Picture choice', 'Dropdown list', 'Short answer', 'Long answer', 'Number', 'Email address', 'Date', 'Fill the blanks', 'Matching', 'Put in order', 'Finish and result', 'Flashcards', 'Fold-out panels', 'Progress list', 'Counting number', 'Chart to explore']
  await step('every kind can be added, and is as large when played as it is drawn', async () => {
    const pages = []
    for (const k of kinds) {
      const before = (await state(page)).pages.length
      await page.evaluate(() => window.__editor.addPage())
      await until(async () => (await state(page)).pages.length === before + 1, 'a page')
      await left.getByRole('button', { name: new RegExp(`^${k}`) }).click()
      await until(() => page.evaluate(() => window.__editor.canvas.getObjects().length === 1), k)
      const d = await page.evaluate(() => { const o = window.__editor.canvas.getObjects()[0]; return { w: o.width * o.scaleX - o.block.w, h: o.height * o.scaleY - o.block.h, size: o.block.size } })
      pages.push({ id: (await state(page)).pageId })
      check(Math.abs(d.w) < 1.5 && Math.abs(d.h) < 1.5, `${k} keeps to its box: ${JSON.stringify(d)}`)
    }
    await saved(page)
    await preview()
    const over = []
    for (const [i, p] of pages.entries()) {
      await go(p.id)
      await until(async () => (await at()).page === p.id, kinds[i])
      await page.waitForTimeout(60)
      const m = await page.evaluate((id) => { const q = document.querySelector('[data-testid="player"]').shadowRoot.querySelector(`[data-page="${id}"] .q`); return { more: q.scrollHeight - q.clientHeight, size: parseFloat(getComputedStyle(q).fontSize), last: Math.max(...[...q.children].filter((x) => x.offsetHeight && !x.classList.contains('sr')).map((x) => x.offsetTop + x.offsetHeight)), h: q.clientHeight } }, p.id)
      // What is drawn and what is played may differ by less than one line.
      if ((m.more > 2 && kinds[i] !== 'Progress list') || (i < 14 && m.h - m.last > m.size * 3.4)) over.push(`${kinds[i]} ${JSON.stringify(m)}`)
    }
    equal(over, [], 'drawings of another size')
    await shot('kinds')
    await close()
  })

  let asked
  await step('a question is changed in the side panel, and another one depends on it', async () => {
    await begin('Quiz')
    const s = await state(page)
    await page.evaluate((p) => window.__editor.goToPage(p), s.pages[1].id)
    await until(() => page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => x.block); if (!o) return false; window.__editor.select([o.id]); return true }), 'the question')
    await page.getByRole('button', { name: 'Interact', exact: true }).last().click()
    await side.getByRole('textbox', { name: 'Question', exact: true }).fill('Do you have a garden?')
    await side.getByLabel('Choice 1', { exact: true }).fill('Yes')
    await side.getByLabel('Choice 2', { exact: true }).fill('No')
    await side.getByRole('button', { name: 'Remove choice 4' }).click()
    await side.getByRole('button', { name: 'Remove choice 3' }).click()
    await side.getByRole('switch', { name: /Has a right answer/ }).uncheck({ force: true })
    await side.getByRole('switch', { name: /Mix the choices/ }).uncheck({ force: true })
    const block = async (i) => (await state(page)).pages[i].objects.map((o) => o.block ?? (o.type === 'Block' ? o.spec : null)).find(Boolean)
    await until(async () => { const b = await block(1); return b.title === 'Do you have a garden?' && b.options.length === 2 && !b.graded && !b.shuffle }, 'the changes')
    asked = (await state(page)).pages[1].objects.find((o) => o.block).id
    await page.evaluate((p) => window.__editor.goToPage(p), s.pages[2].id)
    await until(() => page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => x.block?.title.startsWith('Antarctica')); if (!o) return false; window.__editor.select([o.id]); return true }), 'the second question')
    await side.getByRole('combobox', { name: 'Ask it' }).selectOption(asked)
    await side.getByRole('combobox', { name: 'and the answer was' }).selectOption({ label: 'Yes' })
    await side.getByRole('switch', { name: /Say right away/ }).uncheck({ force: true })
    await until(async () => { const b = await block(2); return b.when?.id === asked && b.when.is && b.tell === false }, 'the condition')
    await shot('panel')
    await page.keyboard.press('Escape')
    await saved(page)
  })

  await step('it is asked only after that answer, people are held until they answer, and time runs out', async () => {
    await setPlay({ gate: true, minutes: 0.12 })
    await side.getByText('Still to finish').waitFor({ state: 'hidden' })
    await preview()
    await next()
    await player.getByRole('button', { name: 'Next page' }).click()
    await say('Please answer this one first.').waitFor()
    equal((await at()).at, 1, 'held')
    await player.getByRole('timer').waitFor()
    await say('No', { exact: true }).click()
    await next()
    equal(await say('Antarctica is a desert.').count(), 1, 'there, but')
    check(!(await say('Antarctica is a desert.').isVisible()), 'not asked after No')
    await player.getByRole('button', { name: 'Previous page' }).click()
    await say('Yes', { exact: true }).click()
    await next()
    check(await say('Antarctica is a desert.').isVisible(), 'asked after Yes')
    equal(await player.getByRole('button', { name: 'Check' }).filter({ visible: true }).count(), 0, 'nothing is given away')
    await say('True', { exact: true }).filter({ visible: true }).click()
    await until(async () => (await at()).result, 'the time is up', 12000)
    const r = (await at()).result
    equal([r.timed, r.points, r.of], [true, 1, 2], 'what was answered in time counts')
    await say(/Time is up\./).waitFor()
    await shot('timed')
    await close()
    await setPlay({ gate: false, minutes: 0 })
    await saved(page)
  })

  await step('a lesson: panels, cards and matching, with progress', async () => {
    await begin('Lesson')
    await preview()
    await say('0 of 3 done').waitFor()
    await player.getByRole('button', { name: 'Begin' }).click()
    await say('Buenos días').click()
    await say('Good morning, until about noon.').waitFor()
    await say('Hola', { exact: true }).click()
    await until(async () => !(await say('Good morning, until about noon.').isVisible()), 'one panel at a time')
    await next()
    await say('Hello', { exact: true }).click()
    await say('Hola', { exact: true }).filter({ visible: true }).waitFor()
    for (let i = 0; i < 4; i++) await player.getByRole('button', { name: 'I know it' }).click()
    await say('You know all 4 cards').waitFor()
    await next()
    for (const [a, b] of [['Hello', 'Hola'], ['Good morning', 'Buenos días'], ['Good evening', 'Buenas noches']]) await player.getByRole('combobox', { name: `What goes with ${a}` }).selectOption({ label: b })
    await player.getByRole('button', { name: 'Check' }).click()
    await say('That is right.').waitFor()
    await player.getByRole('region').focus()
    await page.keyboard.press('Home')
    await say('3 of 3 done').waitFor()
    await shot('lesson')
  })

  await step('a downloaded lesson remembers where somebody was', async () => {
    await show.getByRole('button', { name: 'Download' }).click()
    const f = await download(page, () => page.getByRole('menuitem', { name: /One web page/ }).click()), file = join(mkdtempSync(join(tmpdir(), 'canvio-play-')), 'lesson.html')
    writeFileSync(file, f.data)
    const alone = await ctx.newPage(), wrong = []
    alone.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()) })
    alone.on('pageerror', (e) => wrong.push(e.message))
    await alone.goto(pathToFileURL(file).href)
    await alone.locator('.q').getByText('0 of 3 done').waitFor()
    await alone.getByRole('button', { name: 'Begin' }).click()
    await alone.getByText('When to say what').first().waitFor({ state: 'attached' })
    await alone.reload()
    await alone.locator('.q').getByText('1 of 3 done').waitFor()
    equal(wrong, [], 'problems on the page')
    await alone.close()
    await close()
  })
}
