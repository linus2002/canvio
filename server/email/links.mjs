import { lookup } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'

/* Opens the addresses in an email to see whether they work. The addresses come from a person, so this must never
   reach anything inside the server's own network. */

const closed = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) closed.addSubnet(net, bits, 'ipv4')
/** Only ordinary addresses on the open internet. Of IPv6 that is 2000::/3, without the parts that wrap an IPv4 address. */
const open6 = new BlockList()
open6.addSubnet('2000::', 3, 'ipv6')
const wrap6 = new BlockList()
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) wrap6.addSubnet(net, bits, 'ipv6')
export const isPublic = (ip) => { const v = isIP(ip); return v === 4 ? !closed.check(ip, 'ipv4') : v === 6 ? open6.check(ip, 'ipv6') && !wrap6.check(ip, 'ipv6') : false }

/** Looks the name up and connects to exactly the address that was checked, so it cannot change in between. */
const guarded = (find) => (host, o, done) => find(host, { ...o, all: true }, (e, list) => {
  if (e) return done(e)
  if (!list.length || !list.every((a) => isPublic(a.address))) return done(Object.assign(new Error('not public'), { code: 'NOT_PUBLIC' }))
  return o.all ? done(null, list) : done(null, list[0].address, list[0].family)
})

const WHY = { NOT_PUBLIC: 'leads to an address that is not on the open internet', ENOTFOUND: 'leads to a website that does not exist', EAI_AGAIN: 'could not be looked up now', ECONNREFUSED: 'leads to a website that does not answer', ECONNRESET: 'leads to a website that broke off', TIMEOUT: 'took too long to answer', CERT_HAS_EXPIRED: 'leads to a website with an expired certificate', ERR_TLS_CERT_ALTNAME_INVALID: 'leads to a website with the wrong certificate', DEPTH_ZERO_SELF_SIGNED_CERT: 'leads to a website with a certificate nobody trusts' }

export function linkChecker({ find = lookup, testHost = '', ms = 8000 } = {}) {
  const look = guarded(find)
  function ask(u, method) {
    // Tests send every address to a stand-in. The settings check refuses that on a real server.
    const to = testHost ? new URL(`${testHost.replace(/\/+$/, '')}/${u.host}${u.pathname}${u.search}`) : u
    return new Promise((ok, no) => {
      const req = (to.protocol === 'https:' ? https : http).request(to, { method, ...(testHost ? {} : { lookup: look }), timeout: ms, headers: { 'User-Agent': 'design-editor/1.0', Accept: 'text/html,*/*;q=0.5' } }, (r) => { const out = { status: r.statusCode, next: r.headers.location }; r.destroy(); ok(out) })
      const timer = setTimeout(() => req.destroy(Object.assign(new Error(), { code: 'TIMEOUT' })), ms)
      req.on('close', () => clearTimeout(timer))
      req.on('timeout', () => req.destroy(Object.assign(new Error(), { code: 'TIMEOUT' })))
      req.on('error', no)
      req.end()
    })
  }
  async function check(url) {
    let u
    try { u = new URL(url) } catch { return { url, ok: false, why: 'is not a full address' } }
    try {
      for (let hop = 0; hop < 6; hop++) {
        if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && !['80', '443'].includes(u.port)) || (isIP(u.hostname.replace(/^\[|\]$/g, '')) && !isPublic(u.hostname.replace(/^\[|\]$/g, '')))) return { url, ok: false, why: hop ? 'sends people on to an address that cannot be checked' : WHY.NOT_PUBLIC }
        let r = await ask(u, 'HEAD')
        // Some websites only answer the kind of request a browser makes.
        if (r.status >= 400) r = await ask(u, 'GET')
        if (r.status >= 300 && r.status < 400 && r.next) { u = new URL(r.next, u); continue }
        if (r.status === 404 || r.status === 410) return { url, ok: false, status: r.status, why: 'leads to a page that does not exist' }
        if (r.status >= 500) return { url, ok: false, status: r.status, why: 'leads to a website with a problem' }
        // A login or a wall against robots is not a broken link.
        return { url, ok: true, status: r.status, ...(r.status >= 400 ? { why: 'answers, but does not let CANVIO look' } : {}) }
      }
      return { url, ok: false, why: 'keeps sending people on' }
    } catch (e) { return { url, ok: false, why: WHY[e?.code] ?? 'could not be opened' } }
  }
  /** A few at a time, in the order they came. */
  return async function checkAll(urls) {
    const out = new Array(urls.length)
    let at = 0
    await Promise.all(Array.from({ length: Math.min(6, urls.length) }, async () => { while (at < urls.length) { const i = at++; out[i] = await check(urls[i]) } }))
    return out
  }
}
