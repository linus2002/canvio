import { open } from './helpers.mjs'

/* A spec exports `options` and `default(session, step)`. Steps run in order and stop at the first failure. */
const file = process.argv[2]
const mod = await import(`./specs/${file}`)
const s = await open(mod.options)
const began = Date.now()
let current = 'start', count = 0, ok = true
const step = async (name, fn) => {
  const start = Date.now()
  current = name; await fn(); count++
  if (process.env.E2E_TIMES) console.log(`  ${((Date.now() - start) / 1000).toFixed(1).padStart(5)} s  ${name}`)
}
try {
  await mod.default(s, step)
  current = 'no errors in the browser console'
  if (s.errors.length) throw new Error([...new Set(s.errors)].join('\n    '))
  console.log(`ok    ${file} (${count} steps, ${((Date.now() - began) / 1000).toFixed(1)} s)`)
} catch (e) {
  ok = false
  console.log(`FAIL  ${file} at "${current}"\n    ${e.message.split('\n').slice(0, 12).join('\n    ')}`)
  const at = e.stack?.match(/specs\/[^)\s]+:\d+/)?.[0]
  if (at) console.log(`    at ${at}`)
  if (s.errors.length) console.log(`    console: ${[...new Set(s.errors)].slice(0, 5).join('\n    ')}`)
  if (process.env.E2E_SHOTS) await s.page.screenshot({ path: `${process.env.E2E_SHOTS}/${file}.png` }).catch(() => {})
}
await s.browser.close()
process.exit(ok ? 0 : 1)
