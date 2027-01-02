# Security

This describes what is in the code today. Each protection names the test that covers it, or says that there is none. Nobody outside the project has reviewed or attacked CANVIO yet. Have that done before you store other people's confidential work.

## Accounts and sessions

| Protection | How | Checked by |
| --- | --- | --- |
| Passwords | scrypt (N = 32768, r = 8, p = 1), each with its own salt. 10 to 200 characters, without the most common ones | `workspace.test.ts` |
| Sessions | A random 256-bit key in a cookie that is `HttpOnly`, `SameSite=Lax`, and `Secure` with https. The database holds only its hash | `workspace.test.ts` |
| End of a session | 30 days after signing in, at sign-out, or from the list of devices in the profile. Open live connections close at once | `workspace.test.ts`, `production.test.ts` |
| New password | Ends all other sessions | `workspace.test.ts` |
| Reset and confirm links | Work once. A reset link lasts one hour, one made with `npm run reset-link` a day, and a confirmation two days. Only the hash is stored | `workspace.test.ts` |
| Guessing | Limits per address and account, see below | `workspace.test.ts` |
| Google and other sign-in | Authorization code with PKCE, `state` and `nonce`. An address only links to an existing account when the provider says it is confirmed | `workspace.test.ts`, against a stand-in. Never tried with the real Google |

Signing in gives the same answer for a wrong password and an unknown account. Registering does say when an email address already has an account. That is a deliberate choice for ease of use, slowed down by the limit on new accounts.

There is no two-step sign-in.

## Who may do what

`server/workspace/access.mjs` decides, for every request and every live message. The app hides buttons people cannot use, but nothing relies on that. A project someone cannot open gives the same answer as one that does not exist. When access is taken away, open windows are closed at once.

Checked by `workspace.test.ts`, `workspace-live.test.ts` and the browser tests `teams` and `together`.

## Social accounts

| Protection | How | Checked by |
| --- | --- | --- |
| Passwords of the platforms | Never asked for. People sign in on the platform's own page | `social-publish` |
| Backups | Hold no keys of social accounts | `social-team.test.ts` |
| Login | Authorization code. `state` works once, for 15 minutes, and only for the person who started. PKCE where the platform supports it (X, and TikTok desktop apps) | `social-send.test.ts` |
| Stored keys | AES-256-GCM with a key derived from `CANVIO_SECRET`, bound to the account they belong to. They are never sent to a browser or written to the log | `social-send.test.ts`, `social-publish` |
| Files for platforms | A signed address for one file, which ends after about six hours | `social-send.test.ts`. That it ends has no test |
| Notices from platforms | HMAC signature of the raw message. For TikTok also its time | `social-team.test.ts`, for TikTok |
| Who may publish | Checked on the server for every request, with the stages of approval | `social-team.test.ts` |
| Requests to platforms | HTTPS only, no redirects are followed, and only to addresses that the code or the platform itself names | No test |

All of this is tested against stand-ins, never with the real platforms.

## Spreadsheets

| Protection | How | Checked by |
| --- | --- | --- |
| Formulas run no code | They are read into a tree and worked out by CANVIO's own functions. There is no `eval`, and no function that reaches the network, files or the page | `sheets-engine.test.ts` |
| Protected cells | Each change is first tried on a copy on the server. One that touches protected cells is refused, also if it does not come from the page | `sheets-live.test.ts`, `sheets-team` |
| Files that are opened | Read in a worker, with limits on unpacked size, sheets, rows, cells and text. Macros and outside links are never run or followed | `sheets-files.test.ts` |
| CSV downloads | Text that another program would run as a formula gets an apostrophe in front | `sheets-files.test.ts` |
| History of changes | Only for people who may edit, because it holds removed values | `sheets-team` |

Protection is about who may change cells, not who may see them. Everyone who can open a spreadsheet receives all of it, hidden sheets included.

## Email

