/*
 * Services that can take payments for the marketplace. There is none yet: without one, resources can carry a price
 * but nobody can buy them, and the app says so. To add one, return it here when its keys are in the settings:
 *
 *   id, name
 *   checkout({ ref, title, price: { cents, currency }, fee, seller, back })  → { id, url }
 *       `ref` is our number for the order, `id` is theirs, `url` is the https page where the buyer pays.
 *   notice(headers, raw)  → null, or { id, type: 'paid' | 'refunded' | 'failed', cents, currency, fee? }
 *       Called with what the service sends us. It must check the signature over the raw bytes and throw when it is
 *       wrong. `cents` is the whole amount that was paid, or that was given back so far.
 *   payout?({ ref, seller, cents, currency })  → { id, state: 'sent' | 'paid' }
 *   payoutNotice?  as part of `notice`: { payout: id, state: 'paid' | 'failed', note? }
 *   member?(userId)  → whether somebody pays for a membership
 *
 * Nothing in CANVIO ever marks something as paid by itself.
 */
export const paymentProviders = (env) => { void env; return {} }
