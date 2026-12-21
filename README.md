# selfcrypt.com

[selfcrypt.com](https://selfcrypt.com/) is designed for client-side encrypted file storage controlled by the user. No account or sign-up is required. Vault data and storage credentials stay in the user's encrypted `.vault` file, while the browser connects directly to the user's S3-compatible storage.

## Vault and recovery files

The `.vault` file contains the encrypted vault and is required to access its contents. Losing it means losing access to everything in that vault. The recovery key is an alternative to the master password; it does not replace the `.vault` file.

The recovery key is generated in the browser and downloaded separately as a `.recovery` file. It can be downloaded once during vault creation and is not retained by Selfcrypt. Store it in a secure place separate from the vault file. Anyone who obtains both files can unlock the vault.

## Cryptography

New vaults use the latest cryptography profile defined by the application. Profile 1.0 uses libsodium, Argon2id 1.3 with three passes and 256 MiB of memory, and XChaCha20-Poly1305. A random master key is protected by the master password and by the recovery key. The vault container records its format version separately from the cryptography profile version.

The browser performs encryption and decryption. Vault files and recovery keys are not uploaded to Selfcrypt servers.

## License

This source-available project uses the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Commercial use is not licensed. See [LICENSE](LICENSE) for the full terms.
