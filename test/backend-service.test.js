import test from 'node:test';
import assert from 'node:assert/strict';
import { startService } from '../server/service.js';

const config = { host: '127.0.0.1', port: 0, database: {} };

test('starts on loopback and closes the HTTP server and database pool once', async () => {
  let ended = 0;
  const pool = { query: async () => [], end: async () => { ended += 1; } };
  const service = await startService({ config, pool });
  assert.equal(service.server.address().address, '127.0.0.1');
  await Promise.all([service.close(), service.close()]);
  assert.equal(ended, 1);
  assert.equal(service.server.listening, false);
});

test('creates a database pool from validated database configuration', async () => {
  let options;
  const pool = { query: async () => [], end: async () => {} };
  const service = await startService({ config, createPool: value => { options = value; return pool; } });
  assert.deepEqual(options, config.database);
  await service.close();
});

test('closes the pool and returns a sanitized error when the HTTP server cannot start', async () => {
  let ended = 0;
  const pool = { end: async () => { ended += 1; throw new Error('secret db failure'); } };
  const serverFactory = () => ({
    once(event, callback) { this.errorHandler = callback; },
    removeListener() {},
    listen() { queueMicrotask(() => this.errorHandler(new Error('port failure'))); }
  });
  await assert.rejects(startService({ config, pool, serverFactory }), error => {
    assert.equal(error.message, 'Backend failed to start.');
    assert.doesNotMatch(error.message, /secret|port failure/);
    return true;
  });
  assert.equal(ended, 1);
});

test('reports shutdown failures without returning internal server errors', async () => {
  let ended = 0;
  const serverFactory = () => ({
    once() {},
    removeListener() {},
    listen(port, host, callback) { callback(); },
    close(callback) { callback(new Error('internal close detail')); }
  });
  const service = await startService({ config, pool: { end: async () => { ended += 1; } }, serverFactory });
  await assert.rejects(service.close(), error => {
    assert.equal(error.message, 'Backend shutdown failed.');
    assert.doesNotMatch(error.message, /internal close detail/);
    return true;
  });
  assert.equal(ended, 1);
});

test('reports database pool shutdown failures without exposing connector errors', async () => {
  const service = await startService({ config, pool: { end: async () => { throw new Error('password=secret'); } } });
  await assert.rejects(service.close(), error => {
    assert.equal(error.message, 'Backend shutdown failed.');
    assert.doesNotMatch(error.message, /secret/);
    return true;
  });
});
