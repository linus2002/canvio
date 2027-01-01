import { createHash } from 'node:crypto'
import { Refused } from './http.mjs'
import { randomToken } from './secrets.mjs'

/**
 * Sign-in with another company's account. Every provider that speaks OpenID Connect works the same
 * way, so adding one is adding its addresses here. Each is off until its id and secret are set.
 */
export function providers(env) {
  const list = []
  if (env.CANVIO_GOOGLE_CLIENT_ID && env.CANVIO_GOOGLE_CLIENT_SECRET) {
    list.push({
      id: 'google', name: 'Google', issuers: ['https://accounts.google.com', 'accounts.google.com'], authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
      clientId: env.CANVIO_GOOGLE_CLIENT_ID, clientSecret: env.CANVIO_GOOGLE_CLIENT_SECRET,
    })
  }
  if (env.CANVIO_OIDC_CLIENT_ID && env.CANVIO_OIDC_CLIENT_SECRET && env.CANVIO_OIDC_ISSUER && env.CANVIO_OIDC_AUTHORIZE_URL && env.CANVIO_OIDC_TOKEN_URL) {
    list.push({
      id: 'oidc', name: env.CANVIO_OIDC_NAME || 'your organisation', issuers: [env.CANVIO_OIDC_ISSUER], authorize: env.CANVIO_OIDC_AUTHORIZE_URL, token: env.CANVIO_OIDC_TOKEN_URL,
      clientId: env.CANVIO_OIDC_CLIENT_ID, clientSecret: env.CANVIO_OIDC_CLIENT_SECRET,
    })
  }
  return {
    list: list.map(({ id, name }) => ({ id, name })),
    get: (id) => { const p = list.find((x) => x.id === id); if (!p) throw new Refused(404, 'This way of signing in is not set up.'); return p },
    /** Where to send the browser, and what to remember until it comes back. */
    begin(p, redirect) {
      const state = randomToken(), nonce = randomToken(), verifier = randomToken()
      const q = new URLSearchParams({ client_id: p.clientId, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })
      return { url: `${p.authorize}?${q}`, keep: { state, nonce, verifier } }
    },
    async finish(p, redirect, code, keep) {
      const r = await fetch(p.token, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15_000),
        body: new URLSearchParams({ client_id: p.clientId, client_secret: p.clientSecret, code, code_verifier: keep.verifier, grant_type: 'authorization_code', redirect_uri: redirect }),
      }).catch(() => null)
      const raw = r?.ok ? (await r.json().catch(() => ({}))).id_token : null
      // It comes straight from the provider over TLS, which vouches for it, so the claims are what is left to check.
      let c
      try { c = JSON.parse(Buffer.from(String(raw).split('.')[1], 'base64url').toString()) } catch { throw new Refused(502, `${p.name} did not complete the sign-in. Try again.`) }
      const forUs = [c.aud].flat().includes(p.clientId)
      if (!p.issuers.includes(c.iss) || !forUs || c.nonce !== keep.nonce || !(c.exp * 1000 > Date.now()) || !c.sub) throw new Refused(401, `The answer from ${p.name} could not be trusted.`)
      return { subject: String(c.sub), email: typeof c.email === 'string' ? c.email.toLowerCase() : null, emailOk: c.email_verified === true, name: typeof c.name === 'string' ? c.name.slice(0, 80) : '' }
    },
  }
}
