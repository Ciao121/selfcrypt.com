import sodium from "../vendor/libsodium-wrappers.mjs";
import { LATEST_CRYPTO_PROFILE } from "./crypto-profile.js";

const V1_HEADER_BYTES = 144;
const V2_HEADER_BYTES = 216;
const MAGIC = new TextEncoder().encode("SELFCRPT");
export const VAULT_FORMAT_VERSION = 2;
const VAULT_CRYPTO_CONTEXT = Symbol("vaultCryptoContext");
const SALT_BYTES = 16;
const NONCE_BYTES = 24;
const MASTER_KEY_BYTES = 32;
const AUTH_TAG_BYTES = 16;
const MAX_PASSWORD_BYTES = 1024;
const RECOVERY_KEY_FORMAT = "selfcrypt-recovery-key";
const INVALID_NAME_CHARACTERS = /[\u0000-\u001f\u007f<>:"/\\|?*]/u;
const RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/iu;

export class VaultInputError extends Error {
  constructor(code) {
    super(code);
    this.name = "VaultInputError";
    this.code = code;
  }
}

export function normalizeVaultName(value) {
  const name = String(value).normalize("NFC").trim();
  if (name.length === 0) throw new VaultInputError("nameEmpty");
  if (
    Array.from(name).length > 100 || INVALID_NAME_CHARACTERS.test(name) ||
    name === "." || name === ".." || name.startsWith(".") || name.endsWith(".") ||
    name.toLowerCase().endsWith(".vault") || RESERVED_NAME.test(name)
  ) throw new VaultInputError("nameInvalid");
  return name;
}

export function validateMasterPassword(value) {
  const password = String(value);
  if (Array.from(password).length < 16) throw new VaultInputError("passwordShort");
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) throw new VaultInputError("passwordLong");
  return password;
}

export async function createRecoveryKey(options = {}) {
  const sodiumApi = options.sodium ?? sodium;
  await sodiumApi.ready;
  return sodiumApi.randombytes_buf(MASTER_KEY_BYTES);
}

function encodeBase64Url(bytes, sodiumApi) {
  return sodiumApi.to_base64(bytes, sodiumApi.base64_variants.URLSAFE_NO_PADDING);
}

export function encodeRecoveryKeyFile(recoveryKey, options = {}) {
  const sodiumApi = options.sodium ?? sodium;
  if (!(recoveryKey instanceof Uint8Array) || recoveryKey.length !== MASTER_KEY_BYTES) {
    throw new VaultInputError("recoveryKeyInvalid");
  }
  return new TextEncoder().encode(JSON.stringify({
    format: RECOVERY_KEY_FORMAT,
    version: 1,
    key: encodeBase64Url(recoveryKey, sodiumApi),
  }, null, 2));
}

export async function parseRecoveryKeyFile(value, options = {}) {
  const sodiumApi = options.sodium ?? sodium;
  await sodiumApi.ready;
  let document;
  try {
    const text = value instanceof Uint8Array ? new TextDecoder().decode(value) : String(value);
    document = JSON.parse(text);
  } catch {
    throw new VaultInputError("recoveryKeyInvalid");
  }
  if (document?.format !== RECOVERY_KEY_FORMAT || document?.version !== 1 || typeof document.key !== "string") {
    throw new VaultInputError("recoveryKeyInvalid");
  }
  try {
    const key = sodiumApi.from_base64(document.key, sodiumApi.base64_variants.URLSAFE_NO_PADDING);
    if (key.length !== MASTER_KEY_BYTES) {
      sodiumApi.memzero(key);
      throw new VaultInputError("recoveryKeyInvalid");
    }
    return key;
  } catch (error) {
    if (error instanceof VaultInputError) throw error;
    throw new VaultInputError("recoveryKeyInvalid");
  }
}

function concatenate(left, right) {
  const result = new Uint8Array(left.length + right.length);
  result.set(left);
  result.set(right, left.length);
  return result;
}

