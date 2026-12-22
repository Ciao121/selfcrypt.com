import assert from "node:assert/strict";
import { test } from "node:test";
import sodium from "../vendor/libsodium-wrappers.mjs";
import {
  VaultInputError,
  createVaultBytes,
  decryptVaultBytes,
  encryptVaultPayload,
  downloadVault,
  createRecoveryKey,
  encodeRecoveryKeyFile,
  parseRecoveryKeyFile,
  downloadRecoveryKey,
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
    to_base64(value) {
      return Buffer.from(value).toString("base64url");
    },
    from_base64(value) {
      return new Uint8Array(Buffer.from(value, "base64url"));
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
  const eventTarget = () => ({ listeners: {}, clickCount: 0, click() { this.clickCount += 1; this.listeners.click?.(); }, focus() {}, addEventListener(name, listener) { this.listeners[name] = listener; this.listener = listener; }, removeAttribute(name) { delete this[name]; }, setAttribute(name, value) { this[name] = value; } });
  const createVaultSubmitButton = Object.assign(eventTarget(), { disabled: true });
  const form = {
    ...eventTarget(),
    resetCount: 0,
    submitButton: createVaultSubmitButton,
    reset() { this.resetCount += 1; },
    querySelector() { return this.submitButton; },
  };
  const dialog = {
    ...eventTarget(),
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
  const input = (value = "") => ({ ...eventTarget(), value, type: "text", focusCount: 0, focus() { this.focusCount += 1; } });
  const nameForm = { resetCount: 0, reset() { this.resetCount += 1; } };
  const nameInput = input("My vault");
  nameInput.form = nameForm;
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
    nameInput,
    nameForm,
    passwordInput: input("a strong passphrase"),
    confirmationInput: input("a strong passphrase"),
    closeButton: eventTarget(),
    cancelButton: eventTarget(),
    errorElement,
    operationStatus: status,
    stepPanels: [{ hidden: false }, { hidden: true }, { hidden: true }, { hidden: true }],
    stepIndicators: [eventTarget(), eventTarget(), eventTarget(), eventTarget()],
    nextNameButton: eventTarget(),
    backPasswordButton: eventTarget(),
    nextPasswordButton: Object.assign(eventTarget(), { disabled: true }),
    nextRecoveryButton: Object.assign(eventTarget(), { disabled: true }),
    backDownloadButton: eventTarget(),
    backRecoveryButton: eventTarget(),
    passwordLengthRule: { dataset: {} },
    passwordByteRule: { dataset: {} },
    passwordMatchRule: { dataset: {} },
    downloadRecoveryButton: Object.assign(eventTarget(), { disabled: false, textContent: "Download recovery key" }),
    recoverySavedCheckbox: Object.assign(eventTarget(), { checked: false }),
    createVaultSubmitButton,
    successPanel: { hidden: true },
    successMessage: { textContent: "" },
    successAcknowledgement: Object.assign(eventTarget(), { checked: false }),
    successCloseButton: Object.assign(eventTarget(), { disabled: true }),
  };
}
const recoveryKey = () => new Uint8Array(32).fill(7);

test("falls back to password inputs before opening when CSS masking is unavailable", () => {
  for (const supportsTextSecurity of [() => false, () => undefined]) {
    const ui = makeUi();
    ui.dialog.showModal = () => {
      assert.equal(ui.passwordInput.type, "password");
      assert.equal(ui.confirmationInput.type, "password");
      ui.dialog.showCount += 1;
    };
    initializeVaultCreation({ ...ui, supportsTextSecurity, translate: (key) => key, documentObject: {}, urlApi: {} });
    ui.createButton.listener();
    assert.equal(ui.passwordInput.type, "password");
    assert.equal(ui.confirmationInput.type, "password");
    assert.equal(ui.dialog.showCount, 1);
  }
});

test("Enter activates only the enabled primary control for the current step", async () => {
  const ui = makeUi();
  initializeVaultCreation({ ...ui, translate: (key) => key, ...makeDownloadEnvironment(), sodium: makeSodium().api, recoveryKeyFactory: async () => recoveryKey() });
  const enter = { key: "Enter", prevented: false, preventDefault() { this.prevented = true; } };
  ui.dialog.listeners.keydown(enter);
  assert.equal(enter.prevented, true);
  assert.equal(ui.nextNameButton.clickCount, 1);
  const otherKey = { key: "Escape", prevented: false, preventDefault() { this.prevented = true; } };
  ui.dialog.listeners.keydown(otherKey);
  assert.equal(otherKey.prevented, false);
  ui.nextNameButton.listener();
  ui.passwordInput.listeners.input();
  ui.confirmationInput.listeners.input();
  ui.dialog.listeners.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(ui.nextPasswordButton.clickCount, 1);
  ui.nextPasswordButton.listener();
  ui.dialog.listeners.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(ui.nextRecoveryButton.clickCount, 0);
  ui.recoverySavedCheckbox.checked = true;
  ui.recoverySavedCheckbox.listeners.change();
  await ui.downloadRecoveryButton.listener();
  ui.dialog.listeners.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(ui.nextRecoveryButton.clickCount, 1);
  ui.nextRecoveryButton.listener();
  ui.dialog.listeners.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(ui.createVaultSubmitButton.clickCount, 1);
});

function prepareStepThree(ui) {
  ui.nextNameButton.listener();
  ui.passwordInput.listeners.input();
  ui.confirmationInput.listeners.input();
  ui.nextPasswordButton.listener();
}

function makeDownloadEnvironment(onDownload = () => {}) {
  return {
    documentObject: {
      body: { append() {} },
      createElement() { return { click: onDownload, remove() {} }; },
    },
    urlApi: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
  };
}

async function prepareRecoveryKey(ui) {
  await ui.downloadRecoveryButton.listener();
  ui.recoverySavedCheckbox.checked = true;
  ui.recoverySavedCheckbox.listeners.change();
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

test("creates and validates a one-time recovery key file", async () => {
  const { api, wiped } = makeSodium();
  const key = await createRecoveryKey({ sodium: api });
  assert.equal(key.length, 32);
  const encoded = encodeRecoveryKeyFile(key, { sodium: api });
  const parsed = await parseRecoveryKeyFile(encoded, { sodium: api });
  assert.deepEqual(parsed, key);
  assert.throws(() => encodeRecoveryKeyFile(new Uint8Array(31), { sodium: api }), (error) => error.code === "recoveryKeyInvalid");
  await assert.rejects(parseRecoveryKeyFile("not json", { sodium: api }), (error) => error.code === "recoveryKeyInvalid");
  await assert.rejects(parseRecoveryKeyFile(JSON.stringify({ format: "wrong", version: 1, key: "AA" }), { sodium: api }), (error) => error.code === "recoveryKeyInvalid");
  await assert.rejects(parseRecoveryKeyFile(JSON.stringify({ format: "selfcrypt-recovery-key", version: 1, key: "AA" }), { sodium: api }), (error) => error.code === "recoveryKeyInvalid");
  const invalidBase64Api = { ...api, from_base64() { throw new Error("bad base64"); } };
  await assert.rejects(parseRecoveryKeyFile(JSON.stringify({ format: "selfcrypt-recovery-key", version: 1, key: "bad" }), { sodium: invalidBase64Api }), (error) => error.code === "recoveryKeyInvalid");
  assert.equal(wiped.includes(parsed), false);
});

test("uses the pinned libsodium defaults for recovery-key encoding and download", async () => {
  await sodium.ready;
  const key = await createRecoveryKey();
  const encoded = encodeRecoveryKeyFile(key);
  const parsed = await parseRecoveryKeyFile(encoded);
  assert.deepEqual(parsed, key);
  let downloaded = "";
  const documentObject = { body: { append() {} }, createElement() { return { click() {}, remove() {}, set download(value) { downloaded = value; } }; } };
  const urlApi = { createObjectURL: () => "blob:default", revokeObjectURL() {} };
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback) => { callback(); return 0; };
  try {
    downloadRecoveryKey("Default", key, documentObject, urlApi);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    sodium.memzero(key);
    sodium.memzero(parsed);
  }
  assert.equal(downloaded, "Default.recovery");
});

test("builds a binary v2 envelope with password and recovery key wrappers", async () => {
  const { api } = makeSodium();
  const now = new Date("2026-12-21T07:00:00.000Z");
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api, now, recoveryKey: recoveryKey() });
  const header = bytes.slice(0, 216);
  const view = new DataView(header.buffer);

  assert.equal(new TextDecoder().decode(header.slice(0, 8)), "SELFCRPT");
  assert.equal(view.getUint16(8, false), 2);
  assert.equal(view.getUint16(10, false), 0x0100);
  assert.equal(view.getUint32(12, false), 3);
  assert.equal(view.getBigUint64(16, false), 256n * 1024n * 1024n);
  assert.equal(view.getBigUint64(208, false), BigInt(bytes.length - 216));
  assert.equal(bytes.length > 216, true);
});

