# Record-based vault API v1

All routes in this document are same-origin HTTPS routes under `/api/v1`. JSON is UTF-8. Binary values use canonical, unpadded base64url. The server never receives a vault private key. The vault ID locates records and is not an authorization credential.

## Canonical IDs and encrypted values

An ID is exactly 16 cryptographically random bytes encoded as 22 base64url characters without padding. A decoder must decode and re-encode the value and reject it unless the result is byte-for-byte identical. The literal `root` is only a folder-list route selector; it is not an ID. Public keys are 32 raw Ed25519 bytes encoded as 43 canonical base64url characters. Signatures are 64 raw Ed25519 bytes encoded as 86 canonical base64url characters. Encrypted metadata and preference blobs are non-empty, canonical, unpadded base64url byte strings. Their contents are opaque to the server.

## Registration

`POST /api/v1/vaults` registers a client-generated vault ID and raw Ed25519 public key:

```json
{"vaultId":"<canonical-id>","publicKey":"<32-byte-public-key>"}
```

The service inserts once and returns `201` with the ID. An existing registration returns `409`; it cannot replace the registered key. The private key is generated and retained by the local vault client and is never sent or logged by this API.

## One-use operation challenges

`POST /api/v1/vaults/{vaultId}/challenges` requests a challenge for one exact future request:

```json
{"method":"GET","path":"/api/v1/vaults/{vaultId}/folders/root/entries","bodyDigest":"<sha256-base64url>"}
```

`bodyDigest` is SHA-256 of the exact UTF-8 request body bytes. For an empty body it is SHA-256 of zero bytes. The target path is an origin-form path with no query or fragment. Only `GET`, `POST`, and `PUT` are accepted. A challenge is 32 random bytes, expires after at most two minutes, and is stored by its SHA-256 digest. The response includes a canonical challenge ID, challenge bytes, and `expiresAt` as Unix epoch milliseconds. A challenge is for one vault, method, path, body digest, and expiry. It can be consumed only once.

The client signs this exact UTF-8 message, with LF separators and no final LF:

```text
SELFCRYPT-VAULT-REQUEST
1
{vaultId}
{challenge}
{method}
{path}
{bodyDigest}
{expiresAt}
```

The challenge is canonical base64url; `bodyDigest` is canonical base64url SHA-256; `expiresAt` is the decimal millisecond integer returned by the challenge endpoint. The signature is Ed25519 over these message bytes, without an additional hash or prehash mode. Send it on the target request as:

```text
Authorization: Selfcrypt {challengeId}.{challenge}.{signature}
```

The service checks the actual method, path, and SHA-256 digest of the received body against the challenge, checks its stored expiry and vault, verifies the signature using the registered public key, and consumes the pending row with a locked conditional update. Authentication and the authorized database operation share one transaction. Replays, expired challenges, mismatched requests, and invalid signatures return `401`.

## Folder records

`GET /api/v1/vaults/{vaultId}/folders/{folderId}/entries` reads a folder; use `root` for the root. The response separates child folders and completed files. Each item contains its opaque record ID and encrypted metadata:

```json
{"folders":[{"id":"<id>","encryptedMetadata":"<ciphertext>"}],"files":[{"id":"<id>","encryptedMetadata":"<ciphertext>"}]}
```

Folder labels and file metadata remain ciphertext. The service returns no plaintext names or paths. Reads require a signed challenge.

`POST /api/v1/vaults/{vaultId}/folders` creates a folder with already-encrypted metadata and the caller's current vault revision:

```json
{"parentFolderId":null,"encryptedMetadata":"<ciphertext>","revision":0}
```

Set `parentFolderId` to `null` for root or to a canonical folder ID. A non-root parent must exist in the same vault. The response is `201` with the new folder ID and incremented revision. The folder, parent relationship, challenge consumption, and revision update commit atomically.

## Encrypted N/K preferences

`GET /api/v1/vaults/{vaultId}/preferences` returns the vault revision and stored opaque encrypted preference blob (or `null` before a client has saved one):

```json
{"revision":3,"encryptedPreferences":"<ciphertext-or-null>"}
```

`PUT` replaces the blob only when its `revision` equals the current vault revision:

```json
{"revision":3,"encryptedPreferences":"<ciphertext>"}
```

The server stores the blob without interpreting N or K and returns the incremented revision. A stale revision returns `409` with `currentRevision`; the client must read and reconcile before retrying. The database row lock makes concurrent revision updates serialize, and challenge consumption is part of the same transaction.

## Provider availability

`GET /api/v1/providers/status` returns only the count of providers whose service-managed status is `available`:

```json
{"availableProviders":2}
```

This status endpoint is read-only and does not return provider credentials, credential references, endpoints, buckets, object keys, or provider configuration.

## Scope

This tranche does not expose upload, download, file deletion, provider administration, or WebSocket routes. They remain unspecified. Request bodies are limited to 1 MiB. Responses include `Cache-Control: no-store`.
