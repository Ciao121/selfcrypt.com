import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { createApiServer } from '../server/app.js';
import { createVaultApi, signedMessage } from '../server/vault-api.js';

const vaultId = Buffer.alloc(16, 1).toString('base64url');

class MemoryDatabase {
  constructor() {
    this.vaults = new Map();
    this.challenges = new Map();
    this.folders = new Map();
    this.children = [];
    this.files = [];
    this.providers = 2;
    this.transactionTail = Promise.resolve();
    this.consumeFailure = false;
    this.throwOnFolderRead = false;
    this.missingRevision = false;
    this.missingPreference = false;
    this.rollbackFails = false;
  }
  async query(sql, values = []) {
    if (sql.startsWith('INSERT IGNORE INTO vaults')) {
      const key = values[0].toString('base64url');
      if (this.vaults.has(key)) return { affectedRows: 0 };
      this.vaults.set(key, { key: values[1], revision: 0, preferences: null });
      return { affectedRows: 1 };
    }
    if (sql.startsWith('SELECT vault_id FROM vaults')) return this.vaults.has(values[0].toString('base64url')) ? [{ vault_id: values[0] }] : [];
    if (sql.startsWith('INSERT INTO vault_auth_challenges')) {
      this.challenges.set(values[0].toString('base64url'), {
        hash: values[2], operation: values[3], method: values[4], path: values[5], digest: values[6], expires: new Date(values[7]), status: 'pending', vault: values[1].toString('base64url')
      });
      return { affectedRows: 1 };
    }
    if (sql.startsWith('SELECT COUNT(*)')) return [{ available: this.providers }];
    if (sql.includes('FROM vault_auth_challenges c JOIN vaults v')) {
      const challenge = this.challenges.get(values[0].toString('base64url'));
      const vault = this.vaults.get(values[1].toString('base64url'));
      if (!challenge || !vault || challenge.vault !== values[1].toString('base64url')) return [];
      return [{ challenge_hash: challenge.hash, requested_operation: challenge.operation, requested_method: challenge.method, requested_path: challenge.path, request_digest: challenge.digest, expires_at: challenge.expires, status: challenge.status, ed25519_public_key: vault.key }];
    }
    if (sql.startsWith('UPDATE vault_auth_challenges')) {
      const challenge = this.challenges.get(values[0].toString('base64url'));
      if (this.consumeFailure) { this.consumeFailure = false; return { affectedRows: 0 }; }
      if (!challenge || challenge.status !== 'pending') return { affectedRows: 0 };
      challenge.status = 'consumed';
      return { affectedRows: 1 };
    }
    if (sql.startsWith('SELECT revision FROM vaults')) {
      if (this.missingRevision) return [];
      const vault = this.vaults.get(values[0].toString('base64url'));
      return vault ? [{ revision: vault.revision }] : [];
    }
    if (sql.startsWith('UPDATE vaults SET encrypted_preferences')) {
      const vault = this.vaults.get(values[1].toString('base64url'));
      vault.preferences = values[0]; vault.revision += 1;
      return { affectedRows: 1 };
    }
    if (sql.startsWith('UPDATE vaults SET revision')) {
      const vault = this.vaults.get(values[0].toString('base64url'));
      vault.revision += 1;
      return { affectedRows: 1 };
    }
    if (sql.includes('encrypted_preferences AS encryptedPreferences')) {
      if (this.missingPreference) return [];
      const vault = this.vaults.get(values[0].toString('base64url'));
      return vault ? [{ revision: vault.revision, encryptedPreferences: vault.preferences }] : [];
    }
    if (sql.startsWith('SELECT folder_id FROM vault_folders')) {
      return this.folders.has(`${values[0].toString('base64url')}:${values[1].toString('base64url')}`) ? [{ folder_id: values[1] }] : [];
    }
    if (sql.startsWith('INSERT INTO vault_folders')) {
      this.folders.set(`${values[0].toString('base64url')}:${values[1].toString('base64url')}`, values[2]);
      return { affectedRows: 1 };
    }
    if (sql.startsWith('INSERT INTO vault_folder_children')) {
      this.children.push({ entry: values[0], vault: values[1], parent: values[2], child: values[3] });
      return { affectedRows: 1 };
    }
    if (sql.startsWith('SELECT c.child_folder_id')) {
      if (this.throwOnFolderRead) throw new Error('injected query failure');
      return this.children.filter(item => item.vault.equals(values[0]) && sameNullable(item.parent, values[1])).map(item => ({ id: item.child, encryptedMetadata: this.folders.get(`${values[0].toString('base64url')}:${item.child.toString('base64url')}`) }));
    }
    if (sql.startsWith('SELECT x.file_id')) return this.files.filter(item => item.vault.equals(values[0]) && sameNullable(item.parent, values[1])).map(item => ({ id: item.file, encryptedMetadata: item.metadata }));
    throw new Error(`Unexpected SQL: ${sql}`);
  }
  async getConnection() {
    let unlock;
    return { query: this.query.bind(this), beginTransaction: async () => { const previous = this.transactionTail; this.transactionTail = new Promise(resolve => { unlock = resolve; }); await previous; }, commit: async () => unlock(), rollback: async () => { unlock(); if (this.rollbackFails) throw new Error('injected rollback failure'); }, release() {} };
  }
}