test("clears password and key material when key derivation fails", async () => {
  const { api, wiped } = makeSodium({ failKdf: true });
  await assert.rejects(createVaultBytes("My vault", "a strong passphrase", { sodium: api, recoveryKey: recoveryKey() }));
  assert.equal(wiped.length, 2);
  assert.equal(wiped.every((value) => value.every((byte) => byte === 0)), true);
});

test("requires a valid recovery key when creating a vault", async () => {
  const { api } = makeSodium();
  await assert.rejects(createVaultBytes("My vault", "a strong passphrase", { sodium: api }), (error) => error.code === "recoveryKeyInvalid");
  await assert.rejects(createVaultBytes("My vault", "a strong passphrase", { sodium: api, recoveryKey: new Uint8Array(31) }), (error) => error.code === "recoveryKeyInvalid");
});

test("rejects unsupported, truncated, and tampered vault envelopes before decryption", async () => {
  const { api } = makeSodium();
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api, recoveryKey: recoveryKey() });
  await assert.rejects(decryptVaultBytes("not bytes", "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
  await assert.rejects(decryptVaultBytes(new Uint8Array(143), "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
  const truncatedV2 = new Uint8Array(215);
  new DataView(truncatedV2.buffer).setUint16(8, 2, false);
  await assert.rejects(decryptVaultBytes(truncatedV2, "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
  const modified = bytes.slice();
  modified[10] ^= 1;
  await assert.rejects(decryptVaultBytes(modified, "a strong passphrase", { sodium: api }), (error) => error.code === "vaultInvalid");
});

test("reports invalid decrypted payloads and authentication failures", async () => {
  const { api } = makeSodium();
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api, recoveryKey: recoveryKey() });
  const invalidPayloadSodium = makeSodium({ payload: { schemaVersion: 2, vault: { id: "x" } } }).api;
  await assert.rejects(decryptVaultBytes(bytes, "a strong passphrase", { sodium: invalidPayloadSodium }), (error) => error.code === "vaultInvalid");
  const failingSodium = makeSodium({ failDecrypt: true }).api;
  await assert.rejects(decryptVaultBytes(bytes, "a strong passphrase", { sodium: failingSodium }), (error) => error.code === "vaultUnlockFailed");
  await assert.rejects(decryptVaultBytes(bytes, "short", { sodium: api }), (error) => error.code === "vaultUnlockFailed");
  await assert.rejects(decryptVaultBytes(bytes, "a strong passphrase", { sodium: makeSodium({ failKdf: true }).api }), (error) => error.code === "vaultUnlockFailed");
});

test("unlocks the same vault with its recovery key file", async () => {
  const { api } = makeSodium();
  const key = recoveryKey();
  const bytes = await createVaultBytes("My vault", "a strong passphrase", { sodium: api, recoveryKey: key });
  const recoveryKeyFile = encodeRecoveryKeyFile(key, { sodium: api });
  const result = await decryptVaultBytes(bytes, undefined, { sodium: api, recoveryKeyFile });
  assert.equal(result.schemaVersion, 1);
  assert.equal(typeof result.vault.id, "string");
  await assert.rejects(decryptVaultBytes(bytes, "wrong password", { sodium: makeSodium({ failDecrypt: true }).api, recoveryKeyFile }), (error) => error.code === "vaultUnlockFailed");
  await assert.rejects(decryptVaultBytes(bytes, undefined, { sodium: api, recoveryKeyFile: "invalid" }), (error) => error.code === "recoveryKeyInvalid");
});

test("keeps password-only legacy v1 vaults readable", async () => {
  const { api } = makeSodium();
  const prefix = new Uint8Array(40);
  prefix.set(new TextEncoder().encode("SELFCRPT"));
  const view = new DataView(prefix.buffer);
  view.setUint16(8, 1, false);
  view.setUint16(10, 0x0100, false);
  view.setUint32(12, 3, false);
  view.setBigUint64(16, 256n * 1024n * 1024n, false);
  prefix.set(new Uint8Array(16).fill(2), 24);
  const wrapNonce = new Uint8Array(24).fill(3);
  const payloadNonce = new Uint8Array(24).fill(4);
  const wrappingKey = api.crypto_pwhash(32, api.from_string("a strong passphrase"), prefix.slice(24), 3, 256 * 1024 * 1024, 2);
  const masterKey = new Uint8Array(32).fill(5);
  const wrapped = api.crypto_aead_xchacha20poly1305_ietf_encrypt(masterKey, prefix, null, wrapNonce, wrappingKey);
  const payload = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, vault: { id: "legacy" } }));
  const encryptedPayload = api.crypto_aead_xchacha20poly1305_ietf_encrypt(payload, new Uint8Array(144), null, payloadNonce, masterKey);
  const header = new Uint8Array(144);
  header.set(prefix);
  header.set(wrapNonce, 40);
  header.set(wrapped, 64);
  header.set(payloadNonce, 112);
  const headerView = new DataView(header.buffer);
  headerView.setBigUint64(136, BigInt(encryptedPayload.length), false);
  const legacyBytes = concat(header, encryptedPayload);
  assert.equal((await decryptVaultBytes(legacyBytes, "a strong passphrase", { sodium: api })).vault.id, "legacy");
  const legacyPayload = await decryptVaultBytes(legacyBytes, "a strong passphrase", { sodium: api });
  legacyPayload.vault.storageAreas = [{ id: "legacy-area" }];
  const updatedLegacyBytes = await encryptVaultPayload(legacyPayload, { sodium: api });
  assert.equal((await decryptVaultBytes(updatedLegacyBytes, "a strong passphrase", { sodium: api })).vault.storageAreas[0].id, "legacy-area");
  const invalidLegacyPayload = makeSodium({ payload: { schemaVersion: 2, vault: { id: "legacy" } } }).api;
  await assert.rejects(decryptVaultBytes(legacyBytes, "a strong passphrase", { sodium: invalidLegacyPayload }), (error) => error.code === "vaultInvalid");
  await assert.rejects(decryptVaultBytes(legacyBytes, "a strong passphrase", { sodium: makeSodium({ failDecrypt: true }).api }), (error) => error.code === "vaultUnlockFailed");
  await assert.rejects(decryptVaultBytes(legacyBytes, "a strong passphrase", { sodium: makeSodium({ failKdf: true }).api }), (error) => error.code === "vaultUnlockFailed");
});