function buildPrefix(salt, formatVersion = VAULT_FORMAT_VERSION) {
  const prefix = new Uint8Array(40);
  const view = new DataView(prefix.buffer);
  prefix.set(MAGIC, 0);
  view.setUint16(8, formatVersion, false);
  view.setUint16(10, LATEST_CRYPTO_PROFILE.id, false);
  view.setUint32(12, LATEST_CRYPTO_PROFILE.opslimit, false);
  view.setBigUint64(16, BigInt(LATEST_CRYPTO_PROFILE.memlimit), false);
  prefix.set(salt, 24);
  return prefix;
}

function createPayload(name, now, sodiumApi) {
  const timestamp = now.toISOString();
  const vaultId = sodiumApi.to_base64(sodiumApi.randombytes_buf(16), sodiumApi.base64_variants.URLSAFE_NO_PADDING);
  return { schemaVersion: 1, vault: { id: vaultId, name, createdAt: timestamp, updatedAt: timestamp, settings: {}, files: [] } };
}

function derivePasswordKey(password, salt, sodiumApi) {
  const passwordBytes = sodiumApi.from_string(password);
  try {
    return sodiumApi.crypto_pwhash(
      MASTER_KEY_BYTES,
      passwordBytes,
      salt,
      LATEST_CRYPTO_PROFILE.opslimit,
      LATEST_CRYPTO_PROFILE.memlimit,
      sodiumApi.crypto_pwhash_ALG_ARGON2ID13,
    );
  } finally {
    sodiumApi.memzero(passwordBytes);
  }
}

export async function createVaultBytes(nameValue, passwordValue, options = {}) {
  const name = normalizeVaultName(nameValue);
  const password = validateMasterPassword(passwordValue);
  const sodiumApi = options.sodium ?? sodium;
  const recoveryKey = options.recoveryKey;
  if (!(recoveryKey instanceof Uint8Array) || recoveryKey.length !== MASTER_KEY_BYTES) {
    throw new VaultInputError("recoveryKeyInvalid");
  }
  await sodiumApi.ready;
  const salt = sodiumApi.randombytes_buf(SALT_BYTES);
  const passwordWrapNonce = sodiumApi.randombytes_buf(NONCE_BYTES);
  const recoveryWrapNonce = sodiumApi.randombytes_buf(NONCE_BYTES);
  const payloadNonce = sodiumApi.randombytes_buf(NONCE_BYTES);
  const masterKey = sodiumApi.randombytes_buf(MASTER_KEY_BYTES);
  let passwordWrappingKey;
  let recoveryWrappingKey;
  let payload;

  try {
    const prefix = buildPrefix(salt);
    passwordWrappingKey = derivePasswordKey(password, salt, sodiumApi);
    recoveryWrappingKey = recoveryKey.slice();
    const passwordAad = concatenate(prefix, sodiumApi.from_string("password-wrap-v2"));
    const recoveryAad = concatenate(prefix, sodiumApi.from_string("recovery-wrap-v2"));
    const passwordWrappedMasterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(
      masterKey, passwordAad, null, passwordWrapNonce, passwordWrappingKey,
    );
    const recoveryWrappedMasterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(
      masterKey, recoveryAad, null, recoveryWrapNonce, recoveryWrappingKey,
    );
    payload = new TextEncoder().encode(JSON.stringify(createPayload(name, options.now ?? new Date(), sodiumApi)));
    const header = new Uint8Array(V2_HEADER_BYTES);
    header.set(prefix, 0);
    header.set(passwordWrapNonce, 40);
    header.set(passwordWrappedMasterKey, 64);
    header.set(recoveryWrapNonce, 112);
    header.set(recoveryWrappedMasterKey, 136);
    header.set(payloadNonce, 184);
    new DataView(header.buffer).setBigUint64(208, BigInt(payload.length + AUTH_TAG_BYTES), false);
    const encryptedPayload = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(
      payload, header, null, payloadNonce, masterKey,
    );
    return concatenate(header, encryptedPayload);
  } finally {
    if (payload) sodiumApi.memzero(payload);
    if (passwordWrappingKey) sodiumApi.memzero(passwordWrappingKey);
    if (recoveryWrappingKey) sodiumApi.memzero(recoveryWrappingKey);
    sodiumApi.memzero(masterKey);
  }
}

