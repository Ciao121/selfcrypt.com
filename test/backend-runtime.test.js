import test from 'node:test';
import assert from 'node:assert/strict';
import { runBackend } from '../server/runtime.js';

const environment = { DB_NAME: 'selfcrypt', DB_USER: 'selfcrypt_app', DB_PASSWORD: 'local-secret', DB_SOCKET: '/tmp/mariadb.sock' };

function makeProcessAdapter() {
  const handlers = new Map();
  return {
    handlers,
    exitCode: undefined,
    exitStatus: undefined,
    once(signal, handler) { handlers.set(signal, handler); },
    exit(status) { this.exitStatus = status; }
  };
}

test('rejects invalid configuration before creating a pool or starting the service', async () => {
  const processAdapter = makeProcessAdapter();
  const errors = [];
  let pools = 0;
  const service = await runBackend({
    environment: { ...environment, DB_PASSWORD: '' },
    createPool: () => { pools += 1; },
    processAdapter,
    writeError: message => errors.push(message)
  });
  assert.equal(service, undefined);
  assert.equal(processAdapter.exitCode, 1);
  assert.deepEqual(errors, ['Missing or invalid DB_PASSWORD.\n']);
  assert.equal(pools, 0);
});

test('reports sanitized backend startup errors', async () => {
  const processAdapter = makeProcessAdapter();
  const errors = [];
  const service = await runBackend({
    environment,
    createPool: () => { throw new Error('database password leaked'); },
    processAdapter,
    writeError: message => errors.push(message)
  });
  assert.equal(service, undefined);
  assert.equal(processAdapter.exitCode, 1);
  assert.deepEqual(errors, ['Backend failed to start.\n']);
});

test('registers PM2 shutdown signals and exits after server and pool close', async () => {
  const processAdapter = makeProcessAdapter();
  let ended = 0;
  const service = await runBackend({
    environment,
    createPool: () => ({ end: async () => { ended += 1; } }),
    processAdapter,
    writeError: assert.fail
  });
  assert.ok(service);
  assert.equal(processAdapter.handlers.has('SIGINT'), true);
  assert.equal(processAdapter.handlers.has('SIGTERM'), true);
  await new Promise(resolve => {
    processAdapter.handlers.get('SIGTERM')();
    setImmediate(resolve);
  });
  assert.equal(processAdapter.exitStatus, 0);
  assert.equal(ended, 1);
  assert.equal(service.server.listening, false);
});

test('uses failure exit status if shutdown cannot close both resources', async () => {
  const processAdapter = makeProcessAdapter();
  const service = await runBackend({
    environment,
    createPool: () => ({ end: async () => { throw new Error('connector secret'); } }),
    processAdapter,
    writeError: assert.fail
  });
  await new Promise(resolve => {
    processAdapter.handlers.get('SIGINT')();
    setImmediate(resolve);
  });
  assert.equal(processAdapter.exitStatus, 1);
  assert.ok(service);
});
