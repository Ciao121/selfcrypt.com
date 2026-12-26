# selfcrypt.com

## Backend API foundation

The initial backend is a Node.js process intended to run behind a same-origin Nginx reverse proxy. It exposes `GET /health/live` for process liveness and `GET /health/ready` for MariaDB-backed readiness. The readiness check runs `SELECT 1`. The server binds to `127.0.0.1` by default and does not enable CORS.

### Local development

Install dependencies with Node.js 24, copy `.env.example` to `.env`, and replace the placeholders with local development values. Choose either `DB_SOCKET` or both `DB_HOST` and `DB_PORT`; `DB_NAME`, `DB_USER`, and `DB_PASSWORD` are always required.

```sh
npm install
node --env-file=.env server/index.js
```

The API listens on `127.0.0.1:3000` by default. `API_PORT` can change the port. `API_HOST`, if set, accepts only `127.0.0.1`, `::1`, or `localhost`.

### Production configuration with PM2

Keep production values in `/etc/selfcrypt/selfcrypt.env`, outside this repository, with restrictive ownership and permissions. PM2 passes the environment of the process that starts it to the application. Load the file into that shell before starting or refreshing the PM2 process; do not put database credentials in an ecosystem configuration file.

```sh
set -a
. /etc/selfcrypt/selfcrypt.env
set +a
pm2 start server/index.js --name selfcrypt-api
```

After changing the environment file, load it again in the PM2 operator's shell and refresh the process environment:

```sh
set -a
. /etc/selfcrypt/selfcrypt.env
set +a
pm2 restart selfcrypt-api --update-env
```

The production file should set `DB_NAME=selfcrypt`, `DB_USER=selfcrypt_app`, `DB_PASSWORD`, and `DB_SOCKET` for the local MariaDB socket. `DB_HOST` and `DB_PORT` are an alternative for development and cannot be combined with `DB_SOCKET`. The application rejects missing, blank, conflicting, or invalid configuration before it listens. Keep the API bound to loopback so Nginx can proxy to it.

PM2 sends `SIGINT` or `SIGTERM` during shutdown; the process stops accepting requests and closes the MariaDB pool. No PM2 or server configuration is included in this repository task.

[selfcrypt.com](https://selfcrypt.com/) is designed for client-side encrypted file storage controlled by the user. No account or sign-up is required. The browser encrypts files and user-visible metadata before sending encrypted data to the hosted Selfcrypt service. Selfcrypt manages independent S3-compatible providers; the browser does not connect to S3 or receive provider credentials.

## Vault and recovery files

The `.vault` file contains the encrypted vault and is required to access its contents. Losing it means losing access to everything in that vault. The recovery key is an alternative to the master password; it does not replace the `.vault` file.

The recovery key is generated in the browser and downloaded separately as a `.recovery` file. It can be downloaded once during vault creation and is not retained by Selfcrypt. Store it in a secure place separate from the vault file. Anyone who obtains both files can unlock the vault.

## Cryptography

New vaults use the latest cryptography profile defined by the application. Profile 1.0 uses libsodium, Argon2id 1.3 with three passes and 256 MiB of memory, and XChaCha20-Poly1305. A random master key is protected by the master password and by the recovery key. The vault container records its format version separately from the cryptography profile version.

The browser performs encryption and decryption. The hosted service stores encrypted file metadata and encrypted file data, plus operational information such as opaque identifiers and provider object references. Vault files and recovery keys are not uploaded to Selfcrypt servers. The local vault contains the private signing key; the service stores its Ed25519 public key and uses signed, operation-bound challenges to authorize vault requests.

## Hosted service database

The initial MariaDB schema is documented in [database/README.md](database/README.md), with its baseline DDL in [database/migrations/001_initial_schema.sql](database/migrations/001_initial_schema.sql). It stores opaque vault and file identifiers, encrypted metadata, folder relationships, upload staging references, and a persistent provider cleanup queue. Provider credentials remain in server-side secret storage.

## License

This source-available project uses the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Commercial use is not licensed. See [LICENSE](LICENSE) for the full terms.
