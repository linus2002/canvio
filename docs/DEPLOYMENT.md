# Deployment

CANVIO is one Node process that serves the app, the API and the live connections on one address, with one data folder.

**What has been tried:** the built app and server on Windows, over plain HTTP, in the browsers listed in [TESTING.md](TESTING.md). **What has not:** a Linux server, HTTPS, the files in `deploy/`, and many people at once. Do a full rehearsal on a staging server first.

## What you need

- A server that keeps running and keeps its disk. Hosts that start a program for each request, or forget the disk between releases, do not work.
- Node 22.22 or newer
- A domain with HTTPS
- A place for backups that is not the same machine

Run exactly **one** process. Live rooms and limits are in its memory, and two processes on one database would not see each other's edits.

## Install

The paths match `deploy/canvio.service`.

```
useradd --system --home /var/lib/canvio canvio
mkdir -p /opt/canvio/releases
# copy the code to /opt/canvio/releases/1, then:
cd /opt/canvio/releases/1
npm ci
npm run build
ln -sfn /opt/canvio/releases/1 /opt/canvio/current
```

1. Copy `.env.production.example` to `/etc/canvio.env`, fill it in, and allow only root to read it: `chmod 600 /etc/canvio.env`. Create the secret with `openssl rand -base64 48`.
2. Copy `deploy/canvio.service` to `/etc/systemd/system/`, then run `systemctl enable --now canvio`.
3. Put your domain in `deploy/nginx.conf` and use it, or use another proxy that adds HTTPS, passes WebSocket connections on, and sets `X-Forwarded-For` and `X-Forwarded-Proto`.
4. Open `https://<domain>/api/workspace/health`. It should answer `{"ok":true,...}`.
5. Create an account, make a design, and edit it from two browsers.

If a setting is missing or wrong, the server says which one and does not start. See [ENVIRONMENT.md](ENVIRONMENT.md).

## Backups

Run one every day, and copy it to another machine:

```
# /etc/cron.d/canvio
15 3 * * * root systemd-run --wait --uid=canvio -p EnvironmentFile=/etc/canvio.env -p WorkingDirectory=/opt/canvio/current -E CANVIO_ENV=production /usr/bin/node server/index.mjs backup /var/lib/canvio-backups
```

Create `/var/lib/canvio-backups` for the `canvio` user first. The command ends with an error if the copy does not pass its check. CANVIO does not delete old backups, so remove them yourself. **Try a restore before you need one.**

## Update

1. Copy the new code to a new folder under `releases`, then run `npm ci`, `npm test` and `npm run build` there.
2. Run `CANVIO_ENV=production npm run check-settings` with the settings loaded.
3. Make a backup.
4. Point `current` to the new folder, and restart: `systemctl restart canvio`.
5. Check `/api/workspace/health` and the log.

The database is updated on start. People who are working lose the connection for a moment, keep their changes, and sync when the server is back.

## Go back to the last release

**If the update did not change the database** (the number of steps in `MIGRATIONS` is the same), point `current` to the old folder and restart.

**If it did**, the old release refuses to open the newer database. Use the backup from step 3:

```
systemctl stop canvio
mv /var/lib/canvio /var/lib/canvio-after-update      # keep it until you are sure
install -d -o canvio -g canvio -m 700 /var/lib/canvio
ln -sfn /opt/canvio/releases/<old> /opt/canvio/current
# as the canvio user, with the settings loaded:
npm run restore -- /var/lib/canvio-backups/<backup>
systemctl start canvio
```

Work done after the backup is not in it. Browsers that still have a design open, or opened it before, send their copy again when they return. Everyone has to sign in again.

## Watching it

- **Health:** `GET /api/workspace/health`, for example once a minute.
- **Log:** one JSON line per event: `journalctl -u canvio -o cat`. It has failed requests, slow requests (over 2 seconds), errors in browsers, failed saves, uploads and exports, AI failures, and refused requests.
- **Monitoring service:** set `CANVIO_LOG_URL`, and each error is also sent there as JSON, at most 30 a minute. This has only been tested against a stand-in.
- **Planned posts:** the server sends them itself, so it has to be running at that time. Posts that are more than an hour late are not sent, and people see why.
- **Disk:** the server does not watch free space. Set an alarm for the disk that holds the data folder.

## Staging

Use a second server, or a second folder, service, port and domain, with `CANVIO_ENV=staging`. It follows the same rules as production. Give it its own data folder and secret. Never point it at the production data. To test with real data, restore a backup into it, and remember that it then holds real people's work.

A restored backup also holds planned posts, but not the connections to social accounts. As long as nobody connects the real accounts in staging, it cannot send them a second time.
