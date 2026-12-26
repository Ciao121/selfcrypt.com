import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../server/config.js';

const socketEnvironment = { DB_NAME: 'selfcrypt', DB_USER: 'selfcrypt_app', DB_PASSWORD: 'local-secret', DB_SOCKET: '/run/mysqld/mysqld.sock' };

test('reads socket configuration and defaults to loopback', () => {
  const config = readConfig(socketEnvironment);
  assert.equal(config.host, '127.0.0.1');
  assert.deepEqual(config.database, {
    socketPath: '/run/mysqld/mysqld.sock', database: 'selfcrypt', user: 'selfcrypt_app', password: 'local-secret', connectionLimit: 5, connectTimeout: 5000
  });
});

test('reads TCP development configuration and explicit API port', () => {
  const config = readConfig({ DB_NAME: 'db', DB_USER: 'user', DB_PASSWORD: 'secret', DB_HOST: '127.0.0.1', DB_PORT: '3307', API_PORT: '3100' });
  assert.equal(config.port, 3100);
  assert.deepEqual(config.database, { host: '127.0.0.1', port: 3307, database: 'db', user: 'user', password: 'secret', connectionLimit: 5, connectTimeout: 5000 });
});

test('rejects every missing or blank database credential', () => {
  for (const name of ['DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    const environment = { ...socketEnvironment, [name]: '  ' };
    assert.throws(() => readConfig(environment), new RegExp(name));
  }
});

test('rejects incomplete or conflicting database connection settings', () => {
  assert.throws(() => readConfig({ DB_NAME: 'db', DB_USER: 'u', DB_PASSWORD: 'p' }), /DB_SOCKET or both DB_HOST and DB_PORT/);
  assert.throws(() => readConfig({ ...socketEnvironment, DB_HOST: 'localhost' }), /not both/);
  assert.throws(() => readConfig({ DB_NAME: 'db', DB_USER: 'u', DB_PASSWORD: 'p', DB_HOST: 'localhost' }), /DB_SOCKET or both DB_HOST and DB_PORT/);
});

test('rejects invalid database and API ports and wildcard API binds', () => {
  for (const value of ['abc', '0', '65536', '1.5']) {
    assert.throws(() => readConfig({ ...socketEnvironment, DB_SOCKET: undefined, DB_HOST: 'localhost', DB_PORT: value }), /DB_PORT/);
  }
  for (const value of ['abc', '0', '-1', '65536', '1.5']) {
    assert.throws(() => readConfig({ ...socketEnvironment, API_PORT: value }), /API_PORT/);
  }
  for (const value of ['', '0.0.0.0', '::', '192.168.1.2']) {
    assert.throws(() => readConfig({ ...socketEnvironment, API_HOST: value }), /API_HOST/);
  }
});
