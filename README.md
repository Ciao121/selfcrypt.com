# selfcrypt.com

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
