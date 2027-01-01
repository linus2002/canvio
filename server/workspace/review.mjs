import { atLeast } from './access.mjs'
import { Refused, denied, oneOf, text } from './http.mjs'

/** What can be sent for review. The rest of the kinds have comments. */
export const REVIEWED = ['email', 'design']

/** Asking somebody to approve a project, and their answer. */
export function reviews({ db, routes, access, events, live, people, projects }) {
  /* Approval. A change after an approval takes the approval back, so "approved" always means this version. */

  const noun = (p) => (p.kind === 'email' ? 'email' : 'project')
  const open = (c, need) => { const p = access.project(c.params.id, c.user.id, need); if (!REVIEWED.includes(p.kind)) throw new Refused(409, 'Only emails and designs can be sent for review.'); return p }
  const about = (p, more = {}) => ({ actor: more.actor, team: p.team_id, project: p.id, data: { title: p.title, text: more.text ?? '' } })
  /** Everyone who can decide: who may comment or more, apart from who asked. */
  const judges = (p, asker) => access.peopleOf(p).filter((x) => x.id !== asker && atLeast(x.level, 'comment')).map((x) => x.id)
  const mayDecide = (p, r, me, level) => atLeast(level, 'comment') && (r.asked_by !== me || (atLeast(level, 'manage') && !judges(p, me).length))
  function view(p, me) {
    const r = db.get('SELECT * FROM project_reviews WHERE project_id = ?', p.id), person = (x) => (x ? people.publicUser(x) : null)
    return { rev: p.rev, state: r?.state ?? 'none', note: r?.note ?? '', answer: r?.answer ?? '', askedBy: person(r?.asked_by), askedAt: r?.asked_at ?? null, decidedBy: person(r?.decided_by), decidedAt: r?.decided_at ?? null, reviewers: r ? JSON.parse(r.reviewers).map(person).filter(Boolean) : [], people: judges(p, me).map(person).filter(Boolean), canAsk: atLeast(p.level, 'edit'), canDecide: r?.state === 'waiting' && mayDecide(p, r, me, p.level) }
  }
  routes.add('GET', '/projects/:id/review', (c) => view(open(c, 'view'), c.user.id))
  routes.add('POST', '/projects/:id/review', async (c) => {
    const b = await c.json(), action = oneOf(b.action, ['ask', 'withdraw', 'approve', 'changes'], 'Action'), p = open(c, action === 'ask' || action === 'withdraw' ? 'edit' : 'comment'), r = db.get('SELECT * FROM project_reviews WHERE project_id = ?', p.id), said = text(b.text ?? '', 'Message', { max: 1000, multiline: true }), now = Date.now()
    if (action === 'ask') {
      const able = new Set(judges(p, c.user.id)), picked = [...new Set((Array.isArray(b.reviewers) ? b.reviewers : []).filter((x) => able.has(x)))].slice(0, 20)
      if (able.size && !picked.length) throw new Refused(400, 'Choose who should look at it.')
      db.run('DELETE FROM project_reviews WHERE project_id = ?', p.id)
      db.insert('project_reviews', { project_id: p.id, state: 'waiting', asked_by: c.user.id, asked_at: now, note: said, reviewers: JSON.stringify(picked), decided_by: null, decided_at: null, answer: '' })
      events.record('review-asked', about(p, { actor: c.user.id }))
      events.notify(picked, 'review', about(p, { actor: c.user.id, text: said }))
    } else if (action === 'withdraw') {
      if (r?.state !== 'waiting') throw new Refused(409, `This ${noun(p)} is not waiting for review.`)
      db.run('DELETE FROM project_reviews WHERE project_id = ?', p.id)
    } else {
      if (r?.state !== 'waiting') throw new Refused(409, `Someone already decided on this ${noun(p)}, or it was taken back.`, 'decided')
      if (!mayDecide(p, r, c.user.id, p.level)) throw denied(`Someone else has to decide on ${p.kind === 'email' ? 'an email' : 'a project'} you sent for review.`)
      // What gets approved has to be what the person looked at.
      if (b.rev !== p.rev) throw new Refused(409, `This ${noun(p)} was changed while you were looking. Look at it again first.`, 'changed')
      db.run('UPDATE project_reviews SET state = ?, decided_by = ?, decided_at = ?, answer = ? WHERE project_id = ?', action === 'approve' ? 'approved' : 'changes', c.user.id, now, said, p.id)
      events.record(action === 'approve' ? 'review-approved' : 'review-changes', about(p, { actor: c.user.id }))
      events.notify([r.asked_by, p.owner_id], action === 'approve' ? 'review-approved' : 'review-changes', about(p, { actor: c.user.id, text: said }))
    }
    projects.spread(p.id)
    live.toProject(p.id, { type: 'review' })
    return view(access.project(p.id, c.user.id, 'view'), c.user.id)
  })
}
