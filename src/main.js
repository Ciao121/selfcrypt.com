import { createVaultOperationStatus } from "./vault-operation-status.js";
import { initializeThemePreference } from "./theme-preference.js";

const statusElement = document.querySelector("#vault-operation-status");
const themeSelector = document.querySelector("#theme-selector");

window.selfcryptVaultOperations = createVaultOperationStatus(statusElement);
initializeThemePreference(themeSelector, document.documentElement, window.localStorage);
