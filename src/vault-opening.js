import { decryptVaultBytes } from "./vault-creation.js";

const FILE_STEP = 0;
const PASSWORD_STEP = 1;

export function initializeVaultOpening({
  openButton,
  dialog,
  form,
  fileInput,
  chooseFileButton,
  selectedFileElement,
  nextFileButton,
  backFileButton,
  passwordInput,
  recoveryFileInput,
  openWithRecoveryButton,
  closeButton,
  cancelButton,
  submitButton,
  errorElement,
  progressElement,
  stepPanels,
  stepIndicators,
  translate,
  onVaultOpened,
  decrypt = decryptVaultBytes,
}) {
  let selectedFile = null;
  let isOpening = false;

  function showStep(step) {
    stepPanels.forEach((panel, index) => {
      panel.hidden = index !== step;
    });
    stepIndicators.forEach((indicator, index) => {
      if (index === step) indicator.setAttribute("aria-current", "step");
      else indicator.removeAttribute("aria-current");
    });
  }

  function clearError() {
    errorElement.hidden = true;
    errorElement.textContent = "";
  }

  function showError(key) {
    errorElement.textContent = translate(key);
    errorElement.hidden = false;
    errorElement.focus();
  }

  function reset() {
    selectedFile = null;
    isOpening = false;
    fileInput.value = "";
    passwordInput.value = "";
    selectedFileElement.textContent = "";
    selectedFileElement.hidden = true;
    nextFileButton.disabled = true;
    submitButton.disabled = false;
    closeButton.disabled = false;
    cancelButton.disabled = false;
    form.removeAttribute("aria-busy");
    progressElement.hidden = true;
    progressElement.textContent = "";
    clearError();
    showStep(FILE_STEP);
  }

  function closeDialog() {
    if (isOpening) return;
    dialog.close();
  }

  openButton.addEventListener("click", () => {
    reset();
    dialog.showModal();
    chooseFileButton.focus();
  });

  chooseFileButton.addEventListener("click", () => {
    if (!isOpening) fileInput.click();
  });

  openWithRecoveryButton.addEventListener("click", () => {
    if (!isOpening) recoveryFileInput.click();
  });

  recoveryFileInput.addEventListener("change", async () => {
    const recoveryFile = recoveryFileInput.files?.[0];
    recoveryFileInput.value = "";
    if (!recoveryFile || !selectedFile || isOpening) return;
    let vaultBytes;
    let recoveryBytes;
    isOpening = true;
    clearError();
    progressElement.textContent = translate("openingVault");
    progressElement.hidden = false;
    form.setAttribute("aria-busy", "true");
    closeButton.disabled = true;
    cancelButton.disabled = true;
    try {
      vaultBytes = new Uint8Array(await selectedFile.arrayBuffer());
      recoveryBytes = new Uint8Array(await recoveryFile.arrayBuffer());
      const payload = await decrypt(vaultBytes, "", { recoveryKeyFile: recoveryBytes });
      onVaultOpened(payload);
      dialog.close();
    } catch (error) {
      showError(error?.code === "vaultInvalid" ? "vaultInvalid" : error?.code === "recoveryKeyInvalid" ? "recoveryKeyInvalid" : "recoveryUnlockFailed");
    } finally {
      vaultBytes?.fill(0);
      recoveryBytes?.fill(0);
      isOpening = false;
      closeButton.disabled = false;
      cancelButton.disabled = false;
      form.removeAttribute("aria-busy");
      progressElement.hidden = true;
    }
  });

  fileInput.addEventListener("change", () => {
    selectedFile = fileInput.files?.[0] ?? null;
    clearError();
    if (selectedFile) {
      selectedFileElement.textContent = selectedFile.name;
      selectedFileElement.hidden = false;
      nextFileButton.disabled = false;
    } else {
      selectedFileElement.textContent = "";
      selectedFileElement.hidden = true;
      nextFileButton.disabled = true;
    }
  });

  nextFileButton.addEventListener("click", () => {
    if (!selectedFile) {
      showError("selectVaultFile");
      return;
    }
    clearError();
    showStep(PASSWORD_STEP);
    passwordInput.focus();
  });

  backFileButton.addEventListener("click", () => {
    clearError();
    showStep(FILE_STEP);
    chooseFileButton.focus();
  });

  passwordInput.addEventListener("input", clearError);

  closeButton.addEventListener("click", closeDialog);
  cancelButton.addEventListener("click", closeDialog);
  dialog.addEventListener("close", reset);
  dialog.addEventListener("cancel", (event) => {
    if (isOpening) event.preventDefault();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isOpening) return;
    if (!selectedFile) {
      showError("selectVaultFile");
      showStep(FILE_STEP);
      return;
    }

    isOpening = true;
    clearError();
    progressElement.textContent = translate("openingVault");
    progressElement.hidden = false;
    form.setAttribute("aria-busy", "true");
    submitButton.disabled = true;
    closeButton.disabled = true;
    cancelButton.disabled = true;
    let fileBytes;
    let payload;

    try {
      fileBytes = new Uint8Array(await selectedFile.arrayBuffer());
      payload = await decrypt(fileBytes, passwordInput.value);
    } catch (error) {
      if (!fileBytes) {
        showError("openFailure");
      } else {
        const supportedErrors = new Set(["vaultInvalid", "passwordShort", "passwordLong"]);
        showError(supportedErrors.has(error?.code) ? error.code : "passwordIncorrect");
      }
    } finally {
      fileBytes?.fill(0);
      passwordInput.value = "";
      isOpening = false;
      submitButton.disabled = false;
      closeButton.disabled = false;
      cancelButton.disabled = false;
      form.removeAttribute("aria-busy");
      progressElement.hidden = true;
      progressElement.textContent = "";
    }

    if (payload) {
      onVaultOpened(payload);
      dialog.close();
    }
  });
}
