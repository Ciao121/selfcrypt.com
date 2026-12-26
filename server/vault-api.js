import { createHash, createPublicKey, randomBytes as secureRandomBytes, timingSafeEqual, verify } from 'node:crypto';

const ID = /^[A-Za-z0-9_-]{22}$/;
const BYTES32 = /^[A-Za-z0-9_-]{43}$/;
const CHALLENGE_TTL_MS = 120_000;
const MAX_BODY_BYTES = 1_048_576;
const KEY_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export function createVaultApi(pool, { now = Date.now, randomBytes = secureRandomBytes } = {}) {
  return { async handle(request, response) {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.search) throw new HttpError(400, 'Query parameters are not supported.');
      const parts = url.pathname.split('/');
      const method = request.method;
      if (method === 'GET' && url.pathname === '/api/v1/providers/status') {
        const rows = await pool.query("SELECT COUNT(*) AS available FROM storage_providers WHERE status = 'available'");
        send(response, 200, { availableProviders: Number(rows[0].available) });
        return;
      }
      if (method === 'POST' && url.pathname === '/api/v1/vaults') {
        const body = await readJson(request);
        const vault = decodeId(body.vaultId, 'vaultId');
        const publicKey = decode32(body.publicKey, 'publicKey');
        const result = await pool.query('INSERT IGNORE INTO vaults (vault_id, ed25519_public_key) VALUES (?, ?)', [vault, publicKey]);
        if (result.affectedRows !== 1) throw new HttpError(409, 'Vault registration already exists.');
        send(response, 201, { vaultId: body.vaultId });
        return;
      }
      if (parts[1] !== 'api' || parts[2] !== 'v1' || parts[3] !== 'vaults' || !ID.test(parts[4] ?? '')) {
        throw new HttpError(404, 'Not found.');
      }
      const vaultText = parts[4];
      const vault = decodeId(vaultText, 'vaultId');
      const pathname = url.pathname;
      if (method === 'POST' && parts.length === 6 && parts[5] === 'challenges') {
        const body = await readJson(request);
        const targetMethod = body.method;
        const targetPath = body.path;
        const digest = decode32(body.bodyDigest, 'bodyDigest');
        if (typeof targetMethod !== 'string' || !['GET', 'POST', 'PUT'].includes(targetMethod)
          || typeof targetPath !== 'string' || !targetPath.startsWith(`/api/v1/vaults/${vaultText}/`)
          || targetPath.length > 100 || targetPath.includes('?') || targetPath.includes('#') || targetPath.includes('\\')) {
          throw new HttpError(400, 'Invalid authorized request target.');
        }
        const idBytes = randomBytes(16);
        const challengeBytes = randomBytes(32);
        const issuedAt = now();
        const expiresAt = Math.floor((issuedAt + CHALLENGE_TTL_MS) / 1000) * 1000;
        const challengeId = encodeId(idBytes);
        const challenge = challengeBytes.toString('base64url');
        const operation = `${targetMethod} ${targetPath}`;
        const exists = await pool.query('SELECT vault_id FROM vaults WHERE vault_id = ?', [vault]);
        if (!exists.length) throw new HttpError(404, 'Vault not found.');
        await pool.query('INSERT INTO vault_auth_challenges (challenge_id, vault_id, challenge_hash, requested_operation, requested_method, requested_path, request_digest, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(? / 1000))', [idBytes, vault, sha256(challengeBytes), operation, targetMethod, targetPath, digest, expiresAt]);
        send(response, 201, { challengeId, challenge, expiresAt });
        return;
      }

      const rawBody = await readBody(request);
      if (method === 'GET' && parts.length === 8 && parts[5] === 'folders' && parts[7] === 'entries' && (parts[6] === 'root' || ID.test(parts[6]))) {
        const folder = parts[6] === 'root' ? null : decodeId(parts[6], 'folderId');
        const result = await authorized(pool, request, vault, vaultText, rawBody, now, async connection => {
          if (folder && !(await connection.query('SELECT folder_id FROM vault_folders WHERE vault_id = ? AND folder_id = ?', [vault, folder])).length) throw new HttpError(404, 'Folder not found.');
          const folders = await connection.query('SELECT c.child_folder_id AS id, f.encrypted_metadata AS encryptedMetadata FROM vault_folder_children c JOIN vault_folders f ON f.vault_id = c.vault_id AND f.folder_id = c.child_folder_id WHERE c.vault_id = ? AND c.parent_folder_id <=> ? ORDER BY c.entry_id', [vault, folder]);
          const files = await connection.query("SELECT x.file_id AS id, f.encrypted_metadata AS encryptedMetadata FROM vault_folder_files x JOIN vault_files f ON f.vault_id = x.vault_id AND f.file_id = x.file_id WHERE x.vault_id = ? AND x.parent_folder_id <=> ? AND f.status = 'completed' ORDER BY x.entry_id", [vault, folder]);
          return { folders: folders.map(row => ({ id: encodeId(row.id), encryptedMetadata: Buffer.from(row.encryptedMetadata).toString('base64url') })), files: files.map(row => ({ id: encodeId(row.id), encryptedMetadata: Buffer.from(row.encryptedMetadata).toString('base64url') })) };
        });
        send(response, 200, result);
        return;
      }
      if (method === 'POST' && pathname === `/api/v1/vaults/${vaultText}/folders`) {
        const body = parseJson(rawBody);
        const parent = body.parentFolderId === null ? null : decodeId(body.parentFolderId, 'parentFolderId');
        const encrypted = decodeBlob(body.encryptedMetadata, 'encryptedMetadata');
        const revision = validRevision(body.revision);
        const created = await authorized(pool, request, vault, vaultText, rawBody, now, async connection => {
          const current = await lockRevision(connection, vault, revision);
          if (parent && !(await connection.query('SELECT folder_id FROM vault_folders WHERE vault_id = ? AND folder_id = ?', [vault, parent])).length) throw new HttpError(404, 'Parent folder not found.');
          const id = randomBytes(16);
          const entry = randomBytes(16);
          await connection.query('INSERT INTO vault_folders (vault_id, folder_id, encrypted_metadata) VALUES (?, ?, ?)', [vault, id, encrypted]);
          await connection.query('INSERT INTO vault_folder_children (entry_id, vault_id, parent_folder_id, child_folder_id) VALUES (?, ?, ?, ?)', [entry, vault, parent, id]);
          await connection.query('UPDATE vaults SET revision = revision + 1 WHERE vault_id = ?', [vault]);
          return { folderId: encodeId(id), revision: current + 1 };
        });
        send(response, 201, created);
        return;
      }
      if (pathname === `/api/v1/vaults/${vaultText}/preferences` && (method === 'GET' || method === 'PUT')) {
        const body = method === 'PUT' ? parseJson(rawBody) : null;
        const updated = method === 'PUT' ? decodeBlob(body.encryptedPreferences, 'encryptedPreferences') : null;
        const expected = method === 'PUT' ? validRevision(body.revision) : null;
        const result = await authorized(pool, request, vault, vaultText, rawBody, now, async connection => {
          if (method === 'GET') {
            const rows = await connection.query('SELECT revision, encrypted_preferences AS encryptedPreferences FROM vaults WHERE vault_id = ?', [vault]);
            if (!rows.length) throw new HttpError(404, 'Vault not found.');
            return { revision: Number(rows[0].revision), encryptedPreferences: rows[0].encryptedPreferences === null ? null : Buffer.from(rows[0].encryptedPreferences).toString('base64url') };
          }
          const current = await lockRevision(connection, vault, expected);
          await connection.query('UPDATE vaults SET encrypted_preferences = ?, revision = revision + 1 WHERE vault_id = ?', [updated, vault]);
          return { revision: current + 1 };
        });
        send(response, 200, result);
        return;
      }
      throw new HttpError(404, 'Not found.');
    } catch (error) {
      if (error instanceof HttpError) send(response, error.status, { error: error.message, ...(error.revision === undefined ? {} : { currentRevision: error.revision }) });
      else send(response, 500, { error: 'Service unavailable.' });
    }
  } };
}

