import { existsSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { logger } from '../log.mjs'
import { BASE, createWorkspace, isPage } from './app.mjs'

/** Runs the workspace inside `npm run dev` and `npm run preview`, on the same address as the app. */
export function workspacePlugin(readEnv) {
  const mount = (server) => {
    const env = readEnv(), dir = resolve(server.config.root, env.CANVIO_DATA_DIR || '.canvio-data')
    let work
    // Opened with the first request, so builds and tests that never use it leave nothing behind. Where it
    // was used before, it opens at once: planned posts have to go out whether or not a browser is open.
    const get = () => (work ??= createWorkspace({ dir, env, log: logger({ level: 'warn' }), address: `http://localhost:${server.httpServer?.address()?.port ?? 5173}` }))
    server.middlewares.use((req, res, next) => (req.url === BASE || req.url?.startsWith(`${BASE}/`) || req.url?.startsWith(`${BASE}?`) ? void get().handle(req, res) : isPage(req.url) ? void get().visit(req, res) : next()))
    server.httpServer?.on('upgrade', (req, socket, head) => { if (req.url?.startsWith(`${BASE}/live`)) get().upgrade(req, socket, head) })
    if (!process.env.VITEST) server.httpServer?.on('listening', () => { if (existsSync(join(dir, 'canvio.db'))) get() })
    server.httpServer?.on('close', () => { work?.close(); work = undefined })
  }
  // Vite serves every file in the project folder. The database, the signing secret and backups are in
  // there too, so they are named here next to what Vite already keeps to itself.
  const own = (root = process.cwd()) => {
    const dir = relative(root, resolve(root, readEnv().CANVIO_DATA_DIR || '.canvio-data')).replaceAll('\\', '/')
    // A folder outside the project is out of reach anyway.
    return ['.canvio-*', 'backups', ...(dir && !dir.startsWith('..') && !isAbsolute(dir) ? [dir] : [])].flatMap((d) => [`**/${d}`, `**/${d}/**`])
  }
  const deny = ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/*.{db,db-wal,db-shm}']
  return { name: 'canvio-workspace', config: (c) => ({ server: { fs: { deny: [...deny, ...own(c.root)] }, watch: { ignored: own(c.root) } } }), configureServer: mount, configurePreviewServer: mount }
}
