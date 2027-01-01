/*
 * Print companies. Each one is an object with what it can do; the rest of CANVIO only asks for that.
 *   products()                      what they print: see `cleanProduct` in index.mjs for the shape
 *   quote({ item, to })             a real price for one item to one place, with ways to ship it and how long it holds
 *   submit({ ref, item, to, shipping, price, file, name })
 *                                   places the order. `ref` is the same when a try is repeated, so a company can tell
 *                                   it has the order already. `file` is the print-ready PDF as a Blob.
 *                                   Gives { id, status, payAt } from the company's own answer.
 *   status(id)                      { status, tracking: { url, code } }
 *   cancel(id)                      optional; gives { status }
 * `pays` says who pays: 'account' when the company bills the owner of the key, or 'page' when `payAt` leads to a page
 * of the company where the buyer pays. CANVIO itself never takes money or card details.
 *
 * To add one, write a function here that takes `call` (the only way out, from ../social/net.mjs) and the server's
 * settings, and returns the object, or null while its settings are missing. Then name it in `ALL`.
 * Prices, delivery times and order numbers must always come from the company. Nothing may be made up here.
 */

/** None yet: no company has been connected and tried for real. */
const ALL = []

/** The companies this server is set up for, by their id. */
export const printProviders = (call, env) => Object.fromEntries(ALL.map((make) => make(call, env)).filter(Boolean).map((p) => [p.id, p]))
