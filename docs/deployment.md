# Deploying

The app is one Node process that serves both the website and the API, with SQLite in a file.

## Render (the whole app)

1. Push the repository to GitHub.
2. In Render: **New > Blueprint**, pick the repository. `render.yaml` creates the web service, generates `AUTH_SECRET` and `TICKET_SECRET`, and sets Node 22.
3. When it is live, open the URL. `/health` should answer `{"ok":true}`.
4. Optional: in the service's **Environment** tab set `TRANSFER_BANK_NAME`, `TRANSFER_ACCOUNT_NAME`, `TRANSFER_ACCOUNT_NUMBER` for the mock transfer screen. Keep real account numbers out of Git.

Free plan: no persistent disk, so the database is reset on each deploy or after the service sleeps and restarts, and demo data is seeded again. For lasting data use a paid instance, add a disk mounted at `/var/data`, and set `DATABASE_FILE=/var/data/tickets.sqlite`.

A free Render service sleeps when idle; the first request after a while takes about a minute.

## Vercel (the website, with the API on Render)

Vercel serverless functions cannot keep a SQLite file, so the API stays on Render and Vercel serves the static site and forwards `/api` to it.

1. In `vercel.json`, change both `destination` URLs to your real Render URL.
2. In Vercel: **Add New > Project**, import the same GitHub repository. Framework preset: Other. Output directory is `public` (already set). No build command.
3. Deploy. Pages come from Vercel; `/api/*` calls are proxied to Render, so the browser still sees one origin and the Content-Security-Policy keeps working.

## Local

```
node --version        # 22.13 or newer
npm start             # http://localhost:3000, demo data seeded on first run
npm test
```
