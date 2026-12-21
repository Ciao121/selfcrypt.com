import assert from "node:assert/strict";
import { test } from "node:test";
import sodium from "../vendor/libsodium-wrappers.mjs";
import {
  VaultInputError,
  createVaultBytes,
  decryptVaultBytes,
  downloadVault,
  initializeVaultCreation,
  normalizeVaultName,
  validateMasterPassword,
} from "../src/vault-creation.js";

function concat(left, right) {
  const result = new Uint8Array(left.length + right.length);
  result.set(left);
  result.set(right, left.length);
  return result;
}

function makeSodium(options = {}) {
  let nextByte = 1;
  let decryptCalls = 0;
  const wiped = [];
  const api = {
    ready: Promise.resolve(),
    crypto_pwhash_ALG_ARGON2ID13: 2,
    base64_variants: { URLSAFE_NO_PADDING: 1 },
    randombytes_buf(length) {
      return new Uint8Array(length).fill(nextByte++);
    },
    from_string(value) {
      return new TextEncoder().encode(value);
    },
    to_base64() {
      return "test-vault-id";
    },
    crypto_pwhash(length, password, salt, opslimit, memlimit, algorithm) {
      if (options.failKdf) throw new Error("KDF failed");
      assert.equal(password instanceof Uint8Array, true);
      assert.equal(salt.length, 16);
      assert.equal(opslimit, 3);
      assert.equal(memlimit, 256 * 1024 * 1024);
      assert.equal(algorithm, 2);
      return new Uint8Array(length).fill(9);
    },
    crypto_aead_xchacha20poly1305_ietf_encrypt(message, aad, nsec, nonce, key) {
      assert.equal(nsec, null);
      assert.equal(nonce.length, 24);
      assert.equal(key.length, 32);
      assert.ok(aad instanceof Uint8Array);
      return concat(message, new Uint8Array(16).fill(8));
    },
    crypto_aead_xchacha20poly1305_ietf_decrypt(nsec, ciphertext, aad, nonce, key) {
      assert.equal(nsec, null);
      assert.equal(nonce.length, 24);
      assert.equal(key.length, 32);
      if (options.failDecrypt) throw new Error("Authentication failed");
      decryptCalls += 1;
      if (options.payload && decryptCalls === 2) return new TextEncoder().encode(JSON.stringify(options.payload));
      return ciphertext.slice(0, -16);
    },
    memzero(value) {
      wiped.push(value);
      value.fill(0);
    },
  };
  return { api, wiped };
}

function makeUi() {
  const eventTarget = () => ({ listeners: {}, focus() {}, addEventListener(name, listener) { this.listeners[name] = listener; this.listener = listener; }, removeAttribute(name) { delete this[name]; }, setAttribute(name, value) { this[name] = value; } });
  const form = {
    ...eventTarget(),
    resetCount: 0,
    submitButton: { disabled: false },
    reset() { this.resetCount += 1; },
    querySelector() { return this.submitButton; },
  };
  const dialog = {
    showCount: 0,
    closeCount: 0,
    showModal() { this.showCount += 1; },
    close() { this.closeCount += 1; },
  };
  const errorElement = {
    hidden: true,
    textContent: "",
    focusCount: 0,
    focus() { this.focusCount += 1; },
  };
  const input = (value = "") => ({ ...eventTarget(), value, focusCount: 0, focus() { this.focusCount += 1; } });
  const status = {
    begins: [],
    begin(label) {
      this.begins.push(label);
      return {
        complete: (message) => { this.completed = message; },
        fail: (message) => { this.failed = message; },
      };
    },
  };
  return {
    createButton: eventTarget(),
    dialog,
    form,
    nameInput: input("My vault"),
    passwordInput: input("a strong passphrase"),
    confirmationInput: input("a strong passphrase"),
    closeButton: eventTarget(),
    cancelButton: eventTarget(),
    errorElement,
    operationStatus: status,
    stepPanels: [{ hidden: false }, { hidden: true }, { hidden: true }],
    stepIndicators: [eventTarget(), eventTarget(), eventTarget()],
    nextNameButton: eventTarget(),
    backPasswordButton: eventTarget(),
    nextPasswordButton: Object.assign(eventTarget(), { disabled: true }),
    backDownloadButton: eventTarget(),
    passwordLengthRule: { dataset: {} },
    passwordByteRule: { dataset: {} },
    passwordMatchRule: { dataset: {} },
    downloadNameElement: { textContent: "" },
  };
}

test("normalizes valid vault names and rejects unsafe names", () => {
  assert.equal(normalizeVaultName("  My vault  "), "My vault");
  assert.equal(normalizeVaultName("e\u0301"), "é");
  for (const name of ["", " ", `${"a".repeat(101)}`, "bad/name", ".", "..", ".hidden", "trailing.", "CON", "name.vault"]) {
    assert.throws(() => normalizeVaultName(name), VaultInputError);
  }
});

