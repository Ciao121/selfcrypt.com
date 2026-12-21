import sodium from "../vendor/libsodium-wrappers.mjs";
import { LATEST_CRYPTO_PROFILE } from "./crypto-profile.js";

const HEADER_BYTES = 144;
const MAGIC = new TextEncoder().encode("SELFCRPT");
export const VAULT_FORMAT_VERSION = 1;
const SALT_BYTES = 16;
const NONCE_BYTES = 24;
const MASTER_KEY_BYTES = 32;
const AUTH_TAG_BYTES = 16;
const MAX_PASSWORD_BYTES = 1024;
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
  if (name.length === 0) {
    throw new VaultInputError("nameEmpty");
  }
  if (
    Array.from(name).length > 100 ||
    INVALID_NAME_CHARACTERS.test(name) ||
    name === "." ||
    name === ".." ||
    name.startsWith(".") ||
    name.endsWith(".") ||
    name.toLowerCase().endsWith(".vault") ||
    RESERVED_NAME.test(name)
  ) {
    throw new VaultInputError("nameInvalid");
  }
  return name;
}

export function validateMasterPassword(value) {
  const password = String(value);
  if (Array.from(password).length < 16) {
    throw new VaultInputError("passwordShort");
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    throw new VaultInputError("passwordLong");
  }
  return password;
}

function buildPrefix(salt) {
  const prefix = new Uint8Array(40);
  const view = new DataView(prefix.buffer);
  prefix.set(MAGIC, 0);
  view.setUint16(8, VAULT_FORMAT_VERSION, false);
  view.setUint16(10, LATEST_CRYPTO_PROFILE.id, false);
  view.setUint32(12, LATEST_CRYPTO_PROFILE.opslimit, false);
  view.setBigUint64(16, BigInt(LATEST_CRYPTO_PROFILE.memlimit), false);
  prefix.set(salt, 24);
  return prefix;
}

function buildHeader(prefix, wrapNonce, wrappedMasterKey, payloadNonce, encryptedPayloadLength) {
  const header = new Uint8Array(HEADER_BYTES);
  header.set(prefix, 0);
  header.set(wrapNonce, 40);
  header.set(wrappedMasterKey, 64);
  header.set(payloadNonce, 112);
  new DataView(header.buffer).setBigUint64(136, BigInt(encryptedPayloadLength), false);
  return header;
}

function createPayload(name, now, sodiumApi) {
  const timestamp = now.toISOString();
  const vaultId = sodiumApi.to_base64(
    sodiumApi.randombytes_buf(16),
    sodiumApi.base64_variants.URLSAFE_NO_PADDING,
  );
  return {
    schemaVersion: 1,
    vault: {
      id: vaultId,
      name,
      createdAt: timestamp,
      updatedAt: timestamp,
      settings: {},
      files: [],
    },
  };
}

