# CRM + ERP client merger

Node.js API that fetches every page from the CRM and ERP sources, normalizes Russian phone numbers and emails, suppresses shared service contacts, merges records transitively, and returns a UTF-8 JSON report.

## Requirements

- Node.js 22+
- Docker Engine and Docker Compose for server deployment
- Nginx and Certbot on the Ubuntu host

## Run locally

Create a private `.env` file:

```sh
cp .env.example .env
```

Set `OOOBS_TASK_TOKEN` in `.env`, then run:

```sh
npm start
```

The API responds at `http://localhost:3000/` and `http://localhost:3000/api/clients`.

## Deploy to Ubuntu with Docker and Nginx

The Compose service binds to `127.0.0.1:3080`; host Nginx proxies `test.artofall.ru` to it.

1. Clone this repository on the server and enter the project directory:

   ```sh
   cd /opt/apps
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

Keep `.env` on the server only; never commit it. The API token is read from `OOOBS_TASK_TOKEN` and is not included in the container image. The report excludes clients whose aggregated `amount` is below 200; `duplicates_merged` is calculated before that filter.
