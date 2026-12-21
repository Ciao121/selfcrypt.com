# Vendored cryptographic library

- Package: `libsodium.js` 0.8.4 (`libsodium-wrappers-sumo` browser ESM build).
- Core library: libsodium 1.0.22.
- Source files: `dist/modules-sumo-esm/libsodium-wrappers.mjs` and `dist/modules-sumo-esm/libsodium-sumo.mjs` from the upstream `0.8.4` tag in `jedisct1/libsodium.js`.
- The wrapper import is changed to a relative local import so both assets are served by selfcrypt.com without a CDN.
- License: ISC, included as `LICENSE.libsodium.js`.
- `SHA256SUMS` records the reviewed copies. CI checks the hashes before running tests.