async function authorized(pool, request, vault, vaultText, rawBody, now, operation) {
  const auth = /^Selfcrypt ([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{86})$/.exec(request.headers.authorization ?? '');
  if (!auth) throw new HttpError(401, 'Invalid vault authorization.');
  const challengeId = decodeId(auth[1], 'challengeId');
  const challengeBytes = decode32(auth[2], 'challenge');
  const signature = Buffer.from(auth[3], 'base64url');
  if (signature.toString('base64url') !== auth[3]) throw new HttpError(401, 'Invalid vault authorization.');
  const actualDigest = sha256(rawBody);
  const requestPath = new URL(request.url, 'http://localhost').pathname;
  let operationError;
  const result = await transaction(pool, async connection => {
    const rows = await connection.query('SELECT c.challenge_hash, c.requested_operation, c.requested_method, c.requested_path, c.request_digest, c.expires_at, c.status, v.ed25519_public_key FROM vault_auth_challenges c JOIN vaults v ON v.vault_id = c.vault_id WHERE c.challenge_id = ? AND c.vault_id = ? FOR UPDATE', [challengeId, vault]);
    if (!rows.length) throw new HttpError(401, 'Invalid vault authorization.');
    const row = rows[0];
    if (row.status !== 'pending') throw new HttpError(401, 'Challenge has already been used.');
    const expires = new Date(row.expires_at).getTime();
    if (!Number.isFinite(expires) || expires <= now()) throw new HttpError(401, 'Challenge has expired.');
    if (!equal(sha256(challengeBytes), row.challenge_hash)
      || row.requested_method !== request.method || row.requested_path !== requestPath
      || row.requested_operation !== `${request.method} ${requestPath}`
      || !equal(actualDigest, row.request_digest)) throw new HttpError(401, 'Challenge does not authorize this request.');
    const message = signedMessage({ vaultId: vaultText, challenge: auth[2], method: request.method, path: requestPath, bodyDigest: actualDigest.toString('base64url'), expiresAt: expires });
    const key = createPublicKey({ key: Buffer.concat([KEY_PREFIX, Buffer.from(row.ed25519_public_key)]), format: 'der', type: 'spki' });
    if (!verify(null, message, key, signature)) throw new HttpError(401, 'Invalid vault signature.');
    const consumed = await connection.query("UPDATE vault_auth_challenges SET status = 'consumed', consumed_at = CURRENT_TIMESTAMP WHERE challenge_id = ? AND status = 'pending'", [challengeId]);
    if (consumed.affectedRows !== 1) throw new HttpError(401, 'Challenge has already been used.');
    try { return await operation(connection); }
    catch (error) {
      if (!(error instanceof HttpError)) throw error;
      operationError = error;
      return null;
    }
  });
  if (operationError) throw operationError;
  return result;
}

export function signedMessage({ vaultId, challenge, method, path, bodyDigest, expiresAt }) {
  return Buffer.from(`SELFCRYPT-VAULT-REQUEST\n1\n${vaultId}\n${challenge}\n${method}\n${path}\n${bodyDigest}\n${expiresAt}`, 'utf8');
}

async function transaction(pool, callback) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    connection.release();
    return result;
  } catch (error) {
    try { await connection.rollback(); }
    catch { /* The original transaction error is the caller-visible failure. */ }
    connection.release();
    throw error;
  }
}

