import { createHash } from 'node:crypto'
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { SCHEMA } from './workspace/db.mjs'

/* Copies of everything the server keeps, and the way back. */

const LIBRARY = ' UNION SELECT hash FROM library_items WHERE hash IS NOT NULL UNION SELECT thumb FROM library_items WHERE thumb IS NOT NULL'
const USED = `SELECT picture AS h FROM users WHERE picture IS NOT NULL UNION SELECT logo FROM teams WHERE logo IS NOT NULL UNION SELECT thumbnail FROM projects WHERE thumbnail IS NOT NULL
  UNION SELECT hash FROM assets UNION SELECT thumb FROM assets WHERE thumb IS NOT NULL`
const PAGES = ' UNION SELECT hash FROM play_files UNION SELECT hash FROM play_uploads'
const place = (dir, hash) => join(dir, 'files', hash.slice(0, 2), hash)
const digest = async (file) => { const h = createHash('sha256'); for await (const c of createReadStream(file)) h.update(c); return h.digest('hex') }

/** Looks for damage without changing anything. `deep` also reads every file and compares it with its name. */
export async function checkData(dir, { deep = false } = {}) {
  const problems = [], db = new DatabaseSync(join(dir, 'canvio.db'), { readOnly: true })
  try {
    const whole = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check)
    if (whole.length !== 1 || whole[0] !== 'ok') problems.push(...whole.slice(0, 10).map((x) => `Database: ${x}`))
    for (const r of db.prepare('PRAGMA foreign_key_check').all().slice(0, 10)) problems.push(`Database: a row in ${r.table} points to something in ${r.parent} that is gone`)
    const lost = db.prepare("SELECT COUNT(*) AS n FROM projects p WHERE NOT EXISTS (SELECT 1 FROM project_docs d WHERE d.project_id = p.id)").get().n
    if (lost) problems.push(`${lost} projects have no content`)
    // A copy made by an older release has no element library yet.
    const newer = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'library_items'").get()
    const pages = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'plays'").get()
    const list = db.prepare(USED + (newer ? LIBRARY : '') + (pages ? PAGES : '')).all().map((r) => r.h)
    for (const h of list) if (!existsSync(place(dir, h))) problems.push(`File ${h.slice(0, 12)} is missing`); else if (deep && (await digest(place(dir, h))) !== h) problems.push(`File ${h.slice(0, 12)} is damaged`)
    const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n
    return { ok: !problems.length, problems, schema: db.prepare('PRAGMA user_version').get().user_version, accounts: n('users'), teams: n('teams'), projects: n('projects'), files: list.length }
  } finally { db.close() }
}

/** Can run while people work. The database is copied in one consistent piece; files never change once written. */
export async function backup(dir, into) {
  if (!existsSync(join(dir, 'canvio.db'))) throw new Error(`There is no CANVIO data in ${dir}.`)
  const to = join(into, `canvio-${new Date().toISOString().replace(/[:.]/g, '-')}`)
  mkdirSync(to, { recursive: true })
  try {
    const db = new DatabaseSync(join(dir, 'canvio.db'))
    try { db.exec('PRAGMA busy_timeout = 10000'); db.prepare('VACUUM INTO ?').run(join(to, 'canvio.db')) } finally { db.close() }
    if (existsSync(join(dir, 'secret'))) copyFileSync(join(dir, 'secret'), join(to, 'secret'))
    const copy = new DatabaseSync(join(to, 'canvio.db'))
    let list
    // People stay signed in where they are, but a stolen copy must not hold a way in. Keys to social accounts
    // are locked with the secret, so they stay out when the secret lies next to them. VACUUM wipes what was there.
    try { copy.exec('PRAGMA journal_mode = DELETE; DELETE FROM sessions; DELETE FROM tokens;'); if (existsSync(join(to, 'secret')) && copy.prepare('PRAGMA user_version').get().user_version >= 4) copy.exec("UPDATE social_accounts SET secrets = NULL, status = 'expired', note = 'Restored from a backup. Connect this account again.'; UPDATE social_targets SET step = NULL"); copy.exec('VACUUM'); list = copy.prepare(USED).all().map((r) => r.h) } finally { copy.close() }
    for (const h of list) if (existsSync(place(dir, h))) { mkdirSync(join(to, 'files', h.slice(0, 2)), { recursive: true }); copyFileSync(place(dir, h), place(to, h)) }
    const result = await checkData(to, { deep: true })
    writeFileSync(join(to, 'backup.json'), JSON.stringify({ madeAt: new Date().toISOString(), ...result }, null, 2))
    return { folder: to, ...result }
  } catch (e) { rmSync(to, { recursive: true, force: true }); throw e }
}

/** Only into an empty place, so a restore can never write over data that is in use. */
export async function restore(from, dir) {
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir} is not empty. Move it away first, or choose another CANVIO_DATA_DIR.`)
  const found = await checkData(from, { deep: true })
  if (!found.ok) throw new Error(`This backup is damaged:\n${found.problems.join('\n')}`)
  if (found.schema > SCHEMA) throw new Error('This backup was made by a newer release of CANVIO. Install that release first.')
  mkdirSync(dir, { recursive: true })
  for (const f of ['canvio.db', 'secret']) if (existsSync(join(from, f))) copyFileSync(join(from, f), join(dir, f))
  if (existsSync(join(from, 'files'))) for (const d of readdirSync(join(from, 'files'))) for (const f of readdirSync(join(from, 'files', d))) { mkdirSync(join(dir, 'files', d), { recursive: true }); copyFileSync(join(from, 'files', d, f), join(dir, 'files', d, f)) }
  return checkData(dir)
}
export const madeAt = (from) => { try { return JSON.parse(readFileSync(join(from, 'backup.json'), 'utf8')).madeAt } catch { return null } }