function sameNullable(left, right) { return left === null ? right === null : right !== null && left.equals(right); }
async function serverWith(db, now, callback) {
  const server = createApiServer(db, { now: () => now.value });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await callback(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}
function keys() {
  const pair = generateKeyPairSync('ed25519');
  const raw = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { privateKey: pair.privateKey, publicKey: raw.toString('base64url') };
}
async function register(base, id, pair) {
  return fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vaultId: id, publicKey: pair.publicKey }) });
}
async function challenge(base, id, method, path, body) {
  const digest = createHash('sha256').update(body).digest('base64url');
  const response = await fetch(`${base}/api/v1/vaults/${id}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, path, bodyDigest: digest }) });
  return { response, value: await response.json() };
}
function authorization(pair, id, issued, method, path, body) {
  const digest = createHash('sha256').update(body).digest('base64url');
  const message = signedMessage({ vaultId: id, challenge: issued.challenge, method, path, bodyDigest: digest, expiresAt: issued.expiresAt });
  const signature = sign(null, message, pair.privateKey).toString('base64url');
  return `Selfcrypt ${issued.challengeId}.${issued.challenge}.${signature}`;
}

test('registers a vault once and rejects replacement of its Ed25519 key', async () => {
  const db = new MemoryDatabase(); const now = { value: 1_800_000_000_000 }; const pair = keys();
  await serverWith(db, now, async base => {
    assert.equal((await register(base, vaultId, pair)).status, 201);
    const other = keys();
    assert.equal((await register(base, vaultId, other)).status, 409);
    assert.equal(db.vaults.get(vaultId).key.toString('base64url'), pair.publicKey);
    const malformed = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    assert.equal(malformed.status, 400);
  });
});

test('authorizes exact requests, consumes challenges once, isolates vaults, and stores ciphertext', async () => {
  const db = new MemoryDatabase(); const now = { value: 1_800_000_000_000 }; const pair = keys();
  await serverWith(db, now, async base => {
    await register(base, vaultId, pair);
    const path = `/api/v1/vaults/${vaultId}/preferences`; const empty = '';
    const issued = (await challenge(base, vaultId, 'GET', path, empty)).value;
    const auth = authorization(pair, vaultId, issued, 'GET', path, empty);
    const first = await fetch(`${base}${path}`, { headers: { authorization: auth } });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { revision: 0, encryptedPreferences: null });
    const replay = await fetch(`${base}${path}`, { headers: { authorization: auth } });
    assert.equal(replay.status, 401);
    const second = (await challenge(base, vaultId, 'GET', path, empty)).value;
    const otherVault = Buffer.alloc(16, 2).toString('base64url');
    const cross = await fetch(`${base.replace(vaultId, otherVault)}${path.replace(vaultId, otherVault)}`, { headers: { authorization: authorization(pair, vaultId, second, 'GET', path, empty) } });
    assert.equal(cross.status, 401);

    const updatePath = path; const body = JSON.stringify({ revision: 0, encryptedPreferences: 'AQIDBA' });
    const updateChallenge = (await challenge(base, vaultId, 'PUT', updatePath, body)).value;
    const changed = JSON.stringify({ revision: 0, encryptedPreferences: 'AQIDBQ' });
    const badDigest = await fetch(`${base}${updatePath}`, { method: 'PUT', headers: { authorization: authorization(pair, vaultId, updateChallenge, 'PUT', updatePath, body), 'content-type': 'application/json' }, body: changed });
    assert.equal(badDigest.status, 401);
    const updateAgain = (await challenge(base, vaultId, 'PUT', updatePath, body)).value;
    const updated = await fetch(`${base}${updatePath}`, { method: 'PUT', headers: { authorization: authorization(pair, vaultId, updateAgain, 'PUT', updatePath, body), 'content-type': 'application/json' }, body });
    assert.equal(updated.status, 200);
    assert.deepEqual(await updated.json(), { revision: 1 });
    assert.equal(db.vaults.get(vaultId).preferences.toString('base64url'), 'AQIDBA');
    const readBack = (await challenge(base, vaultId, 'GET', updatePath, '')).value;
    const readBackResponse = await fetch(`${base}${updatePath}`, { headers: { authorization: authorization(pair, vaultId, readBack, 'GET', updatePath, '') } });
    assert.deepEqual(await readBackResponse.json(), { revision: 1, encryptedPreferences: 'AQIDBA' });
    const stale = JSON.stringify({ revision: 0, encryptedPreferences: 'AQIDBA' });
    const staleChallenge = (await challenge(base, vaultId, 'PUT', updatePath, stale)).value;
    const conflict = await fetch(`${base}${updatePath}`, { method: 'PUT', headers: { authorization: authorization(pair, vaultId, staleChallenge, 'PUT', updatePath, stale), 'content-type': 'application/json' }, body: stale });
    assert.equal(conflict.status, 409);
    assert.deepEqual(await conflict.json(), { error: 'Vault revision conflict.', currentRevision: 1 });

    const raceBodyA = JSON.stringify({ revision: 1, encryptedPreferences: 'AQIDBA' });
    const raceBodyB = JSON.stringify({ revision: 1, encryptedPreferences: 'AQIDBQ' });
    const raceA = (await challenge(base, vaultId, 'PUT', updatePath, raceBodyA)).value;
    const raceB = (await challenge(base, vaultId, 'PUT', updatePath, raceBodyB)).value;
    const results = await Promise.all([raceBodyA, raceBodyB].map((raceBody, index) => {
      const currentChallenge = index === 0 ? raceA : raceB;
      return fetch(`${base}${updatePath}`, { method: 'PUT', headers: { authorization: authorization(pair, vaultId, currentChallenge, 'PUT', updatePath, raceBody), 'content-type': 'application/json' }, body: raceBody });
    }));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  });
});

test('rejects expired and incorrectly signed challenges and creates encrypted folders atomically', async () => {
  const db = new MemoryDatabase(); const now = { value: 1_800_000_000_000 }; const pair = keys();
  await serverWith(db, now, async base => {
    await register(base, vaultId, pair);
    const folderPath = `/api/v1/vaults/${vaultId}/folders`; const body = JSON.stringify({ parentFolderId: null, encryptedMetadata: 'YWJjZA', revision: 0 });
    const expired = (await challenge(base, vaultId, 'POST', folderPath, body)).value;
    now.value = expired.expiresAt + 1;
    const expiredResponse = await fetch(`${base}${folderPath}`, { method: 'POST', headers: { authorization: authorization(pair, vaultId, expired, 'POST', folderPath, body), 'content-type': 'application/json' }, body });
    assert.equal(expiredResponse.status, 401);
    now.value -= 180_000;
    const issued = (await challenge(base, vaultId, 'POST', folderPath, body)).value;
    const forged = await fetch(`${base}${folderPath}`, { method: 'POST', headers: { authorization: authorization(keys(), vaultId, issued, 'POST', folderPath, body), 'content-type': 'application/json' }, body });
    assert.equal(forged.status, 401);
    const next = (await challenge(base, vaultId, 'POST', folderPath, body)).value;
    const created = await fetch(`${base}${folderPath}`, { method: 'POST', headers: { authorization: authorization(pair, vaultId, next, 'POST', folderPath, body), 'content-type': 'application/json' }, body });
    assert.equal(created.status, 201);
    const record = await created.json();
    assert.equal(record.revision, 1);
    assert.equal(db.folders.get(`${vaultId}:${record.folderId}`).toString('base64url'), 'YWJjZA');
    assert.equal(db.children.length, 1);
    db.files.push({ vault: Buffer.from(vaultId, 'base64url'), parent: null, file: Buffer.alloc(16, 7), metadata: Buffer.from('filecipher') });
    const rootPath = `/api/v1/vaults/${vaultId}/folders/root/entries`;
    const rootChallenge = (await challenge(base, vaultId, 'GET', rootPath, '')).value;
    const listed = await fetch(`${base}${rootPath}`, { headers: { authorization: authorization(pair, vaultId, rootChallenge, 'GET', rootPath, '') } });
    assert.deepEqual(await listed.json(), { folders: [{ id: record.folderId, encryptedMetadata: 'YWJjZA' }], files: [{ id: Buffer.alloc(16, 7).toString('base64url'), encryptedMetadata: Buffer.from('filecipher').toString('base64url') }] });
    const childPath = `/api/v1/vaults/${vaultId}/folders/${record.folderId}/entries`;
    const childChallenge = (await challenge(base, vaultId, 'GET', childPath, '')).value;
    const childList = await fetch(`${base}${childPath}`, { headers: { authorization: authorization(pair, vaultId, childChallenge, 'GET', childPath, '') } });
    assert.deepEqual(await childList.json(), { folders: [], files: [] });
    const absentFolder = Buffer.alloc(16, 99).toString('base64url');
    const absentPath = `/api/v1/vaults/${vaultId}/folders/${absentFolder}/entries`;
    const absentChallenge = (await challenge(base, vaultId, 'GET', absentPath, '')).value;
    const absentList = await fetch(`${base}${absentPath}`, { headers: { authorization: authorization(pair, vaultId, absentChallenge, 'GET', absentPath, '') } });
    assert.equal(absentList.status, 404);
    const childBody = JSON.stringify({ parentFolderId: record.folderId, encryptedMetadata: 'bmVzdGVk', revision: 1 });
    const childCreate = (await challenge(base, vaultId, 'POST', `/api/v1/vaults/${vaultId}/folders`, childBody)).value;
    const childResponse = await fetch(`${base}/api/v1/vaults/${vaultId}/folders`, { method: 'POST', headers: { authorization: authorization(pair, vaultId, childCreate, 'POST', `/api/v1/vaults/${vaultId}/folders`, childBody), 'content-type': 'application/json' }, body: childBody });
    assert.equal(childResponse.status, 201);
    const missingParentBody = JSON.stringify({ parentFolderId: absentFolder, encryptedMetadata: 'bmVzdGVk', revision: 2 });
    const missingParentChallenge = (await challenge(base, vaultId, 'POST', `/api/v1/vaults/${vaultId}/folders`, missingParentBody)).value;
    const missingParent = await fetch(`${base}/api/v1/vaults/${vaultId}/folders`, { method: 'POST', headers: { authorization: authorization(pair, vaultId, missingParentChallenge, 'POST', `/api/v1/vaults/${vaultId}/folders`, missingParentBody), 'content-type': 'application/json' }, body: missingParentBody });
    assert.equal(missingParent.status, 404);
  });
});

test('returns only the available provider count and validates route inputs', async () => {
  const db = new MemoryDatabase(); const now = { value: 1_800_000_000_000 };
  await serverWith(db, now, async base => {
    const status = await fetch(`${base}/api/v1/providers/status`);
    assert.deepEqual(await status.json(), { availableProviders: 2 });
    const malformed = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/bad', bodyDigest: 'invalid' }) });
    assert.equal(malformed.status, 400);
    const missing = await fetch(`${base}/api/v1/vaults/${vaultId}/folders/root/entries`);
    assert.equal(missing.status, 401);
    assert.equal((await fetch(`${base}/api/v1/vaults/${vaultId}/folders/not-an-id/entries`)).status, 404);
    const badId = await fetch(`${base}/api/v1/vaults/../preferences`);
    assert.ok([400, 404].includes(badId.status));
    const invalidJson = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[]' });
    assert.equal(invalidJson.status, 400);
    for (const scalar of ['null', '42', '"text"']) {
      assert.equal((await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: scalar })).status, 400);
    }
    const invalidId = `${vaultId.slice(0, -1)}R`;
    const rejectedId = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vaultId: invalidId, publicKey: keys().publicKey }) });
    assert.equal(rejectedId.status, 400);
    const rejectedKey = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vaultId, publicKey: 'short' }) });
    assert.equal(rejectedKey.status, 400);
    const missingVaultId = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publicKey: keys().publicKey }) });
    assert.equal(missingVaultId.status, 400);
    assert.equal((await fetch(`${base}/api/v1/vaults`)).status, 404);
    assert.equal((await fetch(`${base}/api/v1/providers/status?debug=1`)).status, 400);
    assert.equal((await fetch(`${base}/api/v1/vaults/${vaultId}/unknown`)).status, 404);
    const invalidTarget = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'PATCH', path: `/api/v1/vaults/${vaultId}/prefs`, bodyDigest: createHash('sha256').digest('base64url') }) });
    assert.equal(invalidTarget.status, 400);
    const missingVault = Buffer.alloc(16, 3).toString('base64url');
    const missingChallenge = await fetch(`${base}/api/v1/vaults/${missingVault}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: `/api/v1/vaults/${missingVault}/preferences`, bodyDigest: createHash('sha256').digest('base64url') }) });
    assert.equal(missingChallenge.status, 404);
    for (const targetPath of [`/api/v1/vaults/${vaultId}/preferences?x=1`, `/api/v1/vaults/${vaultId}/preferences#x`, `/api/v1/vaults/${vaultId}\\preferences`, '/outside']) {
      const badTarget = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: targetPath, bodyDigest: createHash('sha256').digest('base64url') }) });
      assert.equal(badTarget.status, 400);
    }
    const tooLarge = await fetch(`${base}/api/v1/vaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ' '.repeat(1_048_577) });
    assert.equal(tooLarge.status, 413);
  });
});

test('rejects malformed, mismatched and unavailable request data without leaking database errors', async () => {
  const db = new MemoryDatabase(); const now = { value: 1_800_000_000_000 }; const pair = keys();
  await serverWith(db, now, async base => {
    await register(base, vaultId, pair);
    const path = `/api/v1/vaults/${vaultId}/preferences`;
    const issued = (await challenge(base, vaultId, 'GET', path, '')).value;
    const wrongPath = await fetch(`${base}/api/v1/vaults/${vaultId}/preferences/extra`, { headers: { authorization: authorization(pair, vaultId, issued, 'GET', path, '') } });
    assert.equal(wrongPath.status, 404);
    const listPath = `/api/v1/vaults/${vaultId}/folders/root/entries`;
    const pathBound = (await challenge(base, vaultId, 'GET', path, '')).value;
    assert.equal((await fetch(`${base}${listPath}`, { headers: { authorization: authorization(pair, vaultId, pathBound, 'GET', listPath, '') } })).status, 401);
    const inconsistentOperation = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.challenges.get(inconsistentOperation.challengeId).operation = 'GET /different';
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, inconsistentOperation, 'GET', path, '') } })).status, 401);
    const badHeader = await fetch(`${base}${path}`, { headers: { authorization: 'Selfcrypt bad' } });
    assert.equal(badHeader.status, 401);
    const methodBound = (await challenge(base, vaultId, 'PUT', path, '')).value;
    const wrongMethod = await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, methodBound, 'GET', path, '') } });
    assert.equal(wrongMethod.status, 401);
    const oversizedPath = `/api/v1/vaults/${vaultId}/${'x'.repeat(110)}`;
    const oversized = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: oversizedPath, bodyDigest: createHash('sha256').digest('base64url') }) });
    assert.equal(oversized.status, 400);
    const invalidNumber = JSON.stringify({ revision: Number.MAX_SAFE_INTEGER + 1, encryptedPreferences: 'YWJj' });
    assert.equal((await fetch(`${base}${path}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: invalidNumber })).status, 400);
    const unrecognized = await fetch(`${base}/api/v1/vaults/${vaultId}/preferences`, { method: 'PATCH' });
    assert.equal(unrecognized.status, 404);
    const changedChallenge = (await challenge(base, vaultId, 'GET', path, '')).value;
    const tampered = { ...changedChallenge, challenge: Buffer.alloc(32, 4).toString('base64url') };
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, tampered, 'GET', path, '') } })).status, 401);
    const invalidExpiry = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.challenges.get(invalidExpiry.challengeId).expires = new Date(Number.NaN);
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, invalidExpiry, 'GET', path, '') } })).status, 401);
    const nonStringTarget = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: [], path, bodyDigest: createHash('sha256').digest('base64url') }) });
    assert.equal(nonStringTarget.status, 400);
    const nonStringPath = await fetch(`${base}/api/v1/vaults/${vaultId}/challenges`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: null, bodyDigest: createHash('sha256').digest('base64url') }) });
    assert.equal(nonStringPath.status, 400);
    const noConsume = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.consumeFailure = true;
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, noConsume, 'GET', path, '') } })).status, 401);
    const folderListPath = `/api/v1/vaults/${vaultId}/folders/root/entries`;
    const failedOperationChallenge = (await challenge(base, vaultId, 'GET', folderListPath, '')).value;
    db.throwOnFolderRead = true;
    db.rollbackFails = true;
    assert.equal((await fetch(`${base}${folderListPath}`, { headers: { authorization: authorization(pair, vaultId, failedOperationChallenge, 'GET', folderListPath, '') } })).status, 500);
    db.throwOnFolderRead = false;
    db.rollbackFails = false;
    const malformedSignatureChallenge = (await challenge(base, vaultId, 'GET', path, '')).value;
    const signed = authorization(pair, vaultId, malformedSignatureChallenge, 'GET', path, '');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const last = signed.at(-1);
    const lastIndex = alphabet.indexOf(last);
    const noncanonicalSignature = `${signed.slice(0, -1)}${alphabet[(lastIndex & 48) + ((lastIndex + 1) & 15)]}`;
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: noncanonicalSignature } })).status, 401);
    const nonBufferHash = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.challenges.get(nonBufferHash.challengeId).hash = 'not-a-binary-hash';
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, nonBufferHash, 'GET', path, '') } })).status, 401);
    const shortHash = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.challenges.get(shortHash.challengeId).hash = Buffer.alloc(31);
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, shortHash, 'GET', path, '') } })).status, 401);
    const missingRevisionChallenge = (await challenge(base, vaultId, 'PUT', path, JSON.stringify({ revision: 0, encryptedPreferences: 'YWJj' }))).value;
    db.missingRevision = true;
    const missingRevisionBody = JSON.stringify({ revision: 0, encryptedPreferences: 'YWJj' });
    const missingRevisionResponse = await fetch(`${base}${path}`, { method: 'PUT', headers: { authorization: authorization(pair, vaultId, missingRevisionChallenge, 'PUT', path, missingRevisionBody), 'content-type': 'application/json' }, body: missingRevisionBody });
    assert.equal(missingRevisionResponse.status, 404);
    db.missingRevision = false;
    const missingPreferenceChallenge = (await challenge(base, vaultId, 'GET', path, '')).value;
    db.missingPreference = true;
    assert.equal((await fetch(`${base}${path}`, { headers: { authorization: authorization(pair, vaultId, missingPreferenceChallenge, 'GET', path, '') } })).status, 404);
    db.missingPreference = false;
    const invalidBlobBody = JSON.stringify({ parentFolderId: null, encryptedMetadata: '', revision: 0 });
    assert.equal((await fetch(`${base}/api/v1/vaults/${vaultId}/folders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: invalidBlobBody })).status, 400);
    const noncanonicalBlob = JSON.stringify({ parentFolderId: null, encryptedMetadata: 'AB', revision: 0 });
    assert.equal((await fetch(`${base}/api/v1/vaults/${vaultId}/folders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: noncanonicalBlob })).status, 400);
    const invalidRevision = JSON.stringify({ revision: -1, encryptedPreferences: 'YWJj' });
    assert.equal((await fetch(`${base}${path}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: invalidRevision })).status, 400);
  });
  const failingDb = { query: async () => { throw new Error('private database details'); } };
  await serverWith(failingDb, now, async base => {
    const response = await fetch(`${base}/api/v1/providers/status`);
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), /private database details/);
  });
});

test('vault API rejects malformed path prefixes when invoked directly', async () => {
  const api = createVaultApi(new MemoryDatabase());
  for (const url of ['/other/v1/vaults/a', '/api/v2/vaults/a', '/api/v1/other/a']) {
    let status;
    const response = { writeHead(value) { status = value; }, end() {} };
    const request = { url, method: 'GET', headers: {}, async *[Symbol.asyncIterator]() {} };
    await api.handle(request, response);
    assert.equal(status, 404);
  }
});