function validateHeader(fileBytes, headerBytes, version) {
  if (!(fileBytes instanceof Uint8Array) || fileBytes.length < headerBytes) throw new VaultInputError("vaultInvalid");
  const header = fileBytes.slice(0, headerBytes);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const lengthOffset = version === 1 ? 136 : 208;
  if (
    !MAGIC.every((byte, index) => header[index] === byte) ||
    view.getUint16(8, false) !== version ||
    view.getUint16(10, false) !== LATEST_CRYPTO_PROFILE.id ||
    view.getUint32(12, false) !== LATEST_CRYPTO_PROFILE.opslimit ||
    view.getBigUint64(16, false) !== BigInt(LATEST_CRYPTO_PROFILE.memlimit) ||
    view.getBigUint64(lengthOffset, false) !== BigInt(fileBytes.length - headerBytes)
  ) throw new VaultInputError("vaultInvalid");
  return header;
}

function parsePayload(payloadBytes, sodiumApi) {
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } finally {
    sodiumApi.memzero(payloadBytes);
  }
  if (payload?.schemaVersion !== 1 || typeof payload.vault?.id !== "string") throw new VaultInputError("vaultInvalid");
  return payload;
}

export async function encryptVaultPayload(payload, options = {}) {
  const sodiumApi = options.sodium ?? sodium;
  const context = payload?.[VAULT_CRYPTO_CONTEXT];
  if (!context) throw new VaultInputError("vaultInvalid");
  await sodiumApi.ready;
  const header = context.header.slice();
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  try {
    const nonceOffset = context.version === 1 ? 112 : 184;
    const lengthOffset = context.version === 1 ? 136 : 208;
    const nonce = sodiumApi.randombytes_buf(NONCE_BYTES);
    header.set(nonce, nonceOffset);
    new DataView(header.buffer).setBigUint64(lengthOffset, BigInt(payloadBytes.length + AUTH_TAG_BYTES), false);
    const encrypted = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(payloadBytes, header, null, nonce, context.masterKey);
    return concatenate(header, encrypted);
  } finally {
    sodiumApi.memzero(payloadBytes);
  }
}

function attachCryptoContext(payload, header, masterKey, version) {
  Object.defineProperty(payload, VAULT_CRYPTO_CONTEXT, {
    value: { header, masterKey: masterKey.slice(), version },
    enumerable: false,
    configurable: true,
  });
  return payload;
}

