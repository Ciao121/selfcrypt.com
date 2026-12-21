# selfcrypt.com

selfcrypt.com is a browser-based encrypted file vault. The static single-page app is served by Nginx. Vault creation and cryptographic operations run locally in the user's browser.

## Project status

The current release provides an English/Italian landing page and client-side creation of an encrypted `.vault` file. Opening vaults, encrypting file streams, and direct S3 transfers remain future implementation work.

## Vault cryptography profile 1.0

- The system assigns profile 1.0 automatically; users do not choose a cryptographic version.
- The browser creates a random 32-byte master key. The user's master password is processed with Argon2id 1.3, opslimit 3, 256 MiB memory, and a random 16-byte salt to derive a 32-byte key-encryption key.
- XChaCha20-Poly1305 wraps the master key and encrypts the vault's UTF-8 JSON payload. Both use fresh 24-byte nonces. The header is authenticated as associated data for the payload.
- The `.vault` container has a 144-byte binary header: 8-byte magic, 2-byte big-endian container version, 2-byte big-endian cryptographic profile ID, 4-byte big-endian opslimit, 8-byte big-endian memory limit, 16-byte salt, 24-byte key-wrap nonce, 48-byte wrapped master key, 24-byte payload nonce, and 8-byte big-endian ciphertext length.
- Profile 1.0 uses profile ID `0x0100`; the password-derived key and master key are cleared from mutable buffers after use where the runtime permits.
- The UI asks for a vault name, master password, and confirmation. It normalizes and validates the name, adds `.vault`, and downloads the encrypted file. The password and vault contents are not sent to a server.
- libsodium.js 0.8.4 and libsodium 1.0.22 are vendored under `vendor/` and served locally. `vendor/SHA256SUMS` pins their approved contents.

## Design constraints

- The web app has no application backend.
- Original files are not stored in browser databases such as IndexedDB.
- Website assets are self-hosted; external asset sources are not used.
- Public code and repository documentation are written in English. The website currently supports English and Italian, with the selected language stored in the browser.
- The software repository contains software. Project planning and decisions are kept in the private project-management repository.

## Development

Use Node.js 24.24.0 or a compatible Node.js 24 release.

Run the regression suite and coverage gate with:

```sh
npm test
```

The test command fails unless source-code line, branch, and function coverage each reach 100%.

GitHub Actions runs the same command for pushes to all branches and for pull requests.

## License

This source-available project uses the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Commercial use is not licensed. See [LICENSE](LICENSE) for the full terms.
