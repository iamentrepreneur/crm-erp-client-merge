# CRM + ERP client merger

A Cloudflare Worker that fetches every page from the CRM and ERP APIs, normalizes Russian phone numbers and emails, suppresses shared service contacts, merges records transitively, and returns a UTF-8 JSON report.

## Run locally

Requires Node.js 22+ and Wrangler:

```sh
npm install
npx wrangler dev
```

Set the API token for local development in `.dev.vars`:

```env
OOOBS_TASK_TOKEN=your-token
```

Do not commit `.dev.vars`.

## Deploy

```sh
npx wrangler secret put OOOBS_TASK_TOKEN
npx wrangler deploy
```

The Worker responds at `/` and `/api/clients`. The `amount < 200` report filter is applied after merging; `duplicates_merged` is computed before that filter.