test("round-trips an encrypted vault with the pinned libsodium implementation", async () => {
  await sodium.ready;
  const bytes = await createVaultBytes("Private archive", "a memorable passphrase with enough length", { recoveryKey: recoveryKey() });
  const payload = await decryptVaultBytes(bytes, "a memorable passphrase with enough length");
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.vault.name, "Private archive");
  assert.equal(payload.vault.files.length, 0);
  assert.equal(payload.vault.createdAt, payload.vault.updatedAt);
  payload.vault.storageAreas = [{ id: "storage-1", secretAccessKey: "encrypted-only" }];
  const updatedBytes = await encryptVaultPayload(payload);
  assert.notDeepEqual(updatedBytes, bytes);
  const updatedPayload = await decryptVaultBytes(updatedBytes, "a memorable passphrase with enough length");
  assert.equal(updatedPayload.vault.storageAreas[0].secretAccessKey, "encrypted-only");
  await assert.rejects(encryptVaultPayload({ vault: {} }), (error) => error.code === "vaultInvalid");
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

test("downloads the recovery key with a separate local filename", () => {
  let name = "";
  const documentObject = { body: { append() {} }, createElement() { return { click() {}, remove() {}, set download(value) { name = value; } }; } };
  const urlApi = { createObjectURL: () => "blob:key", revokeObjectURL() {} };
  downloadRecoveryKey("Archive", recoveryKey(), documentObject, urlApi, { sodium: makeSodium().api, schedule: (callback) => callback() });
  assert.equal(name, "Archive.recovery");
});

test("opens and closes the creation dialog and creates a valid vault", async () => {
  const ui = makeUi();
  let downloadCount = 0;
  let encryptedPassword;
  initializeVaultCreation({
    ...ui,
    translate: (key) => key,
    supportsTextSecurity: () => true,
    documentObject: { body: { append() {} }, createElement: () => ({ click() { downloadCount += 1; }, remove() {} }) },
    urlApi: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
    sodium: makeSodium().api,
    recoveryKeyFactory: async () => recoveryKey(),
    crypto: async (_name, password) => {
      encryptedPassword = password;
      return new Uint8Array([1, 2, 3]);
    },
  });
  ui.createButton.listener();
  assert.equal(ui.dialog.showCount, 1);
  assert.equal(ui.passwordInput.type, "text");
  assert.equal(ui.confirmationInput.type, "text");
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
  ui.recoverySavedCheckbox.checked = true;
  assert.equal(ui.stepPanels[2].hidden, false);
  ui.backDownloadButton.listener();
  assert.equal(ui.stepPanels[1].hidden, false);
  ui.nextPasswordButton.listener();
  assert.equal(ui.nextRecoveryButton.disabled, true);
  ui.recoverySavedCheckbox.checked = true;
  ui.recoverySavedCheckbox.listeners.change();
  assert.equal(ui.nextRecoveryButton.disabled, true);
  assert.equal(ui.createVaultSubmitButton.disabled, true);
  await prepareRecoveryKey(ui);
  assert.equal(downloadCount, 1);
  ui.nextRecoveryButton.listener();
  assert.equal(ui.nextRecoveryButton.disabled, false);
  ui.nextRecoveryButton.listener();
  assert.equal(ui.stepPanels[2].hidden, true);
  assert.equal(ui.stepPanels[3].hidden, false);
  assert.equal(ui.createVaultSubmitButton.disabled, false);
  ui.backRecoveryButton.listener();
  assert.equal(ui.stepPanels[2].hidden, false);
  assert.equal(ui.createVaultSubmitButton.disabled, false);
  ui.nextRecoveryButton.listener();
  ui.backRecoveryButton.listener();
  assert.equal(ui.stepPanels[2].hidden, false);
  ui.nextRecoveryButton.listener();
  assert.equal(ui.stepPanels[3].hidden, false);
  await ui.downloadRecoveryButton.listener();
  assert.equal(downloadCount, 1);
  await ui.form.listener({ preventDefault() {} });
  assert.equal(encryptedPassword, "a strong passphrase");
  assert.equal(downloadCount, 2);
  assert.equal(ui.operationStatus.completed, "createSuccess");
  assert.equal(ui.dialog.closeCount, 0);
  assert.equal(ui.successPanel.hidden, false);
  assert.equal(ui.successAcknowledgement.checked, false);
  assert.equal(ui.closeButton.disabled, true);
  assert.equal(ui.cancelButton.disabled, true);
  assert.equal(ui.backPasswordButton.disabled, true);
  assert.equal(ui.backDownloadButton.disabled, true);
  assert.equal(ui.backRecoveryButton.disabled, true);
  assert.equal(ui.form.resetCount, 1);
  assert.equal(ui.nameForm.resetCount, 1);
  let escapePrevented = false;
  ui.dialog.listeners.cancel({ preventDefault() { escapePrevented = true; } });
  assert.equal(escapePrevented, true);
  assert.equal(ui.dialog.closeCount, 0);
  assert.equal(ui.passwordInput.value, "");
  assert.equal(ui.confirmationInput.value, "");
  assert.equal(ui.form.submitButton.disabled, true);
  ui.successAcknowledgement.checked = true;
  ui.successAcknowledgement.listeners.change();
  assert.equal(ui.closeButton.disabled, false);
  ui.successCloseButton.listener();
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.form.resetCount, 2);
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
  initializeVaultCreation({ ...changedConfirmation, translate: (key) => key, ...makeDownloadEnvironment(), sodium: makeSodium().api, recoveryKeyFactory: async () => recoveryKey(), crypto: async () => new Uint8Array([1]) });
  prepareStepThree(changedConfirmation);
  await prepareRecoveryKey(changedConfirmation);
  changedConfirmation.nextRecoveryButton.listener();
  changedConfirmation.confirmationInput.value = "changed after validation";
  await changedConfirmation.form.listener({ preventDefault() {} });
  assert.equal(changedConfirmation.errorElement.textContent, "passwordMismatch");

  const failure = makeUi();
  initializeVaultCreation({ ...failure, translate: (key) => key, ...makeDownloadEnvironment(), sodium: makeSodium().api, recoveryKeyFactory: async () => recoveryKey(), crypto: async () => { throw new Error("memory unavailable"); } });
  prepareStepThree(failure);
  await prepareRecoveryKey(failure);
  failure.nextRecoveryButton.listener();
  await failure.form.listener({ preventDefault() {} });
  assert.equal(failure.errorElement.textContent, "createFailure");
  assert.equal(failure.operationStatus.begins[0], "createOperation");
  assert.equal(failure.operationStatus.failed, "createFailure");
  assert.equal(failure.passwordInput.value, "");
  assert.equal(failure.form.submitButton.disabled, false);

  const recoveryFailure = makeUi();
  initializeVaultCreation({ ...recoveryFailure, translate: (key) => key, ...makeDownloadEnvironment(), sodium: makeSodium().api, recoveryKeyFactory: async () => { throw new Error("random unavailable"); } });
  prepareStepThree(recoveryFailure);
  await recoveryFailure.downloadRecoveryButton.listener();
  assert.equal(recoveryFailure.errorElement.textContent, "createFailure");
  assert.equal(recoveryFailure.downloadRecoveryButton.disabled, false);

  const invalidRecoveryName = makeUi();
  initializeVaultCreation({ ...invalidRecoveryName, translate: (key) => key, ...makeDownloadEnvironment(), sodium: makeSodium().api, recoveryKeyFactory: async () => recoveryKey() });
  prepareStepThree(invalidRecoveryName);
  invalidRecoveryName.nameInput.value = "bad/name";
  await invalidRecoveryName.downloadRecoveryButton.listener();
  assert.equal(invalidRecoveryName.errorElement.textContent, "nameInvalid");
  assert.equal(invalidRecoveryName.downloadRecoveryButton.disabled, false);
});

