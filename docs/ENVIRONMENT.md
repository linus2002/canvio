# Settings

The server checks every setting before it starts and names what is wrong. To check without starting:

```
CANVIO_ENV=production npm run check-settings
```

## Where settings come from

The first place that names a value wins:

1. the environment of the process
2. `.env.local` (this computer)
3. `.env.<CANVIO_ENV>`, such as `.env.production`
4. `.env`

`CANVIO_ENV` itself must be set in the environment of the process, because it decides which file is read. Git ignores all of these files. Only the examples, which hold no secrets, are kept with the code:

| Copy | To | For |
| --- | --- | --- |
| `.env.example` | `.env.local` | Your own computer |
| `.env.test.example` | `.env.test` | A server for tests |
| `.env.staging.example` | `.env.staging` | A rehearsal of the real site |
| `.env.production.example` | `.env.production` | The real site |

`npm run dev` and `npm run preview` are read by Vite: `.env.local`, `.env`, and the files for its own mode. They do not run the checks below.

## What each environment changes

| | development, test | staging, production |
| --- | --- | --- |
| Log lines | Plain text | JSON |
| `CANVIO_PUBLIC_URL` | Optional | Required, and must be `https://` |
| `CANVIO_DATA_DIR` | `.canvio-data` in the project | Required |
| Missing email or proxy setting | Silent | A warning at the start |

Staging and production follow the same rules, so a setting that fails in production fails in staging first. Give them different data folders and secrets.

## All settings

| Name | Default | Meaning |
| --- | --- | --- |
| `CANVIO_ENV` | `development` | `development`, `test`, `staging` or `production` |
| `PORT`, `HOST` | `4300`, `127.0.0.1` | Where the server listens. Keep the default host behind a proxy |
| `CANVIO_PUBLIC_URL` | | The address people use. It goes in links and email, turns on `Secure` cookies and HSTS when it is https, and requests from other sites are refused |
| `CANVIO_DATA_DIR` | `.canvio-data` | Database, files and signing secret. Back it up |
| `CANVIO_SECRET` | made on first start | Signs links, at least 32 characters. If it changes, links and invitations that were sent stop working, and social accounts and email services have to be connected again. People stay signed in |
| `CANVIO_TRUST_PROXY` | | `1` only behind your own proxy, so limits count the visitor and not the proxy |
| `CANVIO_QUOTA_GB` | `5` | Space for uploaded files per person and per team |
| `CANVIO_SIGNUPS_PER_HOUR` | `10` | New accounts per network address |
| `CANVIO_MARKET_FEE` | `0` | Your share of a sale in the marketplace, in percent. Only used once a payment service is connected, see [MARKETPLACE.md](MARKETPLACE.md#money) |
| `CANVIO_MARKET_HOLD_DAYS` | `14` | How long a sale waits before it can be paid out |
| `CANVIO_MAIL_URL`, `CANVIO_MAIL_TOKEN` | | Email. CANVIO sends `POST { "to", "subject", "text" }` with the token as `Bearer` |
| `CANVIO_GOOGLE_CLIENT_ID`, `CANVIO_GOOGLE_CLIENT_SECRET` | | Google sign-in. Return address: `<public URL>/api/workspace/auth/google/callback` |
| `CANVIO_OIDC_NAME`, `_ISSUER`, `_AUTHORIZE_URL`, `_TOKEN_URL`, `_CLIENT_ID`, `_CLIENT_SECRET` | | Any other OpenID Connect provider |
| `CANVIO_UNSPLASH_KEY`, `CANVIO_PEXELS_KEY`, `CANVIO_PIXABAY_KEY` | | More photos and videos in Elements. A library without a key is not offered |
| `CANVIO_OPENVERSE_ID`, `CANVIO_OPENVERSE_SECRET` | | Openly licensed photos and sounds from Openverse. See [LIBRARY.md](LIBRARY.md) |
| `CANVIO_META_APP_ID`, `CANVIO_META_APP_SECRET` | | Facebook Pages and Instagram, see [SOCIAL.md](SOCIAL.md#connect-a-platform) |
| `CANVIO_TIKTOK_CLIENT_KEY`, `CANVIO_TIKTOK_CLIENT_SECRET` | | TikTok |
| `CANVIO_LINKEDIN_CLIENT_ID`, `CANVIO_LINKEDIN_CLIENT_SECRET` | | LinkedIn |
| `CANVIO_LINKEDIN_PAGES` | | `1` once LinkedIn has approved your app for company pages |
| `CANVIO_PINTEREST_APP_ID`, `CANVIO_PINTEREST_APP_SECRET` | | Pinterest |
| `CANVIO_YOUTUBE_CLIENT_ID`, `CANVIO_YOUTUBE_CLIENT_SECRET` | | YouTube |
| `CANVIO_X_CLIENT_ID`, `CANVIO_X_CLIENT_SECRET` | | X |
| `CANVIO_META_WEBHOOK_TOKEN` | | At least 16 characters, for notices from Meta |
| `CANVIO_SOCIAL_TEST_HOST` | | Only for tests: sends everything to a stand-in. Refused in staging and production |
| `CANVIO_AI_URL`, `CANVIO_AI_KEY` | | The AI service, see [API.md](API.md#ai-service) |
| `CANVIO_AI_DAILY` | `100` | Finished AI requests per person in 24 hours |
| `CANVIO_AI_TIMEOUT` | `90` | Seconds to wait for the AI service |
| `CANVIO_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `CANVIO_LOG_URL`, `CANVIO_LOG_TOKEN` | | A monitoring service that receives each error as a JSON `POST` |
| `SANITY_PROJECT_ID`, `SANITY_DATASET`, `SANITY_TOKEN` | | Cloud library. Only read by `npm run dev` and `npm run preview` |
| `VITE_COLLAB_WS_URL` | | Address of the simple relay. Built into the browser code |

Every name that starts with `VITE_` is sent to the browser. The server refuses to start if such a name contains `KEY`, `SECRET`, `TOKEN` or `PASSWORD`.
