import { createVaultOperationStatus } from "./vault-operation-status.js";
import { initializeThemePreference } from "./theme-preference.js";
import { initializeLocalization } from "./localization.js";
import { LATEST_CRYPTO_PROFILE } from "./crypto-profile.js";
import { initializeVaultCreation } from "./vault-creation.js";
import { initializeVaultOpening } from "./vault-opening.js";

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
  nameInput: document.querySelector("#vault-title"),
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
  nextRecoveryButton: document.querySelector("#next-vault-recovery"),
  backDownloadButton: document.querySelector("#back-to-vault-password"),
  backRecoveryButton: document.querySelector("#back-to-vault-recovery"),
  passwordLengthRule: document.querySelector("#password-length-rule"),
  passwordByteRule: document.querySelector("#password-byte-rule"),
  passwordMatchRule: document.querySelector("#password-match-rule"),
  downloadRecoveryButton: document.querySelector("#download-recovery-key"),
  recoverySavedCheckbox: document.querySelector("#recovery-key-saved"),
  createVaultSubmitButton: document.querySelector("#create-vault-submit"),
  successPanel: document.querySelector("#vault-created-success"),
  successMessage: document.querySelector("#vault-created-message"),
  successAcknowledgement: document.querySelector("#vault-created-acknowledgement"),
  successCloseButton: document.querySelector("#close-created-vault"),
});

export function showVaultWorkspace(payload) {
  const landingView = document.querySelector("#landing-view");
  const workspace = document.querySelector("#vault-workspace");
  const name = document.querySelector("#vault-workspace-heading");
  name.textContent = payload.vault.name;
  landingView.hidden = true;
  workspace.hidden = false;
  name.focus();
}

initializeVaultOpening({
  openButton: document.querySelector("#open-vault-button"),
  dialog: document.querySelector("#open-vault-dialog"),
  form: document.querySelector("#open-vault-form"),
  fileInput: document.querySelector("#open-vault-file-input"),
  chooseFileButton: document.querySelector("#choose-vault-file"),
  selectedFileElement: document.querySelector("#selected-vault-file"),
  nextFileButton: document.querySelector("#next-open-vault"),
  backFileButton: document.querySelector("#back-open-vault"),
  passwordInput: document.querySelector("#open-vault-password"),
  recoveryFileInput: document.querySelector("#open-vault-recovery-file"),
  openWithRecoveryButton: document.querySelector("#open-vault-with-recovery"),
  closeButton: document.querySelector("#close-open-vault"),
  cancelButton: document.querySelector("#cancel-open-vault"),
  submitButton: document.querySelector("#submit-open-vault"),
  errorElement: document.querySelector("#open-vault-error"),
  progressElement: document.querySelector("#open-vault-progress"),
  stepPanels: [...document.querySelectorAll("[data-open-step-panel]")],
  stepIndicators: [...document.querySelectorAll("[data-open-step-indicator]")],
  translate: localization.translate,
  onVaultOpened: showVaultWorkspace,
});