export async function decryptVaultBytes(fileBytes, passwordValue, options = {}) {
  if (!(fileBytes instanceof Uint8Array) || fileBytes.length < 10) throw new VaultInputError("vaultInvalid");
  const version = new DataView(fileBytes.buffer, fileBytes.byteOffset, fileBytes.byteLength).getUint16(8, false);
  const sodiumApi = options.sodium ?? sodium;
  await sodiumApi.ready;
  if (version === 1) {
    const header = validateHeader(fileBytes, V1_HEADER_BYTES, 1);
    const password = validateMasterPassword(passwordValue);
    let wrappingKey = new Uint8Array(0);
    let masterKey = new Uint8Array(0);
    try {
      wrappingKey = derivePasswordKey(password, header.slice(24, 40), sodiumApi);
      masterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null, header.slice(64, 112), header.slice(0, 40), header.slice(40, 64), wrappingKey,
      );
      const payloadBytes = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null, fileBytes.slice(V1_HEADER_BYTES), header, header.slice(112, 136), masterKey,
      );
      const payload = attachCryptoContext(parsePayload(payloadBytes, sodiumApi), header, masterKey, 1);
      sodiumApi.memzero(wrappingKey);
      sodiumApi.memzero(masterKey);
      return payload;
    } catch (error) {
      sodiumApi.memzero(wrappingKey);
      sodiumApi.memzero(masterKey);
      if (error instanceof VaultInputError) throw error;
      throw new VaultInputError("vaultUnlockFailed");
    }
  }
  if (version !== VAULT_FORMAT_VERSION) throw new VaultInputError("vaultInvalid");
  const header = validateHeader(fileBytes, V2_HEADER_BYTES, VAULT_FORMAT_VERSION);
  let passwordWrappingKey = new Uint8Array(0);
  let masterKey = new Uint8Array(0);
  let suppliedRecoveryKey = new Uint8Array(0);
  try {
    if (options.recoveryKeyFile !== undefined) {
      suppliedRecoveryKey = await parseRecoveryKeyFile(options.recoveryKeyFile, { sodium: sodiumApi });
      masterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null, header.slice(136, 184), concatenate(header.slice(0, 40), sodiumApi.from_string("recovery-wrap-v2")),
        header.slice(112, 136), suppliedRecoveryKey,
      );
    } else {
      const password = validateMasterPassword(passwordValue);
      passwordWrappingKey = derivePasswordKey(password, header.slice(24, 40), sodiumApi);
      masterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null, header.slice(64, 112), concatenate(header.slice(0, 40), sodiumApi.from_string("password-wrap-v2")),
        header.slice(40, 64), passwordWrappingKey,
      );
    }
    const payloadBytes = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null, fileBytes.slice(V2_HEADER_BYTES), header, header.slice(184, 208), masterKey,
    );
    const payload = attachCryptoContext(parsePayload(payloadBytes, sodiumApi), header, masterKey, 2);
    sodiumApi.memzero(passwordWrappingKey);
    sodiumApi.memzero(suppliedRecoveryKey);
    sodiumApi.memzero(masterKey);
    return payload;
  } catch (error) {
    sodiumApi.memzero(passwordWrappingKey);
    sodiumApi.memzero(suppliedRecoveryKey);
    sodiumApi.memzero(masterKey);
    if (error instanceof VaultInputError && error.code === "vaultInvalid") throw error;
    if (error instanceof VaultInputError && error.code === "recoveryKeyInvalid") throw error;
    throw new VaultInputError("vaultUnlockFailed");
  }
}

function downloadBytes(filename, bytes, documentObject, urlApi, schedule) {
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  const objectUrl = urlApi.createObjectURL(blob);
  const link = documentObject.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.hidden = true;
  documentObject.body.append(link);
  link.click();
  link.remove();
  schedule(() => urlApi.revokeObjectURL(objectUrl), 0);
}

export function downloadVault(name, bytes, documentObject, urlApi, schedule = globalThis.setTimeout) {
  downloadBytes(`${name}.vault`, bytes, documentObject, urlApi, schedule);
}

export function downloadRecoveryKey(name, recoveryKey, documentObject, urlApi, options = {}) {
  const bytes = encodeRecoveryKeyFile(recoveryKey, options);
  try {
    downloadBytes(`${name}.recovery`, bytes, documentObject, urlApi, options.schedule ?? globalThis.setTimeout);
  } finally {
    (options.sodium ?? sodium).memzero(bytes);
  }
}

