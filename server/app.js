import { createServer } from 'node:http';

const WINDOW_MS = 60_000;
const REQUEST_LIMIT = 120;

export function createApiServer(pool, { now = Date.now } = {}) {
  const requests = new Map();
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
      response.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end('{"error":"Too many requests."}');
      return;
    }

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET', 'Content-Type': 'application/json; charset=utf-8' });
      response.end('{"error":"Method not allowed."}');
      return;
    }
    if (request.url === '/health/live') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end('{"status":"live"}');
      return;
    }
    if (request.url === '/health/ready') {
      void pool.query('SELECT 1').then(() => {
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end('{"status":"ready"}');
      }).catch(() => {
        response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end('{"error":"Service unavailable."}');
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end('{"error":"Not found."}');
  });

  server.maxHeadersCount = 50;
  server.maxHeaderSize = 16 * 1024;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = REQUEST_LIMIT;
  return server;
}
