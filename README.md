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

## Run as a Node.js server

Node.js 22+ is required. The server adapter reuses `worker.js` and exposes `/` and `/api/clients`:

```sh
cp .env.example .env
# Set OOOBS_TASK_TOKEN in .env, then:
node server.mjs
```

## Deploy to Ubuntu with Docker and Nginx

The Compose service binds to `127.0.0.1:3080`; host Nginx proxies `test.artofall.ru` to it.

1. Clone this repository on the server and enter the project directory:

   ```sh
   git clone https://github.com/iamentrepreneur/crm-erp-client-merge.git
   cd crm-erp-client-merge
   ```

2. Create the private environment file and set the API token:

   ```sh
   cp .env.example .env
   nano .env
   chmod 600 .env
   ```

3. Build and start the API container:

   ```sh
   docker compose -f docker-compose.server.yml up -d --build
   curl -fsS http://127.0.0.1:3080/health
   ```

4. Install the Nginx site. If either target path already exists, inspect and back it up before replacing it:

   ```sh
   sudo cp deploy/nginx/test.artofall.ru.conf /etc/nginx/sites-available/test.artofall.ru
   sudo ln -s /etc/nginx/sites-available/test.artofall.ru /etc/nginx/sites-enabled/test.artofall.ru
   sudo nginx -t && sudo systemctl reload nginx
   ```

5. Issue the TLS certificate and check the public endpoint:

   ```sh
   sudo certbot --nginx -d test.artofall.ru
   curl -fsS https://test.artofall.ru/api/clients
   ```

Keep `.env` on the server only; never commit it. The API token is read from `OOOBS_TASK_TOKEN` and is not included in the container image.