async function lockRevision(connection, vault, expected) {
  const rows = await connection.query('SELECT revision FROM vaults WHERE vault_id = ? FOR UPDATE', [vault]);
  if (!rows.length) throw new HttpError(404, 'Vault not found.');
  const current = Number(rows[0].revision);
  if (current !== expected) throw new HttpError(409, 'Vault revision conflict.', current);
  return current;
}

async function readBody(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request) { return parseJson(await readBody(request)); }
function parseJson(raw) {
  try {
    const value = JSON.parse(raw.toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('shape');
    return value;
  } catch { throw new HttpError(400, 'Invalid JSON request body.'); }
}
function decodeId(value, field) { return decode(value, ID, 16, field); }
function decode32(value, field) { return decode(value, BYTES32, 32, field); }
function decodeBlob(value, field) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new HttpError(400, `Invalid ${field}.`);
  const bytes = Buffer.from(value, 'base64url');
  if (!bytes.length || bytes.toString('base64url') !== value) throw new HttpError(400, `Invalid ${field}.`);
  return bytes;
}
function decode(value, pattern, size, field) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new HttpError(400, `Invalid ${field}.`);
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new HttpError(400, `Invalid ${field}.`);
  return bytes;
}
function validRevision(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new HttpError(400, 'Invalid revision.');
  return value;
}
function encodeId(value) { return Buffer.from(value).toString('base64url'); }
function sha256(value) { return createHash('sha256').update(value).digest(); }
function equal(left, right) { return Buffer.isBuffer(right) && left.length === right.length && timingSafeEqual(left, right); }
function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}
class HttpError extends Error {
  constructor(status, message, revision) { super(message); this.status = status; this.revision = revision; }
}
