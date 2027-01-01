# Email

Email Studio (`/emails`) makes emails from blocks and writes HTML that mailboxes understand. It does not send to a list of readers. A sending service does that.

The code is in `src/features/email` and `server/email`.

## How it is built

| Part | Does |
| --- | --- |
| `model.ts` | The blocks, moving them, and checks of everything that is read |
| `html.ts` | Writes the email: tables, styles on each element, and a part for Outlook |
| `plainText.ts` | The same email as plain text |
| `rich.ts`, `typing.ts`, `TextTools.tsx` | Typing in place (Tiptap), cut down to what an email can hold |
| `merge.ts` | Fields: writing, checking and filling them in, and how each service writes them |
| `checks.ts` | What **Check** reports |
| `pictures.ts` | Makes pictures the right size when they leave |
| `people.ts` | Readers from a spreadsheet |
| `export.ts` | HTML, ZIP, test message, one email per person |
| `store.ts` | Opening, saving, recovery and undo |
| `Canvas.tsx`, `Panels.tsx`, `Inspector.tsx` | The editor |
| `templates.ts` | 26 templates in 18 kinds |
| `server/email/providers.mjs` | One object per sending service |
| `server/email/links.mjs` | Opens the links of an email |

The editor and the download use the same writer, so what you see is what goes out. The editor adds only marks for selecting.

**Storage.** An email is a project of the kind `email`. It holds blocks and points to pictures in the media library. Blocks that are saved for reuse stay in the browser they were saved in.

## Fields

`{{first_name|there}}` is the first name, or "there" when it is not known. Each download writes fields for one service:

| Service | First name with a fallback |
| --- | --- |
| Any | `{{first_name\|there}}` |
| Mailchimp | `*\|IF:FNAME\|**\|FNAME\|**\|ELSE:\|*there*\|END:IF\|*`. Not in the subject line, where Mailchimp has no conditions |
| Brevo | `{{ contact.FIRSTNAME \| default : "there" }}` |
| SendGrid | `{{insert first_name "default=there"}}` |

Your own fields must exist in the service under the same name. Values of people are always escaped, so a name cannot add code to an email.

**Fields > Choose a spreadsheet** reads people from Sheets, up to 5,000. They are used in the preview, and for **One email per person** (up to 1,000 files). The email remembers only which spreadsheet and which columns, not the people.

## Sending services

An account is needed, because the key is kept on the server. Connect one in the editor: **File menu > Send to a service**.

| Service | Save as template | Send a test | Pictures | The key needs |
| --- | --- | --- | --- | --- |
| Mailchimp | Yes | In Mailchimp itself | Uploaded to Mailchimp | An API key |
| Brevo | Yes, not active yet | Yes | Read from your website | An API key (`xkeysib-`) |
| SendGrid | Yes, as a dynamic template | Yes | Attached to a test. Read from your website in a template | "Mail Send" and "Template Engine", and read access to "Sender Verification" |

CANVIO never says that an email has arrived. "Accepted" means that the service confirmed it took the message. When the answer got lost, CANVIO says so and does not send again by itself.

In a team, its owner and administrators connect services. Everyone who may make designs there can use them.

**Not tried with real accounts.** All three were written from the services' documentation and are tested with stand-ins.

To add a service, add an object with `connect`, `template` and `test` to `providers.mjs`. A service that makes pictures of an email in many programs would add `render`. None is built in.

## Review

An online email can be sent to people for review. They, or anyone else who may comment on it, approve it or ask for changes. Who asked cannot approve it while there is someone else who can. Any change to the email takes an approval back.

## What mailboxes do with it

| Program | To know |
| --- | --- |
| All | No scripts, forms or embedded films. A video block is a picture with a link |
| Outlook for Windows, classic | Square corners instead of round ones |
| All | Backgrounds are plain colours. CANVIO offers no background pictures, because several programs leave them out |
| Gmail | Columns may stay side by side in some of its apps. Only common fonts |
| Fonts | Arial, Georgia and the like look the same everywhere. Other fonts show in Apple Mail and a few more, and the rest use a common one |
| Long emails | The check warns from 92 KB of HTML. Gmail is widely reported to cut off emails after about 102 KB |

This comes from documentation. The HTML was checked in Chrome at 320 to 1,200 pixels, without scripts. It was **not** opened in Outlook, Gmail or Apple Mail. Send yourself a test before you send to readers.

## Rules for marketing emails

**Check** looks for an unsubscribe link, a postal address, empty and broken links, missing descriptions, weak contrast, small text, fields without a fallback and mistakes in the HTML. It helps, but does not make an email lawful. Whether you may write to people depends on the country and on how you got their address.
