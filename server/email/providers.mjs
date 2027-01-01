import { PlatformError, short } from '../social/net.mjs'

/*
 * Sending services. Each one is an object with what it can do; the rest of CANVIO only asks for that.
 *   connect(key)           proves the key works and says whose account it is
 *   template(key, mail)    puts the finished email in the service, where it is sent from
 *   test(key, mail)        sends one message to an address you choose
 *   render(key, mail)      for services that take pictures of an email in many programs; none is built in
 * All of them use the official interfaces, with a key the person makes at the service.
 *
 * `mail` is { title, subject, preview, html, text, files: [{ cid, name, mime, data }], from, to }.
 */

const b64 = (d) => d.toString('base64')
/** Swaps the pictures that travel along for the addresses they got. */
const placed = (html, at) => html.replace(/cid:([\w.-]+@email)/g, (all, cid) => at.get(cid) ?? all)
const webOnly = (name, mail) => { if (/src="cid:/.test(mail.html)) throw new PlatformError('refused', `${name} does not keep pictures. Put them on the web first and fill in their address.`) }

function mailchimp(call) {
  const name = 'Mailchimp'
  const fail = ({ status, data }) => {
    if (status < 400) return null
    const said = short([data.detail, ...(data.errors ?? []).map((e) => `${e.field ?? ''} ${e.message ?? ''}`.trim())].filter(Boolean).join(' '))
    if (status === 401) return new PlatformError('auth', 'Mailchimp did not accept the key. Make a new one and connect again.')
    return status === 400 || status === 403 || status === 404 ? new PlatformError('refused', `Mailchimp did not accept this${said ? `: ${said}` : '.'}`) : null
  }
  const ask = (key, path, o = {}) => call(name, `https://${key.slice(key.lastIndexOf('-') + 1)}.api.mailchimp.com/3.0${path}`, { ...o, headers: { Authorization: `Bearer ${key}` }, fail, ms: 120_000 })
  return {
    name, can: ['template'], looksRight: (key) => /^[a-z0-9]{20,64}-[a-z]{2,4}\d{1,4}$/i.test(key), pictures: 'kept',
    async connect(key) { const { data } = await ask(key, '/', { query: { fields: 'account_name,login_id,account_id' } }); return { account: short(data.account_name || 'Mailchimp account', 80), senders: [] } },
    async template(key, mail) {
      const at = new Map()
      // One after the other: Mailchimp allows only a few requests at once.
      for (const f of mail.files) { const { data } = await ask(key, '/file-manager/files', { method: 'POST', json: { name: f.name, file_data: b64(f.data) } }); if (!data.full_size_url) throw new PlatformError('temporary', 'Mailchimp did not say where it put a picture.'); at.set(f.cid, String(data.full_size_url)) }
      const { data } = await ask(key, '/templates', { method: 'POST', json: { name: mail.title.slice(0, 50), html: placed(mail.html, at) } })
      if (!data.id) throw new PlatformError('temporary', 'Mailchimp did not confirm the template.')
      return { id: String(data.id), note: 'Find it in Mailchimp under your saved templates.' }
    },
  }
}

function brevo(call) {
  const name = 'Brevo'
  const fail = ({ status, data }) => (status === 401 ? new PlatformError('auth', 'Brevo did not accept the key. Make a new one and connect again.') : status >= 400 && status < 500 && status !== 429 ? new PlatformError('refused', `Brevo did not accept this${data.message ? `: ${short(data.message)}` : '.'}`) : null)
  const ask = (key, path, o = {}) => call(name, `https://api.brevo.com/v3${path}`, { ...o, headers: { 'api-key': key }, fail })
  return {
    name, can: ['template', 'test'], looksRight: (key) => /^xkeysib-[\w-]{20,200}$/.test(key), pictures: 'web',
    async connect(key) {
      const [{ data: a }, { data: s }] = [await ask(key, '/account'), await ask(key, '/senders')]
      return { account: short(a.companyName || a.email || 'Brevo account', 80), senders: (s.senders ?? []).filter((x) => x.active).slice(0, 50).map((x) => ({ email: String(x.email), name: short(x.name ?? '', 80) })) }
    },
    async template(key, mail) {
      webOnly(name, mail)
      const { data } = await ask(key, '/smtp/templates', { method: 'POST', json: { sender: { name: mail.from.name || mail.from.email, email: mail.from.email }, templateName: mail.title, subject: mail.subject, htmlContent: mail.html, isActive: false } })
      if (!data.id) throw new PlatformError('temporary', 'Brevo did not confirm the template.')
      return { id: String(data.id), note: 'Find it in Brevo under Templates. It is not active yet, so you can look at it first.' }
    },
    async test(key, mail) {
      webOnly(name, mail)
      const { data } = await ask(key, '/smtp/email', { method: 'POST', final: true, json: { sender: { name: mail.from.name || mail.from.email, email: mail.from.email }, to: [{ email: mail.to }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text } })
      if (!data.messageId) throw new PlatformError('unsure', 'Brevo did not confirm the message, so it may not arrive.')
      return { id: String(data.messageId) }
    },
  }
}

function sendgrid(call) {
  const name = 'SendGrid'
  const fail = ({ status, data }) => {
    const said = short((data.errors ?? []).map((e) => e.message).filter(Boolean).join(' '))
    return status === 401 ? new PlatformError('auth', 'SendGrid did not accept the key. Make a new one and connect again.') : status >= 400 && status < 500 && status !== 429 ? new PlatformError('refused', `SendGrid did not accept this${said ? `: ${said}` : '.'}`) : null
  }
  const ask = (key, path, o = {}) => call(name, `https://${o.eu ? 'api.eu' : 'api'}.sendgrid.com/v3${path}`, { ...o, headers: { Authorization: `Bearer ${key}` }, fail })
  return {
    name, can: ['template', 'test'], looksRight: (key) => /^SG\.[\w-]{10,}\.[\w-]{20,}$/.test(key), pictures: 'attached',
    regions: true,
    async connect(key, { eu } = {}) {
      const { data } = await ask(key, '/scopes', { eu }), scopes = Array.isArray(data.scopes) ? data.scopes.map(String) : []
      // A key may be allowed to send without being allowed to list who it can send as.
      const senders = await ask(key, '/verified_senders', { eu }).then(({ data: d }) => (d.results ?? []).filter((x) => x.verified).slice(0, 50).map((x) => ({ email: String(x.from_email), name: short(x.from_name ?? '', 80) })), () => [])
      const may = [...(scopes.some((s) => s === 'templates.create') ? ['template'] : []), ...(scopes.includes('mail.send') ? ['test'] : [])]
      if (!may.length) throw new PlatformError('refused', 'This key may not send mail or make templates. Give it "Mail Send" and "Template Engine" in SendGrid.')
      return { account: senders[0]?.name || senders[0]?.email || 'SendGrid account', senders, can: may }
    },
    async template(key, mail, { eu } = {}) {
      webOnly(name, mail)
      const { data } = await ask(key, '/templates', { eu, method: 'POST', json: { name: mail.title.slice(0, 100), generation: 'dynamic' } })
      if (!data.id) throw new PlatformError('temporary', 'SendGrid did not confirm the template.')
      await ask(key, `/templates/${encodeURIComponent(data.id)}/versions`, { eu, method: 'POST', json: { name: 'From CANVIO', subject: mail.subject.slice(0, 255), html_content: mail.html, plain_content: mail.text, active: 1, editor: 'code' } })
      return { id: String(data.id), note: 'Find it in SendGrid under Dynamic Templates.' }
    },
    async test(key, mail, { eu } = {}) {
      const r = await ask(key, '/mail/send', { eu, method: 'POST', final: true, json: {
        personalizations: [{ to: [{ email: mail.to }] }], from: { email: mail.from.email, ...(mail.from.name ? { name: mail.from.name } : {}) }, subject: mail.subject, content: [{ type: 'text/plain', value: mail.text || ' ' }, { type: 'text/html', value: mail.html }],
        ...(mail.files.length ? { attachments: mail.files.map((f) => ({ content: b64(f.data), filename: f.name, type: f.mime, disposition: 'inline', content_id: f.cid })) } : {}),
      } })
      if (r.status !== 202) throw new PlatformError('unsure', 'SendGrid did not confirm the message, so it may not arrive.')
      return { id: r.headers.get('x-message-id') ?? '' }
    },
  }
}

export const providersOf = (call) => ({ mailchimp: mailchimp(call), brevo: brevo(call), sendgrid: sendgrid(call) })
