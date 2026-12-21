import { createVaultOperationStatus } from "./vault-operation-status.js";
import { initializeThemePreference } from "./theme-preference.js";
import { initializeLocalization } from "./localization.js";
import { LATEST_CRYPTO_PROFILE } from "./crypto-profile.js";
import { initializeVaultCreation } from "./vault-creation.js";

const statusElement = document.querySelector("#vault-operation-status");
const themeSwitch = document.querySelector("#theme-switch");
const languageControl = document.querySelector("#language-select");
const localization = initializeLocalization(
  languageControl,
  document.documentElement,
  window.localStorage,
  document,
  window.navigator.language,
);
const operationStatus = createVaultOperationStatus(statusElement, localization.translate);

window.selfcryptVaultOperations = operationStatus;
initializeThemePreference(themeSwitch, document.documentElement, window.localStorage);
document.querySelector("#current-crypto-version").textContent = LATEST_CRYPTO_PROFILE.version;

initializeVaultCreation({
  createButton: document.querySelector("#create-vault-button"),
  dialog: document.querySelector("#create-vault-dialog"),
  form: document.querySelector("#create-vault-form"),
  nameInput: document.querySelector("#vault-name"),
  passwordInput: document.querySelector("#master-password"),
  confirmationInput: document.querySelector("#confirm-master-password"),
  closeButton: document.querySelector("#close-vault-dialog"),
  cancelButton: document.querySelector("#cancel-vault-create"),
  errorElement: document.querySelector("#create-vault-error"),
  operationStatus,
  translate: localization.translate,
  documentObject: document,
  urlApi: window.URL,
  stepPanels: [...document.querySelectorAll("[data-step-panel]")],
  stepIndicators: [...document.querySelectorAll("[data-step-indicator]")],
  nextNameButton: document.querySelector("#next-vault-name"),
  backPasswordButton: document.querySelector("#back-to-vault-name"),
  nextPasswordButton: document.querySelector("#next-vault-password"),
  backDownloadButton: document.querySelector("#back-to-vault-password"),
  passwordLengthRule: document.querySelector("#password-length-rule"),
  passwordByteRule: document.querySelector("#password-byte-rule"),
  passwordMatchRule: document.querySelector("#password-match-rule"),
  downloadNameElement: document.querySelector("#download-vault-name"),
  downloadRecoveryNameElement: document.querySelector("#download-recovery-name"),
  downloadRecoveryButton: document.querySelector("#download-recovery-key"),
  recoverySavedCheckbox: document.querySelector("#recovery-key-saved"),
  createVaultSubmitButton: document.querySelector("#create-vault-submit"),
  successPanel: document.querySelector("#vault-created-success"),
  successMessage: document.querySelector("#vault-created-message"),
  successAcknowledgement: document.querySelector("#vault-created-acknowledgement"),
  successCloseButton: document.querySelector("#close-created-vault"),
});
