import { atLeast, teamCan } from '../workspace/access.mjs'
import { PlatformError, net } from '../social/net.mjs'
import { matches } from '../workspace/filetypes.mjs'
import { Refused, denied, email as address, id as asId, isId, missing, oneOf, readJson, text } from '../workspace/http.mjs'
import { uid, vault as makeVault } from '../workspace/secrets.mjs'
import { linkChecker } from './links.mjs'
import { providersOf } from './providers.mjs'

const MOST_MAIL = 24 * 1024 * 1024, PICTURES = ['image/png', 'image/jpeg', 'image/gif']
/** Which refusal of the app fits what went wrong at the service. */
const STATUS = { auth: 409, limit: 429, temporary: 502, refused: 422, unsure: 502 }

/** Sending services, the link check and approval of emails. Designing an email needs none of this. */
export function email(shared) {
  const { db, routes, access, events, live, limit, env, log, secret, people, projects } = shared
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

  /* Approval. A change after an approval takes the approval back, so "approved" always means this email. */

  const mailProject = (c, need) => { const p = access.project(c.params.id, c.user.id, need); if (p.kind !== 'email') throw new Refused(409, 'Only emails can be sent for review.'); return p }
  const about = (p, more = {}) => ({ actor: more.actor, team: p.team_id, project: p.id, data: { title: p.title, text: more.text ?? '' } })
  /** Everyone who can decide: who may comment or more, apart from who asked. */
  const judges = (p, asker) => access.peopleOf(p).filter((x) => x.id !== asker && atLeast(x.level, 'comment')).map((x) => x.id)
  const mayDecide = (p, r, me, level) => atLeast(level, 'comment') && (r.asked_by !== me || (atLeast(level, 'manage') && !judges(p, me).length))
  function view(p, me) {
    const r = db.get('SELECT * FROM project_reviews WHERE project_id = ?', p.id), person = (x) => (x ? people.publicUser(x) : null)
    return { state: r?.state ?? 'none', note: r?.note ?? '', answer: r?.answer ?? '', askedBy: person(r?.asked_by), askedAt: r?.asked_at ?? null, decidedBy: person(r?.decided_by), decidedAt: r?.decided_at ?? null, reviewers: r ? JSON.parse(r.reviewers).map(person).filter(Boolean) : [], people: judges(p, me).map(person).filter(Boolean), canAsk: atLeast(p.level, 'edit'), canDecide: r?.state === 'waiting' && mayDecide(p, r, me, p.level) }
  }
  routes.add('GET', '/projects/:id/review', (c) => view(mailProject(c, 'view'), c.user.id))
  routes.add('POST', '/projects/:id/review', async (c) => {
    const b = await c.json(), action = oneOf(b.action, ['ask', 'withdraw', 'approve', 'changes'], 'Action'), p = mailProject(c, action === 'ask' || action === 'withdraw' ? 'edit' : 'comment'), r = db.get('SELECT * FROM project_reviews WHERE project_id = ?', p.id), said = text(b.text ?? '', 'Message', { max: 1000, multiline: true }), now = Date.now()
    if (action === 'ask') {
      const able = new Set(judges(p, c.user.id)), picked = [...new Set((Array.isArray(b.reviewers) ? b.reviewers : []).filter((x) => able.has(x)))].slice(0, 20)
      if (able.size && !picked.length) throw new Refused(400, 'Choose who should look at it.')
      db.run('DELETE FROM project_reviews WHERE project_id = ?', p.id)
      db.insert('project_reviews', { project_id: p.id, state: 'waiting', asked_by: c.user.id, asked_at: now, note: said, reviewers: JSON.stringify(picked), decided_by: null, decided_at: null, answer: '' })
      events.record('review-asked', about(p, { actor: c.user.id }))
      events.notify(picked, 'review', about(p, { actor: c.user.id, text: said }))
    } else if (action === 'withdraw') {
      if (r?.state !== 'waiting') throw new Refused(409, 'This email is not waiting for review.')
      db.run('DELETE FROM project_reviews WHERE project_id = ?', p.id)
    } else {
      if (r?.state !== 'waiting') throw new Refused(409, 'Someone already decided on this email, or it was taken back.', 'decided')
      if (!mayDecide(p, r, c.user.id, p.level)) throw denied('Someone else has to decide on an email you sent for review.')
      // What gets approved has to be what the person looked at.
      if (b.rev !== p.rev) throw new Refused(409, 'This email was changed while you were looking. Look at it again first.', 'changed')
      db.run('UPDATE project_reviews SET state = ?, decided_by = ?, decided_at = ?, answer = ? WHERE project_id = ?', action === 'approve' ? 'approved' : 'changes', c.user.id, now, said, p.id)
      events.record(action === 'approve' ? 'review-approved' : 'review-changes', about(p, { actor: c.user.id }))
      events.notify([r.asked_by, p.owner_id], action === 'approve' ? 'review-approved' : 'review-changes', about(p, { actor: c.user.id, text: said }))
    }
    projects.spread(p.id)
    live.toProject(p.id, { type: 'review' })
    return view(access.project(p.id, c.user.id, 'view'), c.user.id)
  })
}
