# LingQuest v12 Vercel-LiveStats

This package is designed for Vercel.

## What it includes

- `index.html` — participant demo
- `admin.html` — admin stats dashboard
- `api/track.js` — records participant events
- `api/events.js` — reads all participant sessions for admin stats
- `vercel-test.html` — backend test page
- `package.json` — includes `@vercel/blob`
- `vercel.json` — Vercel routing/function settings

## Required Vercel setup

You must create a Vercel Blob store and connect it to this Vercel project.
That creates `BLOB_READ_WRITE_TOKEN`, which the API functions need.

Optional:
- Add `LINGQUEST_ADMIN_KEY` environment variable to protect `/admin.html`.

## Test URLs after deployment

- Demo: `/`
- Admin: `/admin.html`
- Backend test: `/vercel-test.html`
- Read stats API: `/api/events`
- Write stats API: `/api/track`