test("validates master password length in characters and UTF-8 bytes", () => {
  assert.equal(validateMasterPassword("correct horse battery"), "correct horse battery");
  assert.throws(() => validateMasterPassword("short"), (error) => error.code === "passwordShort");
  assert.throws(() => validateMasterPassword("123456789012345"), (error) => error.code === "passwordShort");
  assert.throws(() => validateMasterPassword("é".repeat(600)), (error) => error.code === "passwordLong");
  assert.throws(() => validateMasterPassword("😀".repeat(257)), (error) => error.code === "passwordLong");
});

test("builds a binary v1.0 envelope using the approved Argon2id parameters", async () => {
  const { api } = makeSodium();
  const now = new Date("2026-12-21T07:00:00.000Z");
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api, now });
  const header = bytes.slice(0, 144);
  const view = new DataView(header.buffer);

  assert.equal(new TextDecoder().decode(header.slice(0, 8)), "SELFCRPT");
  assert.equal(view.getUint16(8, false), 1);
  assert.equal(view.getUint16(10, false), 0x0100);
  assert.equal(view.getUint32(12, false), 3);
  assert.equal(view.getBigUint64(16, false), 256n * 1024n * 1024n);
  assert.equal(view.getBigUint64(136, false), BigInt(bytes.length - 144));
  assert.equal(bytes.length > 144, true);
});

test("clears password and key material when key derivation fails", async () => {
  const { api, wiped } = makeSodium({ failKdf: true });
  await assert.rejects(createVaultBytes("My vault", "a strong passphrase", { sodium: api }));
  assert.equal(wiped.length, 2);
  assert.equal(wiped.every((value) => value.every((byte) => byte === 0)), true);
});

test("rejects unsupported, truncated, and tampered vault envelopes before decryption", async () => {
  const { api } = makeSodium();
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api });
  await assert.rejects(decryptVaultBytes("not bytes", "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
  await assert.rejects(decryptVaultBytes(new Uint8Array(143), "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
  const modified = bytes.slice();
  modified[10] ^= 1;
  await assert.rejects(decryptVaultBytes(modified, "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
});

test("reports invalid decrypted payloads and authentication failures", async () => {
  const { api } = makeSodium();
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api });
  const invalidPayloadSodium = makeSodium({ payload: { schemaVersion: 2, vault: { id: "x" } } }).api;
  await assert.rejects(decryptVaultBytes(bytes, "a strong passphrase", { sodium: invalidPayloadSodium }), (error) => error.code === "vaultInvalid");
  const failingSodium = makeSodium({ failDecrypt: true }).api;
  await assert.rejects(decryptVaultBytes(bytes, "a strong passphrase", { sodium: failingSodium }), (error) => error.code === "vaultUnlockFailed");
});

test("round-trips an encrypted vault with the pinned libsodium implementation", async () => {
  await sodium.ready;
  const bytes = await createVaultBytes("Private archive", "a memorable passphrase with enough length");
  const payload = await decryptVaultBytes(bytes, "a memorable passphrase with enough length");
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.vault.name, "Private archive");
  assert.equal(payload.vault.files.length, 0);
  assert.equal(payload.vault.createdAt, payload.vault.updatedAt);
  await assert.rejects(decryptVaultBytes(bytes, "a different passphrase"), (error) => error.code === "vaultUnlockFailed");
});

test("downloads the vault as a local .vault file and revokes its object URL", () => {
  const calls = [];
  const link = {
    click() { calls.push("click"); },
    remove() { calls.push("remove"); },
  };
  const documentObject = { body: { append(value) { assert.equal(value, link); } }, createElement(tag) { assert.equal(tag, "a"); return link; } };
  const urlApi = {
    createObjectURL(blob) { calls.push(blob.type); return "blob:local"; },
    revokeObjectURL(value) { calls.push(value); },
  };
  let scheduled;
  downloadVault("Archive", new Uint8Array([1, 2, 3]), documentObject, urlApi, (callback, delay) => {
    scheduled = { callback, delay };
  });
  assert.equal(link.download, "Archive.vault");
  assert.equal(calls.join("|"), "application/octet-stream|click|remove");
  assert.equal(scheduled.delay, 0);
  scheduled.callback();
  assert.equal(calls.at(-1), "blob:local");
});

test("opens and closes the creation dialog and creates a valid vault", async () => {
  const ui = makeUi();
  let downloadCount = 0;
  initializeVaultCreation({
    ...ui,
    translate: (key) => key,
    documentObject: { body: { append() {} }, createElement: () => ({ click() { downloadCount += 1; }, remove() {} }) },
    urlApi: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
    crypto: async () => new Uint8Array([1, 2, 3]),
  });
  ui.createButton.listener();
  assert.equal(ui.dialog.showCount, 1);
  assert.equal(ui.nameInput.focusCount, 1);
  await ui.form.listener({ preventDefault() {} });
  assert.equal(ui.operationStatus.begins.length, 0);
  ui.nameInput.value = "";
  ui.nextNameButton.listener();
  assert.equal(ui.errorElement.textContent, "nameEmpty");
  ui.nameInput.value = "My vault";
  ui.nextNameButton.listener();
  ui.backPasswordButton.listener();
  ui.nextNameButton.listener();
  ui.passwordInput.listeners.input();
  ui.confirmationInput.listeners.input();
  assert.equal(ui.passwordLengthRule.dataset.passed, "true");
  assert.equal(ui.passwordByteRule.dataset.passed, "true");
  assert.equal(ui.passwordMatchRule.dataset.passed, "true");
  ui.nextPasswordButton.listener();
  assert.equal(ui.stepPanels[2].hidden, false);
  ui.backDownloadButton.listener();
  assert.equal(ui.stepPanels[1].hidden, false);
  ui.nextPasswordButton.listener();
  assert.equal(ui.downloadNameElement.textContent, "My vault.vault");
  await ui.form.listener({ preventDefault() {} });
  assert.equal(downloadCount, 1);
  assert.equal(ui.operationStatus.completed, "createSuccess");
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.form.resetCount, 2);
  assert.equal(ui.passwordInput.value, "");
  assert.equal(ui.confirmationInput.value, "");
  assert.equal(ui.form.submitButton.disabled, false);
  ui.closeButton.listener();
  ui.cancelButton.listener();
  assert.equal(ui.dialog.closeCount, 3);
  assert.equal(ui.form.resetCount, 4);
});

