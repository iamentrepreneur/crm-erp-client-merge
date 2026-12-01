import { createServer } from 'node:http';
import worker from './worker.js';

const token = process.env.OOOBS_TASK_TOKEN;
const port = Number(process.env.PORT ?? 3000);

if (!token) {
  throw new Error('OOOBS_TASK_TOKEN is required');
}

const server = createServer(async (incoming, outgoing) => {
  if (incoming.url === '/health' && incoming.method === 'GET') {
    outgoing.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    outgoing.end('ok');
    return;
  }

  if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
    outgoing.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', Allow: 'GET, HEAD' });
    outgoing.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const requestUrl = new URL(incoming.url ?? '/', `http://${incoming.headers.host ?? 'localhost'}`);
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const request = new Request(requestUrl, { method: incoming.method, headers });
    const response = await worker.fetch(request, { OOOBS_TASK_TOKEN: token });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (incoming.method === 'HEAD') {
      outgoing.end();
      return;
    }
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    const body = JSON.stringify({ error: 'Internal server error' });
    outgoing.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    outgoing.end(body);
    console.error('Request failed:', error instanceof Error ? error.message : 'unknown error');
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`CRM/ERP API listening on port ${port}`);
});
