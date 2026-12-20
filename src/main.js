import { createVaultOperationStatus } from "./vault-operation-status.js";

const statusElement = document.querySelector("#vault-operation-status");

window.selfcryptVaultOperations = createVaultOperationStatus(statusElement);
