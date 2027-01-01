/**
 * Email goes through any service that accepts a POST with { to, subject, text }. Without one nothing
 * is sent, and the app says so and offers links to copy instead.
 */
export function mailer({ url, token, origin }) {
  return {
    on: !!url, origin,
    async send(message) {
      if (!url) return false
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(message), signal: AbortSignal.timeout(10_000) })
        return r.ok
      } catch { return false }
    },
  }
}
