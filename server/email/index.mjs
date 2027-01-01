import { teamCan } from '../workspace/access.mjs'
import { PlatformError, net } from '../social/net.mjs'
import { matches } from '../workspace/filetypes.mjs'
import { Refused, email as address, id as asId, isId, missing, oneOf, readJson, text } from '../workspace/http.mjs'
import { uid, vault as makeVault } from '../workspace/secrets.mjs'
import { linkChecker } from './links.mjs'
import { providersOf } from './providers.mjs'

const MOST_MAIL = 24 * 1024 * 1024, PICTURES = ['image/png', 'image/jpeg', 'image/gif']
/** Which refusal of the app fits what went wrong at the service. */
const STATUS = { auth: 409, limit: 429, temporary: 502, refused: 422, unsure: 502 }

/** Sending services and the link check. Designing an email needs none of this. */
export function email(shared) {
  const { db, routes, access, events, limit, env, log, secret } = shared
  const vault = makeVault(secret), testHost = env.CANVIO_SOCIAL_TEST_HOST ?? '', services = providersOf(net({ log, testHost }).call), checkLinks = linkChecker({ testHost, find: shared.options.findHost })

  /* Connections to sending services. A key never leaves the server again. */

  const card = (r, c) => ({ id: r.id, service: r.service, name: services[r.service].name, account: r.account, can: JSON.parse(r.can), senders: JSON.parse(r.senders), pictures: services[r.service].pictures, broken: !!r.broken, teamId: r.team_id, addedAt: r.created_at, mine: r.team_id ? teamCan(access.roleIn(r.team_id, c.user.id)).includes('settings') : true })
  /** Who may use a connection: its owner, or everyone who may make things in its team. Settings are for who runs the team. */
  function scope(c, teamId, need) {
    if (!teamId) return { team_id: null, user_id: c.user.id }
    access.team(asId(teamId, 'Team'), c.user.id, need)
    return { team_id: teamId, user_id: null }
  }
  function find(c, rid, need = 'create') {
    const r = isId(rid) && db.get('SELECT * FROM email_services WHERE id = ?', rid)
    if (!r || (r.team_id ? !access.roleIn(r.team_id, c.user.id) : r.user_id !== c.user.id)) throw missing('This connection')
    if (r.team_id) access.team(r.team_id, c.user.id, need)
    return r
  }
  async function using(r, work) {
    const kept = vault.open(r.secret, r.id)
    if (!kept) { db.update('email_services', r.id, { broken: 1 }); throw new Refused(409, 'The key can no longer be read. Connect the service again.', 'reconnect') }
    try { const out = await work(services[r.service], kept.key, { eu: !!kept.eu }); if (r.broken) db.update('email_services', r.id, { broken: 0 }); return out } catch (e) {
      if (!(e instanceof PlatformError)) throw e
      if (e.kind === 'auth') db.update('email_services', r.id, { broken: 1 })
      throw Object.assign(new Refused(STATUS[e.kind] ?? 502, e.message, e.kind === 'auth' ? 'reconnect' : e.kind), e.after ? { retry: e.after } : {})
    }
  }

  routes.add('GET', '/email/services', (c) => {
    const s = scope(c, c.query.get('team'), 'create')
    return db.all(`SELECT * FROM email_services WHERE ${s.team_id ? 'team_id' : 'user_id'} = ? ORDER BY created_at`, s.team_id ?? s.user_id).map((r) => card(r, c))
  })
  routes.add('POST', '/email/services', async (c) => {
    limit.take(`mail-connect:${c.user.id}`, 20, 3600)
    const b = await c.json(), service = oneOf(b.service, Object.keys(services), 'Service'), s = scope(c, b.teamId, 'settings'), key = text(b.key, 'Key', { min: 10, max: 300 }), p = services[service], eu = !!(p.regions && b.eu)
    if (!p.looksRight(key)) throw new Refused(400, `This does not look like a key from ${p.name}. Copy the whole key.`)
    const rid = isId(b.replace) ? find(c, b.replace, 'settings').id : uid()
    let who
    try { who = await p.connect(key, { eu }) } catch (e) { if (!(e instanceof PlatformError)) throw e; throw new Refused(STATUS[e.kind] === 409 ? 422 : STATUS[e.kind] ?? 502, e.message, e.kind) }
    const row = { account: who.account, can: JSON.stringify((who.can ?? p.can)), senders: JSON.stringify(who.senders), secret: vault.lock({ key, eu }, rid), broken: 0 }
    if (b.replace) db.update('email_services', rid, row)
    else {
      if (db.get(`SELECT COUNT(*) AS n FROM email_services WHERE ${s.team_id ? 'team_id' : 'user_id'} = ?`, s.team_id ?? s.user_id).n >= 10) throw new Refused(409, 'There are already 10 connections. Remove one first.')
      db.insert('email_services', { id: rid, ...s, service, ...row, added_by: c.user.id, created_at: Date.now() })
    }
    events.audit('email service connected', { user: c.user.id, team: s.team_id, ip: c.ip, detail: { service } })
    return card(db.get('SELECT * FROM email_services WHERE id = ?', rid), c)
  })
  routes.add('DELETE', '/email/services/:id', (c) => {
    const r = find(c, c.params.id, 'settings')
    db.run('DELETE FROM email_services WHERE id = ?', r.id)
    events.audit('email service removed', { user: c.user.id, team: r.team_id, ip: c.ip, detail: { service: r.service } })
    return {}
  })

  /** A finished email as the editor made it, checked before it goes anywhere. */
  async function mailOf(c, r) {
    const b = await readJson(c.req, MOST_MAIL), html = typeof b.html === 'string' ? b.html : '', words = typeof b.text === 'string' ? b.text : ''
    if (html.length < 50 || html.length > 1_000_000 || words.length > 500_000) throw new Refused(400, 'The email could not be read, or it is too large.')
    if (/<(script|iframe|object|embed|form)\b|\son[a-z]+\s*=\s*"|javascript:/i.test(html)) throw new Refused(400, 'The email has code in it that no mailbox allows.')
    const files = (Array.isArray(b.files) ? b.files : []).slice(0, 100).map((f) => {
      const data = Buffer.from(typeof f?.data === 'string' ? f.data : '', 'base64'), mime = oneOf(f?.mime, PICTURES, 'Picture')
      if (!/^picture\d{1,3}@email$/.test(f.cid) || !data.length || !matches(mime, data.subarray(0, 1024))) throw new Refused(400, 'A picture could not be read.')
      return { cid: f.cid, name: text(f.name, 'Picture', { min: 1, max: 120 }).replace(/[^\w.-]/g, '-'), mime, data }
    })
    const senders = JSON.parse(r.senders), from = b.from ? address(b.from) : ''
    if (from && senders.length && !senders.some((x) => x.email.toLowerCase() === from)) throw new Refused(400, 'Choose one of the senders that the service has confirmed.')
    return { title: text(b.title, 'Name', { min: 1, max: 200 }), subject: text(b.subject, 'Subject', { min: 1, max: 400 }), html, text: words, files, from: { email: from, name: senders.find((x) => x.email.toLowerCase() === from)?.name ?? '' }, to: b.to ? address(b.to) : '' }
  }
  const able = (r, what) => { if (!JSON.parse(r.can).includes(what)) throw new Refused(422, `${services[r.service].name} cannot do this with the key you gave.`) }
  /** Puts the email in the service. Sending it to a list happens there. */
  routes.add('POST', '/email/services/:id/template', async (c) => {
    const r = find(c, c.params.id)
    able(r, 'template'); limit.take(`mail-template:${c.user.id}`, 60, 3600)
    const mail = await mailOf(c, r)
    if (r.service === 'brevo' && !mail.from.email) throw new Refused(400, 'Choose who the email comes from.')
    const out = await using(r, (p, key, o) => p.template(key, mail, o))
    events.audit('email template sent to service', { user: c.user.id, team: r.team_id, ip: c.ip, detail: { service: r.service } })
    return out
  })
  /** One test to one address. The service only says that it took the message, and so does the answer. */
  routes.add('POST', '/email/services/:id/test', async (c) => {
    const r = find(c, c.params.id)
    able(r, 'test'); limit.take(`mail-test:${c.user.id}`, 30, 3600)
    const mail = await mailOf(c, r)
    if (!mail.to) throw new Refused(400, 'Type the address the test goes to.')
    if (!mail.from.email) throw new Refused(400, 'Choose who the email comes from.')
    const out = await using(r, (p, key, o) => p.test(key, mail, o))
    events.audit('test email sent', { user: c.user.id, team: r.team_id, ip: c.ip, detail: { service: r.service } })
    return { accepted: true, id: out.id }
  })

  routes.add('POST', '/email/links', async (c) => {
    limit.take(`mail-links:${c.user.id}`, 20, 600)
    const b = await c.json(), urls = [...new Set((Array.isArray(b.links) ? b.links : []).filter((u) => typeof u === 'string' && u.length <= 2000))].slice(0, 80)
    return { links: await checkLinks(urls) }
  })
}