| Protection | How | Checked by |
| --- | --- | --- |
| Text in emails | Read into a list of allowed parts and written anew, so scripts, handlers and unknown code cannot get through. Links may only be web, mail and phone addresses | `email.test.ts` |
| Names and other values from a spreadsheet | Escaped wherever they are put in | `email.test.ts` |
| Preview | Shown in a frame without scripts | `email` |
| Keys of sending services | Encrypted like those of social accounts, bound to the connection, never sent to a browser | `email-server.test.ts` |
| Who may use a service | Only its owner, or the team it belongs to. Checked on each request | `email-server.test.ts`, `email-team` |
| What goes to a service | The server refuses HTML with scripts, frames, forms or event handlers | `email-server.test.ts` |
| Link check | Public addresses on ports 80 and 443 only, checked again at each redirect, so it cannot be used to look into your network | `email-server.test.ts`, `email-team` |
| Review | Emails and designs. Only people who may comment can answer, not the one who asked while someone else can. A change takes an approval back | `email-server.test.ts`, `email-team`, `play-review` |

## Print

| Protection | How | Checked by |
| --- | --- | --- |
| Colour profiles | Known by their content, up to 10 MB, and tried before they are kept | `print` |
| Orders | Only the person who made one can see or change it | `print-shop.test.ts` |
| Price | The server compares the price that was agreed to with the one it kept | `print-shop.test.ts` |
| Ordering twice | An order is taken before it is sent. An uncertain one is never sent again | `print-shop.test.ts` |
| Addresses | Encrypted, bound to the order, never sent to a browser, deleted 30 days after the end | `print-shop.test.ts` |

## Published pages

| Protection | How | Checked by |
| --- | --- | --- |
| No code from makers | A project is data. The server builds it again field by field, and the page runs one script, named by a one-time code in its Content-Security-Policy | `play-server.test.ts`, `publish` |
| Who can open it | Checked for the page, each file, each count and each answer | `play-server.test.ts`, `publish` |
| Passwords | Kept as a hash. A new one ends all open visits | `play-server.test.ts` |
| Right answers | Left out of the page unless the question gives feedback at once | `play-server.test.ts` |
| Marks | Made on the server | `play-server.test.ts` |
| Answers | Encrypted, bound to their row, deleted after the chosen time | `play-server.test.ts` |
| Files from visitors | Known kinds only, checked by content, limited in size and number, seen only by people who may edit | `play-server.test.ts` |
| Videos | The page has one more script, for the player. The video has to be one by its contents. Downloading it as a file works only when the maker allows it, which does not stop somebody from recording what they watch | `film-server.test.ts`, `recording-publish` |
| Camera, microphone, screen | Allowed for CANVIO itself, closed for published pages. Opened only after a button is pressed, and let go at the end | `production.test.ts`, `recording`, `recording-safe` |
| Other sites | Showing the page inside another site is off until the maker allows it | `play-server.test.ts`, `publish` |

## Marketplace

| Protection | How | Checked by |
| --- | --- | --- |
| Private projects | What is offered is a copy, built again field by field. Others never get the id of the project, and it stays closed to them | `market.test.ts`, `market` |
| Nothing before approval | Resource, pictures and files answer 404 to everybody but the maker and the reviewers | `market.test.ts` |
| Files | The kind has to fit the category and the content. Drawings with code or links are refused. No virus scanner | `market.test.ts` |
| Getting files | Needs an account that got the resource. Prices are checked on the server | `market.test.ts`, `market-desk` |
| Who may decide | Checked for every action. Reviewers cannot see or decide what is about their own work | `market-people.test.ts`, `market-desk` |
| Reviews | One for each person who got it, none by the maker | `market-people.test.ts` |
| Claims | Contact details are encrypted, not shown to the maker, and deleted a year after the decision | `market-people.test.ts` |
| Money | Only a signed message from a payment service makes an order paid, and only with the right amount. None is connected | `market-people.test.ts`, with a stand-in |

