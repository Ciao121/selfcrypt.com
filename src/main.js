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
);
const operationStatus = createVaultOperationStatus(statusElement, localization.translate);

window.selfcryptVaultOperations = operationStatus;
initializeThemePreference(themeSwitch, document.documentElement, window.localStorage);
document.querySelector("#current-crypto-version").textContent = LATEST_CRYPTO_PROFILE.version;
document.querySelector("#dialog-crypto-version").textContent = LATEST_CRYPTO_PROFILE.version;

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
});
