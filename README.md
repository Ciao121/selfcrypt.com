# selfcrypt.com

selfcrypt.com is a browser-based encrypted file vault. The planned application is a static single-page app served by Nginx; file encryption and direct S3-compatible storage operations run in the user's browser.

## Project status

The repository is at an early stage. It currently contains the static page shell and the vault-operation status component. Vault creation, cryptographic operations, and S3 transfers are not implemented yet.

## Design constraints

- The web app has no application backend.
- Original files are not stored in browser databases such as IndexedDB.
- Website assets are self-hosted; external asset sources are not used.
- Public code and repository content are written in English. The website is planned to support multiple languages.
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