## Attacks

| Risk | Protection |
| --- | --- |
| Script in a page (XSS) | React escapes text. The Content-Security-Policy only runs scripts from the server itself, and the one short script in `index.html` by its fingerprint. SVG and HTML that come in are cleaned |
| Harmful uploads | Only known types, checked by content. Files are sent with `nosniff` and a sandboxing policy, so opening one directly runs nothing |
| Requests from other sites (CSRF) | Every change needs the `x-canvio` header and a matching `Origin`. Live connections need a matching `Origin` |
| SQL injection | Placeholders in all queries |
| Path traversal | Stored files are found only by a 64-digit fingerprint. The site serves only files inside `dist` |
| Guessing ids | Every request checks access. Link tokens are signed with HMAC-SHA-256 |
| Framing | `frame-ancestors 'self'` |
| Broken or hostile requests | Limits on size, time and rate. A malformed request gets an error and does not stop the server |
| Keys in the browser | AI, email, Sanity and monitoring keys are only read on the server. It refuses to start if a secret has a `VITE_` name |
| Fetching through the server | It only fetches files that it named itself in a search, proven by a seal, over HTTPS, from a short list of hosts, and only pictures and films |
| Drawings from outside | Drawings with scripts, links, styles or outside references are refused |
| Uploaded drawings | Scripts, event handlers, embedded pages, outside links and outside styles are taken out before the file is stored. Checked in a browser |
| The shared collection | Only administrators change it, checked on the server. That right can only be given by a command on the server. Drawings with code are refused, and files must be what they say they are |

Searching sends the words to Wikimedia Commons from the browser, and to Iconify, NASA, ambientCG and any library with a key through the server. Accounts, names and projects are never sent.

There are no CORS headers: other sites cannot read from the API.

## Limits

| What | Limit |
| --- | --- |
| All requests, per person or address | 1200 a minute |
| New accounts, per address | 10 an hour (`CANVIO_SIGNUPS_PER_HOUR`) |
| Sign-in | 8 tries in 15 minutes per account and address, 60 per address, and 40 an hour per account |
| Reset links, per address | 6 an hour |
| AI | 20 a minute, 2 at once, 100 a day (`CANVIO_AI_DAILY`) |
| Invitations, per person | 60 an hour |
| Uploads started, per person | 300 an hour, 10 at once |
| Live connections, per address | 240 a minute |
| People in one project | 100 at once |

Limits are kept in memory. They start again with the server, and count for one process only.

## Logs

- Fields whose names sound secret are blanked, and so is anything in a message that looks like a key or token. Request bodies and passwords are never logged.
- Errors from browsers arrive with the message, the place in the code and the kind of page. Texts in quotes and addresses are taken out first, because they can be titles, file names or links.
- The `audit` table keeps sign-ins, permission changes, removals and refused requests, with the network address, for one year. Team owners and administrators see the entries of their team.

Checked by `production.test.ts` and `problems.test.ts`.

## What you must take care of

- **HTTPS.** The server speaks plain HTTP and needs a proxy in front, see [DEPLOYMENT.md](DEPLOYMENT.md).
- **The data folder and backups.** They are not encrypted, and hold the signing secret. In the data folder, not in a backup, that secret also opens the stored keys of social accounts. Only the CANVIO account on the server should be able to read them.
- **`npm run dev` is for your own computer.** Never open it, `npm run preview` or `npm run collab` to a network. Only `npm start` is made for that.
- **Files in Sanity** can be opened by anyone who has their address.
- **Updates.** Run `npm audit` regularly.

If a secret leaks: change `CANVIO_SECRET`, or delete `secret` in the data folder, and restart. Links and invitations that were sent stop working, and social accounts and email services have to be connected again. Sessions are not tied to this secret. To end them all, stop the server and run `DELETE FROM sessions` on the database.