test("maps vault validation errors from the creation implementation", async () => {
  const ui = makeUi();
  initializeVaultCreation({
    ...ui,
    translate: (key) => key,
    ...makeDownloadEnvironment(),
    sodium: makeSodium().api,
    recoveryKeyFactory: async () => recoveryKey(),
    crypto: async () => { throw new VaultInputError("vaultInvalid"); },
  });
  prepareStepThree(ui);
  await prepareRecoveryKey(ui);
  ui.nextRecoveryButton.listener();
  await ui.form.listener({ preventDefault() {} });
  assert.equal(ui.errorElement.textContent, "vaultInvalid");
  assert.equal(ui.operationStatus.failed, "vaultInvalid");
});

test("prevents closing while a recovery key is being generated and clears failed key material", async () => {
  const pendingUi = makeUi();
  let resolveKey;
  const keyPromise = new Promise((resolve) => { resolveKey = resolve; });
  initializeVaultCreation({
    ...pendingUi,
    translate: (key) => key,
    ...makeDownloadEnvironment(),
    sodium: makeSodium().api,
    recoveryKeyFactory: () => keyPromise,
    crypto: async () => new Uint8Array([1]),
  });
  pendingUi.createButton.listener();
  let idleEscapePrevented = false;
  pendingUi.dialog.listeners.cancel({ preventDefault() { idleEscapePrevented = true; } });
  assert.equal(idleEscapePrevented, true);
  assert.equal(pendingUi.dialog.closeCount, 1);
  pendingUi.createButton.listener();
  prepareStepThree(pendingUi);
  const pendingDownload = pendingUi.downloadRecoveryButton.listener();
  const ignoredDuplicate = pendingUi.downloadRecoveryButton.listener();
  pendingUi.closeButton.listener();
  pendingUi.cancelButton.listener();
  let escapePrevented = false;
  pendingUi.dialog.listeners.cancel({ preventDefault() { escapePrevented = true; } });
  assert.equal(escapePrevented, true);
  assert.equal(pendingUi.dialog.closeCount, 1);
  resolveKey(recoveryKey());
  await Promise.all([pendingDownload, ignoredDuplicate]);
  assert.equal(pendingUi.downloadRecoveryButton.disabled, true);
  pendingUi.closeButton.listener();
  assert.equal(pendingUi.dialog.closeCount, 2);

  const key = recoveryKey();
  const { api, wiped } = makeSodium();
  const failedDownload = makeUi();
  initializeVaultCreation({
    ...failedDownload,
    translate: (value) => value,
    documentObject: { body: { append() {} }, createElement() { throw new Error("download failed"); } },
    urlApi: { createObjectURL() { return "blob:unused"; }, revokeObjectURL() {} },
    sodium: api,
    recoveryKeyFactory: async () => key,
  });
  prepareStepThree(failedDownload);
  await failedDownload.downloadRecoveryButton.listener();
  assert.equal(failedDownload.errorElement.textContent, "createFailure");
  assert.equal(wiped.includes(key), true);
});

test("prevents closing while vault encryption is in progress", async () => {
  const ui = makeUi();
  let resolveVault;
  const vaultPromise = new Promise((resolve) => { resolveVault = resolve; });
  initializeVaultCreation({
    ...ui,
    translate: (key) => key,
    ...makeDownloadEnvironment(),
    sodium: makeSodium().api,
    recoveryKeyFactory: async () => recoveryKey(),
    crypto: () => vaultPromise,
  });
  ui.createButton.listener();
  prepareStepThree(ui);
  await prepareRecoveryKey(ui);
  ui.nextRecoveryButton.listener();
  const submit = ui.form.listener({ preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  ui.closeButton.listener();
  ui.cancelButton.listener();
  let escapePrevented = false;
  ui.dialog.listeners.cancel({ preventDefault() { escapePrevented = true; } });
  assert.equal(escapePrevented, true);
  assert.equal(ui.dialog.closeCount, 0);
  resolveVault(new Uint8Array([1, 2, 3]));
  await submit;
  assert.equal(ui.successPanel.hidden, false);
  ui.successAcknowledgement.checked = true;
  ui.successAcknowledgement.listeners.change();
  ui.successCloseButton.listener();
  assert.equal(ui.dialog.closeCount, 1);
});