export function initializeVaultCreation(options) {
  const {
    createButton, dialog, form, nameInput, passwordInput, confirmationInput,
    closeButton, cancelButton, errorElement, operationStatus, translate,
    documentObject, urlApi, crypto = createVaultBytes, recoveryKeyFactory = createRecoveryKey,
    stepPanels, stepIndicators, nextNameButton, backPasswordButton,
    nextPasswordButton, nextRecoveryButton, backDownloadButton, backRecoveryButton, passwordLengthRule, passwordByteRule,
    passwordMatchRule, downloadRecoveryButton, recoverySavedCheckbox,
    createVaultSubmitButton, successPanel, successMessage, successAcknowledgement,
    successCloseButton,
  } = options;
  const sodiumApi = options.sodium ?? sodium;
  const supportsTextSecurity = options.supportsTextSecurity ?? (() => globalThis.CSS?.supports?.("-webkit-text-security", "disc") === true);

  let currentStep = 0;
  let recoveryKey;
  let recoveryDownloadStarted = false;
  let recoveryGenerationInProgress = false;
  let creationInProgress = false;
  let creationSucceeded = false;
  const clearError = () => { errorElement.hidden = true; errorElement.textContent = ""; };
  const setStep = (step) => {
    currentStep = step;
    stepPanels.forEach((panel, index) => { panel.hidden = index !== step; });
    stepIndicators.forEach((indicator, index) => {
      if (index === step) indicator.setAttribute("aria-current", "step");
      else indicator.removeAttribute("aria-current");
    });
    if (step === 0) nameInput.focus();
    if (step === 1) passwordInput.focus();
    if (step === 2) backDownloadButton.focus();
    if (step === 3) {
      createVaultSubmitButton.disabled = !(recoveryDownloadStarted && recoverySavedCheckbox.checked);
      backRecoveryButton.focus();
    }
  };
  const updatePasswordRules = () => {
    const lengthPassed = Array.from(passwordInput.value).length >= 16;
    const byteLengthPassed = new TextEncoder().encode(passwordInput.value).length <= MAX_PASSWORD_BYTES;
    const matchPassed = passwordInput.value.length > 0 && passwordInput.value === confirmationInput.value;
    passwordLengthRule.dataset.passed = String(lengthPassed);
    passwordByteRule.dataset.passed = String(byteLengthPassed);
    passwordMatchRule.dataset.passed = String(matchPassed);
    nextPasswordButton.disabled = !(lengthPassed && byteLengthPassed && matchPassed);
  };
  const resetFlow = () => {
    if (recoveryKey) sodiumApi.memzero(recoveryKey);
    recoveryKey = undefined;
    recoveryDownloadStarted = false;
    recoveryGenerationInProgress = false;
    creationInProgress = false;
    creationSucceeded = false;
    form.reset();
    nameInput.form?.reset();
    recoverySavedCheckbox.checked = false;
    successAcknowledgement.checked = false;
    successPanel.hidden = true;
    downloadRecoveryButton.disabled = false;
    downloadRecoveryButton.textContent = translate("downloadRecoveryKey");
    createVaultSubmitButton.disabled = true;
    closeButton.disabled = false;
    successCloseButton.disabled = true;
    cancelButton.disabled = false;
    clearError();
    updatePasswordRules();
    setStep(0);
  };
  const closeDialog = () => {
    if (recoveryGenerationInProgress || creationInProgress || (creationSucceeded && !successAcknowledgement.checked)) return;
    resetFlow();
    dialog.close();
  };

  createButton.addEventListener("click", () => {
    if (!supportsTextSecurity()) {
      passwordInput.type = "password";
      confirmationInput.type = "password";
    }
    resetFlow();
    dialog.showModal();
  });
  closeButton.addEventListener("click", closeDialog);
  cancelButton.addEventListener("click", closeDialog);
  successAcknowledgement.addEventListener("change", () => {
    closeButton.disabled = !successAcknowledgement.checked;
    successCloseButton.disabled = !successAcknowledgement.checked;
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (recoveryGenerationInProgress || creationInProgress || (creationSucceeded && !successAcknowledgement.checked)) return;
    closeDialog();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const primaryButton = [nextNameButton, nextPasswordButton, nextRecoveryButton, createVaultSubmitButton][currentStep];
    if (primaryButton && !primaryButton.disabled) primaryButton.click();
  });
  successCloseButton.addEventListener("click", closeDialog);
  nextNameButton.addEventListener("click", () => {
    clearError();
    try { normalizeVaultName(nameInput.value); setStep(1); updatePasswordRules(); }
    catch (error) { errorElement.textContent = translate(error.code); errorElement.hidden = false; errorElement.focus(); }
  });
  backPasswordButton.addEventListener("click", () => { clearError(); setStep(0); });
  passwordInput.addEventListener("input", updatePasswordRules);
  confirmationInput.addEventListener("input", updatePasswordRules);
  nextPasswordButton.addEventListener("click", () => {
    clearError();
    updatePasswordRules();
    if (!nextPasswordButton.disabled) setStep(2);
  });
  downloadRecoveryButton.addEventListener("click", async () => {
    clearError();
    if (recoveryDownloadStarted || recoveryGenerationInProgress) return;
    recoveryGenerationInProgress = true;
    downloadRecoveryButton.disabled = true;
    try {
      const name = normalizeVaultName(nameInput.value);
      recoveryKey = await recoveryKeyFactory({ sodium: sodiumApi });
      downloadRecoveryKey(name, recoveryKey, documentObject, urlApi, { sodium: sodiumApi });
      recoveryDownloadStarted = true;
      downloadRecoveryButton.disabled = true;
      downloadRecoveryButton.textContent = translate("recoveryDownloadStarted");
      nextRecoveryButton.disabled = !recoverySavedCheckbox.checked;
    } catch (error) {
      if (recoveryKey) sodiumApi.memzero(recoveryKey);
      recoveryKey = undefined;
      errorElement.textContent = error instanceof VaultInputError ? translate(error.code) : translate("createFailure");
      errorElement.hidden = false;
      errorElement.focus();
      downloadRecoveryButton.disabled = false;
    } finally {
      recoveryGenerationInProgress = false;
    }
  });
  recoverySavedCheckbox.addEventListener("change", () => {
    nextRecoveryButton.disabled = !(recoveryDownloadStarted && recoverySavedCheckbox.checked);
  });
  backDownloadButton.addEventListener("click", () => { clearError(); setStep(1); });
  nextRecoveryButton.addEventListener("click", () => {
    clearError();
    if (recoveryDownloadStarted && recoverySavedCheckbox.checked) setStep(3);
  });
  backRecoveryButton.addEventListener("click", () => { clearError(); setStep(2); });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (currentStep !== 3 || !recoveryDownloadStarted || !recoverySavedCheckbox.checked) return;
    clearError();
    let operation;
    try {
      const name = normalizeVaultName(nameInput.value);
      const password = validateMasterPassword(passwordInput.value);
      if (password !== confirmationInput.value) throw new VaultInputError("passwordMismatch");
      operation = operationStatus.begin(translate("createOperation"));
      creationInProgress = true;
      closeButton.disabled = true;
      cancelButton.disabled = true;
      createVaultSubmitButton.disabled = true;
      await new Promise((resolve) => setTimeout(resolve, 0));
      const bytes = await crypto(name, password, { recoveryKey, sodium: sodiumApi });
      downloadVault(name, bytes, documentObject, urlApi);
      successMessage.textContent = translate("createSuccess");
      successPanel.hidden = false;
      creationSucceeded = true;
      backPasswordButton.disabled = true;
      backDownloadButton.disabled = true;
      backRecoveryButton.disabled = true;
      closeButton.disabled = !successAcknowledgement.checked;
      successCloseButton.disabled = !successAcknowledgement.checked;
      cancelButton.disabled = true;
      operation.complete(translate("createSuccess"), { suppressSuccess: true });
      successAcknowledgement.focus?.();
    } catch (error) {
      const message = error instanceof VaultInputError ? translate(error.code) : translate("createFailure");
      errorElement.textContent = message;
      errorElement.hidden = false;
      errorElement.focus();
      operation?.fail(message);
      createVaultSubmitButton.disabled = !(recoveryDownloadStarted && recoverySavedCheckbox.checked);
    } finally {
      creationInProgress = false;
      if (!creationSucceeded) {
        closeButton.disabled = false;
        cancelButton.disabled = false;
      }
      passwordInput.value = "";
      confirmationInput.value = "";
      updatePasswordRules();
      if (recoveryKey && creationSucceeded) {
        sodiumApi.memzero(recoveryKey);
        recoveryKey = undefined;
      }
    }
  });
}
