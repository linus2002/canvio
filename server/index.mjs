// The whole of CANVIO on one address: the built app, accounts, teams, sharing and live editing.
//   npm run build && npm start
// Settings are read from the environment and from .env files. See docs/ENVIRONMENT.md.
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readConfig } from './config.mjs'
import { backup, checkData, restore } from './data.mjs'
import { pictureHosts } from './library/index.mjs'
import { logger } from './log.mjs'
import { site } from './site.mjs'
import { BASE, createWorkspace, isPage } from './workspace/app.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)), kind = process.env.CANVIO_ENV
// The first to name a value wins: the environment, then this machine's files, then the shared ones.
for (const f of ['.env.local', ...(kind && /^[a-z]+$/.test(kind) ? [`.env.${kind}`] : []), '.env']) if (existsSync(join(root, f))) process.loadEnvFile(join(root, f))
const env = process.env, config = readConfig(env), log = logger(config.log)
const dist = join(root, 'dist'), dir = resolve(root, env.CANVIO_DATA_DIR || '.canvio-data')
const [command, value] = process.argv.slice(2)
const leave = (text, code = 1) => { (code ? console.error : console.log)(text); process.exit(code) }

for (const w of config.warnings) log.warn('setting', { note: w })
if (config.errors.length) leave(`CANVIO cannot start with these settings:\n- ${config.errors.join('\n- ')}`)
if (command === 'check-settings') leave(`The settings for ${config.kind} are complete.`, 0)

const summary = (r) => `${r.accounts} accounts, ${r.teams} teams, ${r.projects} projects, ${r.files} files`
try {
  if (command === 'backup') { const r = await backup(dir, resolve(value || join(root, 'backups'))); leave(`${r.ok ? 'Backup made and checked' : `Backup made, but the data has problems:\n- ${r.problems.join('\n- ')}\nIt is`}: ${r.folder}\n${summary(r)}`, r.ok ? 0 : 1) }
  if (command === 'restore') { if (!value) leave('Name the backup folder: npm run restore -- <folder>'); leave(`Restored to ${dir}\n${summary(await restore(resolve(value), dir))}`, 0) }
  if (command === 'check-data') { if (!existsSync(join(dir, 'canvio.db'))) leave(`There is no CANVIO data in ${dir}.`); const r = await checkData(dir, { deep: true }); leave(r.ok ? `No problems found: ${summary(r)}` : `Problems found:\n- ${r.problems.join('\n- ')}`, r.ok ? 0 : 1) }
} catch (e) { leave(e.message) }

const address = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`
// npm run reset-link -- name@example.com : a link to choose a new password, for when email is not set up.
if (command === 'reset-link') {
  const w = createWorkspace({ dir, env, log }), link = w.resetLink(value ?? '')
  w.close()
  leave(link ? `Good for one day, once:\n${(env.CANVIO_PUBLIC_URL || address).replace(/\/+$/, '')}${link}` : 'There is no account with this email address or username.', link ? 0 : 1)
}
// npm run admin -- name@example.com : lets this person look after the element library. Add "off" to end it.
if (command === 'admin') {
  const w = createWorkspace({ dir, env, log }), on = process.argv[4] !== 'off', name = w.setAdmin(value ?? '', on)
  w.close()
  leave(name ? `${name} is ${on ? 'now' : 'no longer'} an administrator of the element library.` : 'There is no account with this email address or username.', name ? 0 : 1)
}
if (command) leave(`There is no command "${command}".`)
if (!existsSync(join(dist, 'index.html'))) leave('Run "npm run build" first.')

const pages = site(dist, { publicUrl: env.CANVIO_PUBLIC_URL ? new URL(env.CANVIO_PUBLIC_URL).origin : '', secure: !!env.CANVIO_PUBLIC_URL?.startsWith('https://'), pictures: pictureHosts(env) })
let work
try { work = createWorkspace({ dir, env, log, address }) } catch (e) { leave(e.message) }

const server = createServer((req, res) => {
  const failed = (e) => { log.error('page failed', { error: e }); if (res.headersSent) res.destroy(); else { res.writeHead(500); res.end() } }
  if (req.url === BASE || req.url.startsWith(`${BASE}/`)) return void work.handle(req, res).catch(failed)
  if (isPage(req.url)) return void work.visit(req, res).catch(failed)
  if (req.url.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' }); return void res.end('{"error":"Not available on this server."}') }
  pages(req, res).catch(failed)
})
server.on('upgrade', (req, socket, head) => { try { if (!work.upgrade(req, socket, head)) socket.destroy() } catch (e) { log.error('live connection failed', { error: e }); socket.destroy() } })
server.on('clientError', (_, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy() })
// Slow senders cannot hold connections open, while a large upload still has an hour.
server.headersTimeout = 20_000
server.requestTimeout = 3_600_000
server.on('error', (e) => { log.error('server failed', { error: e }); work.close(); process.exit(1) })
server.listen(config.port, config.host, () => log.info('started', { address, for: config.kind }))

let closing = false
function stop(code) {
  if (closing) return
  closing = true
  // Everything people did is already on disk. This tidies up and lets open requests finish.
  try { work.close() } catch (e) { log.error('closing failed', { error: e }) }
  server.close(() => process.exit(code))
  setTimeout(() => process.exit(code), 3000).unref()
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { log.info('stopping'); stop(0) })
process.on('unhandledRejection', (e) => log.error('unhandled rejection', { error: e }))
// After this nobody can say what state the program is in, so it ends and is started again.
process.on('uncaughtException', (e) => { log.error('uncaught exception', { error: e }); stop(1) })
