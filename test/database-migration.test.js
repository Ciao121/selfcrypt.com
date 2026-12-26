import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../database/migrations/001_initial_schema.sql', import.meta.url), 'utf8');
const environmentExample = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const gitignore = await readFile(new URL('../.gitignore', import.meta.url), 'utf8');

test('initial MariaDB migration defines the approved service data tables', () => {
  const tables = [...migration.matchAll(/CREATE TABLE ([a-z_]+)/g)].map((match) => match[1]);

  assert.deepEqual(tables, [
    'storage_providers',
    'vaults',
    'vault_folders',
    'vault_files',
    'vault_folder_files',
    'vault_folder_children',
    'upload_sessions',
    'temporary_fragment_placements',
    'storage_cleanup_queue',
    'vault_auth_challenges'
  ]);
  assert.equal((migration.match(/ENGINE=InnoDB/g) ?? []).length, tables.length);
});

test('vault and file material is represented by opaque IDs and ciphertext only', () => {
  assert.match(migration, /vault_id BINARY\(16\) NOT NULL/);
  assert.match(migration, /ed25519_public_key BINARY\(32\) NOT NULL/);
  assert.match(migration, /encrypted_metadata MEDIUMBLOB NOT NULL/);
  assert.match(migration, /crypto_version VARCHAR\(16\) NOT NULL/);
  assert.match(migration, /status ENUM\('uploading', 'completed', 'failed', 'deleted'\)/);
  assert.match(migration, /deleted_at TIMESTAMP NULL/);
  assert.match(migration, /status <> 'completed' OR map_provider_id IS NOT NULL/);
  assert.match(migration, /\(status = 'deleted'\) = \(deleted_at IS NOT NULL\)/);
  assert.doesNotMatch(migration, /\b(filename|folder_name|file_path|plaintext_metadata)\b/i);
});

test('managed storage and temporary work retain provider object references', () => {
  assert.match(migration, /endpoint VARCHAR\(2048\) NOT NULL/);
  assert.match(migration, /region VARCHAR\(255\) NOT NULL/);
  assert.match(migration, /bucket VARCHAR\(255\) NOT NULL/);
  assert.match(migration, /credential_ref VARCHAR\(255\) NOT NULL/);
  assert.match(migration, /fragment_count_n TINYINT UNSIGNED NOT NULL/);
  assert.match(migration, /recovery_threshold_k TINYINT UNSIGNED NOT NULL/);
  assert.match(migration, /CHECK \(fragment_count_n BETWEEN 3 AND 10 AND recovery_threshold_k BETWEEN 2 AND fragment_count_n - 1\)/);
  assert.match(migration, /CREATE TABLE temporary_fragment_placements/);
  assert.match(migration, /CREATE TABLE storage_cleanup_queue/);
  assert.match(migration, /status ENUM\('pending', 'processing'\)/);
  assert.doesNotMatch(migration, /\b(access_key|secret_access_key|password)\b/i);
});

test('folder index uses opaque relationships and auth challenges bind one operation', () => {
  assert.match(migration, /CREATE TABLE vault_folder_files/);
  assert.match(migration, /CREATE TABLE vault_folder_children/);
  assert.match(migration, /requested_operation VARCHAR\(128\) NOT NULL/);
  assert.match(migration, /expires_at TIMESTAMP NOT NULL/);
  assert.match(migration, /status ENUM\('pending', 'consumed', 'expired'\)/);
  assert.match(migration, /UNIQUE KEY uq_auth_challenge_hash/);
});

test('relations use restrictive foreign keys and migration avoids newer SQL features', () => {
  assert.match(migration, /REFERENCES vaults \(vault_id\) ON DELETE RESTRICT/);
  assert.match(migration, /REFERENCES storage_providers \(provider_id\) ON DELETE RESTRICT/);
  assert.match(migration, /REFERENCES upload_sessions \(upload_id\) ON DELETE RESTRICT/);
  assert.doesNotMatch(migration, /JSON\b|GENERATED ALWAYS|CREATE SEQUENCE/i);
});

test('database environment example contains placeholders and local secrets stay ignored', () => {
  for (const variable of ['DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_SOCKET']) {
    assert.match(environmentExample, new RegExp(`^${variable}=replace_with_|^${variable}=/path/to/`, 'm'));
  }
  assert.match(environmentExample, /^# DB_HOST=replace_with_development_host$/m);
  assert.match(environmentExample, /^# DB_PORT=replace_with_development_port$/m);
  assert.match(gitignore, /^\.env$/m);
  assert.match(gitignore, /^\.env\.\*$/m);
  assert.match(gitignore, /^!\.env\.example$/m);
  assert.doesNotMatch(environmentExample, /\/etc\/selfcrypt|localhost|127\.0\.0\.1|3306/);
});