test("shows validation and crypto errors without retaining entered passwords", async () => {
  const mismatch = makeUi();
  mismatch.confirmationInput.value = "not the same phrase";
  initializeVaultCreation({ ...mismatch, translate: (key) => key, documentObject: {}, urlApi: {}, crypto: async () => { throw new Error("must not run"); } });
  mismatch.nextNameButton.listener();
  mismatch.passwordInput.listeners.input();
  mismatch.confirmationInput.listeners.input();
  assert.equal(mismatch.passwordMatchRule.dataset.passed, "false");
  assert.equal(mismatch.nextPasswordButton.disabled, true);
  mismatch.nextPasswordButton.listener();
  assert.equal(mismatch.stepPanels[2].hidden, true);
  assert.equal(mismatch.operationStatus.begins.length, 0);
  assert.equal(mismatch.passwordInput.value, "a strong passphrase");

  const changedConfirmation = makeUi();
  initializeVaultCreation({ ...changedConfirmation, translate: (key) => key, documentObject: {}, urlApi: {}, crypto: async () => new Uint8Array([1]) });
  changedConfirmation.nextNameButton.listener();
  changedConfirmation.passwordInput.listeners.input();
  changedConfirmation.confirmationInput.listeners.input();
  changedConfirmation.nextPasswordButton.listener();
  changedConfirmation.confirmationInput.value = "changed after validation";
  await changedConfirmation.form.listener({ preventDefault() {} });
  assert.equal(changedConfirmation.errorElement.textContent, "passwordMismatch");

  const failure = makeUi();
  initializeVaultCreation({ ...failure, translate: (key) => key, documentObject: {}, urlApi: {}, crypto: async () => { throw new Error("memory unavailable"); } });
  failure.nextNameButton.listener();
  failure.passwordInput.listeners.input();
  failure.confirmationInput.listeners.input();
  failure.nextPasswordButton.listener();
  await failure.form.listener({ preventDefault() {} });
  assert.equal(failure.errorElement.textContent, "createFailure");
  assert.equal(failure.operationStatus.begins[0], "createOperation");
  assert.equal(failure.operationStatus.failed, "createFailure");
  assert.equal(failure.passwordInput.value, "");
  assert.equal(failure.form.submitButton.disabled, false);
});

test("maps vault validation errors from the creation implementation", async () => {
  const ui = makeUi();
  initializeVaultCreation({
    ...ui,
    translate: (key) => key,
    documentObject: {},
    urlApi: {},
    crypto: async () => { throw new VaultInputError("vaultInvalid"); },
  });
  ui.nextNameButton.listener();
  ui.passwordInput.listeners.input();
  ui.confirmationInput.listeners.input();
  ui.nextPasswordButton.listener();
  await ui.form.listener({ preventDefault() {} });
  assert.equal(ui.errorElement.textContent, "vaultInvalid");
  assert.equal(ui.operationStatus.failed, "vaultInvalid");
});
