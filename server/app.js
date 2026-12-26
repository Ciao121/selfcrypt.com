import { createServer } from 'node:http';
import { createVaultApi } from './vault-api.js';

const WINDOW_MS = 60_000;
const REQUEST_LIMIT = 120;

export function createApiServer(pool, { now = Date.now, randomBytes } = {}) {
  const requests = new Map();
  const api = createVaultApi(pool, { now, randomBytes });
  const server = createServer((request, response) => {
    const address = request.socket.remoteAddress;
    const currentTime = now();
    const previous = requests.get(address);
    const bucket = previous && currentTime - previous.startedAt < WINDOW_MS
      ? previous
      : { startedAt: currentTime, count: 0 };
    bucket.count += 1;
    requests.set(address, bucket);

    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (bucket.count > REQUEST_LIMIT) {
      send(response, 429, { error: 'Too many requests.' });
      return;
    }
    if (request.url === '/health/live' && request.method === 'GET') {
      send(response, 200, { status: 'live' });
      return;
    }
    if (request.url === '/health/ready' && request.method === 'GET') {
      void pool.query('SELECT 1').then(() => send(response, 200, { status: 'ready' }))
        .catch(() => send(response, 503, { error: 'Service unavailable.' }));
      return;
    }
    if (request.url?.startsWith('/api/v1/')) {
      void api.handle(request, response);
      return;
    }
    if (request.url === '/health/live' || request.url === '/health/ready') {
      response.setHeader('Allow', 'GET');
      send(response, 405, { error: 'Method not allowed.' });
      return;
    }
    send(response, 404, { error: 'Not found.' });
  });

  server.maxHeadersCount = 50;
  server.maxHeaderSize = 16 * 1024;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = REQUEST_LIMIT;
  return server;
}

function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}
