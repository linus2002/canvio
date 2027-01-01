import { Refused, num, oneOf, readJson, text } from './http.mjs'
import { uid } from './secrets.mjs'

/**
 * The only door to the AI service. Its address and key stay here: the browser asks this server, and
 * this server asks the service. Nothing in the editor waits for it, so a failure costs one answer.
 */
const TASKS = ['text', 'image', 'cutout', 'captions'], DAY = 86_400_000
const PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/
const SOUND = /^data:audio\/wav;base64,UklGR[A-Za-z0-9+/]+={0,2}$/
const BIG = 20 * 1024 * 1024
const wait = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok() }, { once: true }) })

export function ai({ db, routes, limit, log, env, options }) {
  const base = (env.CANVIO_AI_URL ?? '').replace(/\/+$/, ''), key = env.CANVIO_AI_KEY ?? '', daily = Number(env.CANVIO_AI_DAILY) || 100, patience = options.aiTimeout ?? (Number(env.CANVIO_AI_TIMEOUT) || 90) * 1000
  const running = new Map()
  const used = (userId) => db.get("SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND at > ? AND status = 'done'", userId, Date.now() - DAY).n

  function request(task, b) {
    if (task === 'text') return { task: oneOf(b.task, ['write', 'rewrite', 'shorten', 'outline'], 'Task'), prompt: text(b.prompt, 'Request', { min: 1, max: 8000, multiline: true }) }
    if (task === 'image') return { prompt: text(b.prompt, 'Request', { min: 1, max: 2000, multiline: true }), width: Math.round(num(b.width, 'Width', 1, 50_000)), height: Math.round(num(b.height, 'Height', 1, 50_000)) }
    if (task === 'captions') { if (typeof b.audio !== 'string' || !SOUND.test(b.audio)) throw new Refused(400, 'The sound could not be read.'); return { audio: b.audio } }
    if (typeof b.image !== 'string' || !PICTURE.test(b.image)) throw new Refused(400, 'The picture could not be read.')
    return { image: b.image }
  }
  /** What comes back is checked too. A service that answers nonsense is the same as one that fails. */
  function answer(task, r) {
    if (task === 'text' && typeof r?.text === 'string' && r.text.trim()) return { text: r.text.slice(0, 50_000) }
    if (task === 'captions' && Array.isArray(r?.cues) && r.cues.length <= 5000 && r.cues.every((c) => Number.isFinite(c?.start) && Number.isFinite(c?.end) && c.start >= 0 && typeof c.text === 'string')) return { cues: r.cues.filter((c) => c.end > c.start && c.text.trim()).map((c) => ({ start: c.start, end: c.end, text: c.text.trim().slice(0, 500) })) }
    if ((task === 'image' || task === 'cutout') && typeof r?.image === 'string' && r.image.length < 40 * 1024 * 1024 && PICTURE.test(r.image)) return { image: r.image }
    throw Object.assign(new Error('unusable answer'), { say: 'The AI service sent back something CANVIO cannot use.' })
  }
  async function call(task, body, signal) {
    for (let turn = 0; ; turn++) {
      let r, again = false, why
      try {
        r = await fetch(`${base}/${task}`, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(patience)]) })
        if (r.ok) return answer(task, await r.json())
        again = [429, 502, 503, 504].includes(r.status)
        why = Object.assign(new Error(`status ${r.status}`), { say: r.status === 429 ? 'The AI service is busy. Try again in a minute.' : r.status === 401 || r.status === 403 ? 'The AI service did not accept its key. Tell the person who runs this server.' : 'The AI service could not do this. Try again, or change your request.' })
      } catch (e) {
        if (signal.aborted) throw e
        if (e.say) throw e
        const late = e.name === 'TimeoutError'
        // A request that ran out of time may still be running there, so it is not sent twice.
        again = !late
        why = Object.assign(new Error(late ? 'timed out' : 'unreachable'), { say: late ? 'The AI service took too long to answer.' : 'The AI service cannot be reached right now.' })
      }
      if (!again || turn >= 2) throw why
      await wait(Math.min(5000, (Number(r?.headers.get('retry-after')) || 0) * 1000 || (options.aiPause ?? 700) * 2 ** turn), signal)
      if (signal.aborted) throw why
    }
  }

  routes.add('GET', '/ai', (c) => ({ on: !!base, used: used(c.user.id), daily }))
  routes.add('POST', '/ai/:task', async (c) => {
    const task = TASKS.includes(c.params.task) ? c.params.task : null
    if (!task) throw new Refused(404, 'There is nothing here.')
    if (!base) throw new Refused(409, 'No AI service is connected to this server.', 'no-ai')
    limit.take(`ai:${c.user.id}`, 20, 60)
    const body = request(task, await readJson(c.req, BIG)), mine = running.get(c.user.id) ?? 0
    if (mine >= 2) throw new Refused(429, 'Two requests are already running. Wait for one to finish.', 'slow-down')
    if (used(c.user.id) + mine >= daily) throw new Refused(429, `You have used all ${daily} AI requests for today.`, 'ai-limit')
    const stop = new AbortController(), began = Date.now()
    // Closing the page or choosing Cancel ends the connection, and with it the request to the service.
    const left = () => { if (!c.res.writableFinished) stop.abort() }
    c.res.on('close', left)
    running.set(c.user.id, mine + 1)
    let status = 'done'
    try { return await call(task, body, stop.signal) } catch (e) {
      status = stop.signal.aborted ? 'cancelled' : 'failed'
      if (status === 'cancelled') return c.done
      log.warn('ai failed', { task, why: e.message, ms: Date.now() - began })
      throw new Refused(502, e.say ?? 'The AI service could not do this.', 'ai-failed')
    } finally {
      c.res.off('close', left)
      const n = running.get(c.user.id) - 1
      if (n) running.set(c.user.id, n); else running.delete(c.user.id)
      // How much is used, never what was asked or answered.
      db.insert('ai_usage', { id: uid(), user_id: c.user.id, task, status, ms: Date.now() - began, at: began })
    }
  })
}
