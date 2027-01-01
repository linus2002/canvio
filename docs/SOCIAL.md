# Social media

Plan posts, send them to several platforms and see how they did. It is at `/social` and needs a CANVIO account.

**None of this has been tried with a real platform yet.** Every connection follows the platform's published interface, and is tested against stand-ins on your own computer. Try each platform with a test account before you rely on it.

## Connect a platform

CANVIO comes without keys. For each platform you want, register your own app with it, then put its two keys in `.env.local` (or the settings of your server) and restart. **Accounts** then offers a **Connect** button. People sign in on the platform's own page, and CANVIO never sees their password.

| Platform | Register the app at | Settings |
| --- | --- | --- |
| Facebook Pages and Instagram | [developers.facebook.com](https://developers.facebook.com) | `CANVIO_META_APP_ID`, `CANVIO_META_APP_SECRET` |
| TikTok | [developers.tiktok.com](https://developers.tiktok.com) | `CANVIO_TIKTOK_CLIENT_KEY`, `CANVIO_TIKTOK_CLIENT_SECRET` |
| LinkedIn | [developer.linkedin.com](https://developer.linkedin.com) | `CANVIO_LINKEDIN_CLIENT_ID`, `CANVIO_LINKEDIN_CLIENT_SECRET` |
| Pinterest | [developers.pinterest.com](https://developers.pinterest.com) | `CANVIO_PINTEREST_APP_ID`, `CANVIO_PINTEREST_APP_SECRET` |
| YouTube | [console.cloud.google.com](https://console.cloud.google.com), with "YouTube Data API v3" on | `CANVIO_YOUTUBE_CLIENT_ID`, `CANVIO_YOUTUBE_CLIENT_SECRET` |
| X | [developer.x.com](https://developer.x.com) | `CANVIO_X_CLIENT_ID`, `CANVIO_X_CLIENT_SECRET` |

Give the platform this return address, exactly:

```
<address of CANVIO>/api/workspace/social/connect/<name>/callback
```

`<name>` is `meta`, `tiktok`, `linkedin`, `pinterest`, `youtube` or `x`. On your own computer the address starts with `http://localhost:` and the port you use.

### Permissions to ask for

| App | Permissions |
| --- | --- |
| Meta | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `publish_video`, `read_insights`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights` |
| TikTok | `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish`, `video.list` |
| LinkedIn | `openid`, `profile`, `w_member_social`. For company pages also `r_organization_social`, `w_organization_social`, `rw_organization_admin` |
| Pinterest | `boards:read`, `boards:write`, `pins:read`, `pins:write`, `user_accounts:read` |
| YouTube | `youtube.upload`, `youtube.readonly` |
| X | `tweet.read`, `tweet.write`, `users.read`, `media.write`, `offline.access` |

## What works where

Planning works for all of them, because CANVIO's server keeps the plan and sends at the time.

| Platform | Accounts | Posts | Numbers |
| --- | --- | --- | --- |
| Facebook | Pages | Text, link, up to 10 pictures, one video | Views, reach, likes, comments, shares, clicks, followers. None for videos |
| Instagram | Business and creator accounts linked to a Page | Feed, up to 10 files, story, reel | Views, reach, likes, comments, shares, saves, followers |
| TikTok | Any | One video, or up to 35 pictures | Views, likes, comments, shares, followers |
| LinkedIn | Profiles, and company pages after approval | Text, link, up to 20 pictures, one video | Company pages only: impressions, reach, likes, comments, shares, clicks, followers |
| Pinterest | Any | Pin with up to 5 pictures, or a video | Impressions, likes, comments, saves, clicks, followers |
| YouTube | Channels | Video, Short | Views, likes, comments, followers |
| X | Any | Text, link, up to 4 pictures, one video | Impressions, likes, comments, shares, saves, followers |

A number that a platform does not give is shown as not available, with the reason. It is never estimated.

## Limits set by the platforms

| Platform | What to expect |
| --- | --- |
| Meta | Until it has reviewed your app, only accounts of people who have a role in the app can connect |
| Instagram | It fetches pictures from your server, so pictures and carousels need `CANVIO_PUBLIC_URL` with https. Reels and story videos do not |
| TikTok | Until it has reviewed your app, posts are private. Pictures need a public https address that you have confirmed with TikTok. A return address on `localhost` works only for apps of the type "Desktop" |
| LinkedIn | A personal connection ends after 60 days and must be made again. CANVIO warns a week before. Company pages also need `CANVIO_LINKEDIN_PAGES=1` |
| Pinterest | With trial access, only the person who made a pin can see it |
| YouTube | About 100 uploads a day per app. Google can keep videos from unreviewed apps private |
| X | Charges the owner of the app for each post and each look at the numbers. So CANVIO fetches these numbers only when someone presses **Refresh** |

Platforms change their rules often. Check their pages before you plan around them.

## How a post is sent

1. **Schedule** stores the post and its time in the database. No browser has to stay open, but **the CANVIO server has to be running at that time**.
2. At the time, each account gets its own task. One account failing does not stop the others.
3. A post counts as published only once the platform has confirmed it. Until then it says "Publishing".
4. When a platform has trouble, CANVIO tries again after 1, 5, 15, 60 and 180 minutes. When a platform asks to wait, it waits that long.
5. When a platform refuses a post, it fails at once and says why. **Try again** sends only to the accounts that failed.

Two cases are left to a person, so that nothing goes out twice or at a strange moment:

- **The answer got lost.** If the last request may have arrived, CANVIO does not repeat it. It asks you to look at the account first.
- **The server was off.** If a post is more than an hour late, it is not sent. Choose a new time, or send it now.

A repeating post makes a copy for each date, so every one has its own result and numbers. Times keep to the clock of the chosen time zone, also when summer time starts or ends.

## In a team

| | May |
| --- | --- |
| Owner, administrator | Everything, including connecting accounts |
| Editor | Write posts, and ask for approval. Publish only if named under **Settings** |
| Commenter | See and comment |
| Viewer | See |

**Settings** can set stages of approval, each with its own people. Every stage has to approve. If the content changes after that, the approval is gone and has to be asked for again.

## Notices from platforms (optional)

Meta and TikTok can tell CANVIO when something changes, so it does not have to ask as often. Give them:

```
<address of CANVIO>/api/workspace/social/hooks/meta
<address of CANVIO>/api/workspace/social/hooks/tiktok
```

For Meta, choose a word of at least 16 characters, set it as `CANVIO_META_WEBHOOK_TOKEN`, and enter the same one there. Notices without a valid signature are refused.

## Add a platform

One file in `server/social/platforms/`, named once in `index.mjs` beside it, which describes what the file must offer. Its rules for texts and files go in `shared/social.mjs`. The engine that plans and sends knows nothing about any one platform.
