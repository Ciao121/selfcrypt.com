# selfcrypt.com

[Visit selfcrypt.com](https://selfcrypt.com/)

Selfcrypt is a browser-based encrypted vault project for personal files and user-controlled storage.

The application is designed to perform cryptographic operations in the user's browser and to keep vault passwords and encryption keys out of Selfcrypt's servers. Its interface assets are served locally by selfcrypt.com.

## Storage

Selfcrypt is designed to use an S3-compatible storage account selected and controlled by the user. The browser is intended to encrypt files before upload and connect directly to the chosen S3 endpoint, so file transfers do not pass through Selfcrypt's servers. Storage settings, credentials, and file references belong in the user's encrypted `.vault` file.

The source code is publicly available on [GitHub](https://github.com/Ciao121/selfcrypt.com).

## License

This source-available project uses the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Commercial use is not licensed. See [LICENSE](LICENSE) for the full terms.
