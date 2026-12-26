import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiServer } from '../server/app.js';

async function withServer(pool, callback, options) {
  const server = createApiServer(pool, options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('serves liveness without querying MariaDB and returns protective headers', async () => {
  let queries = 0;
  await withServer({ query: async () => { queries += 1; } }, async url => {
    const response = await fetch(`${url}/health/live`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'live' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  });
  assert.equal(queries, 0);
});

test('readiness executes a simple database query', async () => {
  const queries = [];
  await withServer({ query: async sql => { queries.push(sql); return [{ result: 1 }]; } }, async url => {
    const response = await fetch(`${url}/health/ready`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ready' });
  });
  assert.deepEqual(queries, ['SELECT 1']);
});

test('readiness returns a generic error without leaking database details', async () => {
  await withServer({ query: async () => { throw new Error('password=private-db-secret'); } }, async url => {
    const response = await fetch(`${url}/health/ready`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Service unavailable.' });
    assert.doesNotMatch(await response.text().catch(() => ''), /private-db-secret/);
  });
});

test('rejects unsupported methods and unknown paths with generic errors', async () => {
  await withServer({ query: async () => [] }, async url => {
    const method = await fetch(`${url}/health/live`, { method: 'POST' });
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('allow'), 'GET');
    assert.deepEqual(await method.json(), { error: 'Method not allowed.' });
    const missing = await fetch(`${url}/private-route`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'Not found.' });
  });
});

test('limits requests per client inside a fixed window', async () => {
  let time = 0;
  await withServer({ query: async () => [] }, async url => {
    for (let count = 0; count < 120; count += 1) {
      assert.equal((await fetch(`${url}/health/live`)).status, 200);
    }
    const limited = await fetch(`${url}/health/live`);
    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { error: 'Too many requests.' });
    time = 60_001;
    assert.equal((await fetch(`${url}/health/live`)).status, 200);
  }, { now: () => time });
});
