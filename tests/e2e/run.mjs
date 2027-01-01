import { spawn } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { KEYS, platforms } from '../platforms.mjs'

/* Runs every spec file in its own browser, side by side. Pass a word to run only matching files. */
const filter = process.argv[2] ?? ''
let server, data, outside
if (!process.env.E2E_URL) {
  // Accounts made by the tests never end up in your own workspace.
  data = await mkdtemp(join(tmpdir(), 'canvio-e2e-'))
  // Posts made by the tests go to stand-ins, never to a real platform.
  outside = await platforms(5196)
  Object.assign(process.env, { CANVIO_DATA_DIR: data, CANVIO_SIGNUPS_PER_HOUR: '1000', CANVIO_SOCIAL_TEST_HOST: outside.url, ...KEYS })
  server = await createServer({ server: { port: 5198, strictPort: true }, logLevel: 'error' })
  await server.listen()
  process.env.E2E_URL = 'http://localhost:5198'
}
const dir = new URL('./specs/', import.meta.url)
const files = (await readdir(dir)).filter((f) => f.endsWith('.mjs') && f.includes(filter))
const run = (f) => new Promise((resolve) => {
  const p = spawn(process.execPath, [new URL('./spec.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), f], { env: process.env })
  let out = ''
  p.stdout.on('data', (d) => { out += d })
  p.stderr.on('data', (d) => { out += d })
  p.on('exit', (code) => { console.log(out.trimEnd()); resolve(code === 0) })
})
const queue = [...files], results = []
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) results.push(await run(queue.shift())) }))
await server?.close()
await outside?.stop()
if (data) await rm(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
const failed = results.filter((ok) => !ok).length
console.log(failed ? `\n${failed} of ${files.length} spec files failed` : `\nAll ${files.length} spec files passed`)
process.exit(failed ? 1 : 0)