export async function createVaultBytes(nameValue, passwordValue, options = {}) {
  const name = normalizeVaultName(nameValue);
  const password = validateMasterPassword(passwordValue);
  const sodiumApi = options.sodium ?? sodium;
  await sodiumApi.ready;
  const salt = sodiumApi.randombytes_buf(SALT_BYTES);
  const wrapNonce = sodiumApi.randombytes_buf(NONCE_BYTES);
  const payloadNonce = sodiumApi.randombytes_buf(NONCE_BYTES);
  const masterKey = sodiumApi.randombytes_buf(MASTER_KEY_BYTES);
  let wrappingKey;

  try {
    const passwordBytes = sodiumApi.from_string(password);
    try {
      wrappingKey = sodiumApi.crypto_pwhash(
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

    const prefix = buildPrefix(salt);
    const wrappedMasterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(
      masterKey,
      prefix,
      null,
      wrapNonce,
      wrappingKey,
    );
    const payload = new TextEncoder().encode(
      JSON.stringify(createPayload(name, options.now ?? new Date(), sodiumApi)),
    );
    const encryptedPayloadLength = payload.length + AUTH_TAG_BYTES;
    const header = buildHeader(
      prefix,
      wrapNonce,
      wrappedMasterKey,
      payloadNonce,
      encryptedPayloadLength,
    );
    const encryptedPayload = sodiumApi.crypto_aead_xchacha20poly1305_ietf_encrypt(
      payload,
      header,
      null,
      payloadNonce,
      masterKey,
    );
    const output = new Uint8Array(HEADER_BYTES + encryptedPayload.length);
    output.set(header, 0);
    output.set(encryptedPayload, HEADER_BYTES);
    sodiumApi.memzero(payload);
    return output;
  } finally {
    if (wrappingKey) {
      sodiumApi.memzero(wrappingKey);
    }
    sodiumApi.memzero(masterKey);
  }
}

export async function decryptVaultBytes(fileBytes, passwordValue, options = {}) {
  if (!(fileBytes instanceof Uint8Array) || fileBytes.length < HEADER_BYTES) {
    throw new VaultInputError("vaultInvalid");
  }
  const header = fileBytes.slice(0, HEADER_BYTES);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const magicMatches = MAGIC.every((byte, index) => header[index] === byte);
  if (
    !magicMatches ||
    view.getUint16(8, false) !== VAULT_FORMAT_VERSION ||
    view.getUint16(10, false) !== LATEST_CRYPTO_PROFILE.id ||
    view.getUint32(12, false) !== LATEST_CRYPTO_PROFILE.opslimit ||
    view.getBigUint64(16, false) !== BigInt(LATEST_CRYPTO_PROFILE.memlimit) ||
    view.getBigUint64(136, false) !== BigInt(fileBytes.length - HEADER_BYTES)
  ) {
    throw new VaultInputError("vaultInvalid");
  }

  const password = validateMasterPassword(passwordValue);
  const sodiumApi = options.sodium ?? sodium;
  await sodiumApi.ready;
  const salt = header.slice(24, 40);
  const wrapNonce = header.slice(40, 64);
  const wrappedMasterKey = header.slice(64, 112);
  const payloadNonce = header.slice(112, 136);
  const encryptedPayload = fileBytes.slice(HEADER_BYTES);
  const prefix = header.slice(0, 40);
  let wrappingKey;
  let masterKey;

  try {
    const passwordBytes = sodiumApi.from_string(password);
    try {
      wrappingKey = sodiumApi.crypto_pwhash(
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

    try {
      masterKey = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        wrappedMasterKey,
        prefix,
        wrapNonce,
        wrappingKey,
      );
      const payloadBytes = sodiumApi.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        encryptedPayload,
        header,
        payloadNonce,
        masterKey,
      );
      let payload;
      try {
        payload = JSON.parse(new TextDecoder().decode(payloadBytes));
      } finally {
        sodiumApi.memzero(payloadBytes);
      }
      if (payload?.schemaVersion !== 1 || typeof payload.vault?.id !== "string") {
        throw new VaultInputError("vaultInvalid");
      }
      return payload;
    } catch (error) {
      if (error instanceof VaultInputError) {
        throw error;
      }
      throw new VaultInputError("vaultUnlockFailed");
    }
  } finally {
    if (wrappingKey) {
      sodiumApi.memzero(wrappingKey);
    }
    if (masterKey) {
      sodiumApi.memzero(masterKey);
    }
  }
}

export function downloadVault(name, bytes, documentObject, urlApi, schedule = globalThis.setTimeout) {
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  const objectUrl = urlApi.createObjectURL(blob);
  const link = documentObject.createElement("a");
  link.href = objectUrl;
  link.download = `${name}.vault`;
  link.hidden = true;
  documentObject.body.append(link);
  link.click();
  link.remove();
  schedule(() => urlApi.revokeObjectURL(objectUrl), 0);
}

export function initializeVaultCreation(options) {
  const {
    createButton, dialog, form, nameInput, passwordInput, confirmationInput,
    closeButton, cancelButton, errorElement, operationStatus, translate,
    documentObject, urlApi, crypto = createVaultBytes,
    stepPanels, stepIndicators, nextNameButton, backPasswordButton,
    nextPasswordButton, backDownloadButton, passwordLengthRule, passwordByteRule,
    passwordMatchRule, downloadNameElement,
  } = options;

  let currentStep = 0;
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
    if (step === 2) {
      downloadNameElement.textContent = normalizeVaultName(nameInput.value) + ".vault";
      backDownloadButton.focus();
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

  createButton.addEventListener("click", () => {
    clearError();
    form.reset();
    updatePasswordRules();
    setStep(0);
    dialog.showModal();
  });
  const closeDialog = () => {
    form.reset();
    updatePasswordRules();
    setStep(0);
    dialog.close();
  };
  closeButton.addEventListener("click", closeDialog);
  cancelButton.addEventListener("click", closeDialog);
  nextNameButton.addEventListener("click", () => {
    clearError();
    try { normalizeVaultName(nameInput.value); setStep(1); updatePasswordRules(); }
    catch (error) {
      errorElement.textContent = translate(error.code);
      errorElement.hidden = false;
      errorElement.focus();
    }
  });
  backPasswordButton.addEventListener("click", () => { clearError(); setStep(0); });
  backDownloadButton.addEventListener("click", () => { clearError(); setStep(1); });
  passwordInput.addEventListener("input", updatePasswordRules);
  confirmationInput.addEventListener("input", updatePasswordRules);
  nextPasswordButton.addEventListener("click", () => {
    clearError();
    updatePasswordRules();
    if (!nextPasswordButton.disabled) setStep(2);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (currentStep !== 2) return;
    clearError();
    let operation;
    try {
      const name = normalizeVaultName(nameInput.value);
      const password = validateMasterPassword(passwordInput.value);
      if (password !== confirmationInput.value) throw new VaultInputError("passwordMismatch");
      operation = operationStatus.begin(translate("createOperation"));
      form.querySelector("[type=submit]").disabled = true;
      await new Promise((resolve) => setTimeout(resolve, 0));
      const bytes = await crypto(name, password);
      downloadVault(name, bytes, documentObject, urlApi);
      operation.complete(translate("createSuccess"));
      dialog.close();
      form.reset();
      updatePasswordRules();
      setStep(0);
    } catch (error) {
      const message = error instanceof VaultInputError ? translate(error.code) : translate("createFailure");
      errorElement.textContent = message;
      errorElement.hidden = false;
      errorElement.focus();
      operation?.fail(message);
    } finally {
      form.querySelector("[type=submit]").disabled = false;
      passwordInput.value = "";
      confirmationInput.value = "";
      updatePasswordRules();
    }
  });
}
