import { createVaultOperationStatus } from "./vault-operation-status.js";
import { initializeThemePreference } from "./theme-preference.js";

const statusElement = document.querySelector("#vault-operation-status");
const themeSwitch = document.querySelector("#theme-switch");

window.selfcryptVaultOperations = createVaultOperationStatus(statusElement);
initializeThemePreference(themeSwitch, document.documentElement, window.localStorage);
