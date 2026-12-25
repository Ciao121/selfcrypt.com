import { encryptVaultPayload, downloadVault } from "./vault-creation.js";
import { createStorageArea, endpointFingerprint, testStorageArea, updateStorageAreaEnabled } from "./storage-area.js";

export function initializeStorageManager({
  payload, root, dialogRoot, translate, documentObject = document, urlApi = URL, fetch = globalThis.fetch,
  crypto = globalThis.crypto, operationStatus, test = testStorageArea, encrypt = encryptVaultPayload,
  download = downloadVault, autoSave = null, saveStatusElement = null, now = () => new Date(),
}) {
  let activeTab = "storage";
  const tabs = [...root.querySelectorAll("[data-workspace-tab]")];
  const panels = [...root.querySelectorAll("[data-workspace-panel]")];
  const list = root.querySelector("#storage-area-list");
  const dialog = dialogRoot.querySelector("#storage-area-dialog");
  const form = dialogRoot.querySelector("#storage-area-form");
  const openButton = root.querySelector("#add-storage-area");
  const testButton = dialogRoot.querySelector("#test-storage-area");
  const saveButton = dialogRoot.querySelector("#save-storage-area");
  const closeButton = dialogRoot.querySelector("#close-storage-area");
  const error = dialogRoot.querySelector("#storage-area-error");
  const retrySaveButton = root.querySelector("#retry-vault-save");
  const testResults = dialogRoot.querySelector("#storage-area-test-results");
  const inputs = Object.fromEntries(["name", "bucket", "endpoint", "region", "accessKeyId", "secretAccessKey"].map((key) => [key, form.elements.namedItem(key)]));
  let testedFingerprint = "";
  let endpointEditRevision = 0;
  let running = false;
  let pendingArea = null;
  const connection = new Map();
  let saveQueue = Promise.resolve();
  payload.vault.storageAreas ??= [];

  function configFromInputs() {
    const config = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value]));
    for (const key of ["name", "bucket", "endpoint", "region", "accessKeyId"]) config[key] = config[key].trim();
    return config;
  }
  function validConfig(config) {
    try {
      const endpoint = new URL(config.endpoint);
      return Boolean(config.name.trim() && config.bucket.trim() && config.region.trim() && config.accessKeyId.trim() && config.secretAccessKey && endpoint.protocol === "https:" && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash);
    }
    catch { return false; }
  }
  function showTabs() {
    for (const tab of tabs) {
      const selected = tab.dataset.workspaceTab === activeTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.dataset.workspacePanel !== activeTab;
  }
  function renderSteps(container, steps, cleanup = []) {
    container.replaceChildren();
    for (const step of [...steps, ...cleanup]) {
      const item = documentObject.createElement("li");
      item.dataset.state = step.state;
      const name = documentObject.createElement("span");
      name.className = "storage-test-step-name";
      name.textContent = translate(step.key);
      const state = documentObject.createElement("span");
      state.className = "storage-test-step-state";
      const stateKey = step.state === "RUNNING" ? "storageStepRunning" : step.state === "pending" ? "storageStepPending" : step.state === "PASS" ? "storageStepPassed" : step.state === "FAIL" ? "storageStepFailed" : "storageStepPending";
      state.textContent = translate(stateKey);
      item.append(name, state);
      if (step.details) {
        const details = documentObject.createElement("span");
        details.className = "storage-test-step-details";
        details.textContent = step.details === "corsBlocked" ? translate("storageCorsBlocked") : step.details;
        item.append(details);
      }
      container.append(item);
    }
  }
  function setDialogResult(report, testedRevision) {
    renderSteps(testResults, report.steps, report.cleanup.map((item) => ({ key: item.key, ...item })));
    const configStillMatches = endpointEditRevision === testedRevision;
    const passed = report.passed && configStillMatches;
    testResults.dataset.passed = String(passed);
    testedFingerprint = passed ? endpointFingerprint(configFromInputs()) : "";
    saveButton.disabled = running || !passed;
    testButton.textContent = translate(passed ? "testConnection" : "retryStorageTest");
    error.hidden = passed;
    error.textContent = passed ? "" : translate(report.passed ? "storageTestRequiredAgain" : "storageTestFailed");
  }
  function renderArea(area) {
    const card = documentObject.createElement("article");
    card.className = "storage-area-card";
    const heading = documentObject.createElement("h3");
    heading.textContent = area.name;
    const details = documentObject.createElement("p");
    details.textContent = `${area.bucket || translate("storageBucketMissing")} · ${area.endpoint} · ${area.region}`;
    const preference = documentObject.createElement("span");
    preference.dataset.state = area.enabled ? "enabled" : "disabled";
    preference.textContent = translate(area.enabled ? "storageEnabled" : "storageDisabled");
    const status = documentObject.createElement("p");
    status.dataset.connection = area.id;
    status.textContent = translate(connection.get(area.id) ? "storageConnectionPassed" : "storageConnectionChecking");
    const toggle = documentObject.createElement("button");
    toggle.type = "button";
    toggle.textContent = translate(area.enabled ? "disableStorageArea" : "enableStorageArea");
    toggle.addEventListener("click", async () => {
      area = updateStorageAreaEnabled(area, !area.enabled);
      payload.vault.storageAreas = payload.vault.storageAreas.map((saved) => saved.id === area.id ? area : saved);
      try {
        await persist();
        render();
      } catch {
        render();
      }
    });
    const retry = documentObject.createElement("button");
    retry.type = "button";
    retry.textContent = translate("retryStorageTest");
    retry.addEventListener("click", () => runSavedArea(area, status));
    const steps = documentObject.createElement("ol");
    steps.dataset.storageSteps = area.id;
    renderSteps(steps, connection.get(area.id)?.steps ?? []);
    card.append(heading, details, preference, status, toggle, retry, steps);
    return card;
  }
  function render() {
    list.replaceChildren(...payload.vault.storageAreas.map(renderArea));
    showTabs();
  }
  async function persist() {
    const save = async () => {
      const operation = operationStatus?.begin(translate("storageSaveOperation"));
      payload.vault.updatedAt = now().toISOString();
      let bytes;
      if (saveStatusElement) {
        saveStatusElement.textContent = translate("vaultSaving");
        saveStatusElement.dataset.state = "warning";
        saveStatusElement.hidden = false;
      }
      try {
        bytes = await encrypt(payload);
        if (autoSave) await autoSave(bytes);
        else download(payload.vault.name, bytes, documentObject, urlApi);
        operation?.complete();
        if (saveStatusElement) {
          saveStatusElement.textContent = translate("vaultSaved");
          saveStatusElement.dataset.state = "success";
        }
        if (retrySaveButton) retrySaveButton.hidden = true;
        if (pendingArea) {
          pendingArea = null;
          dialog.close();
        }
      } catch (failure) {
        operation?.fail();
        if (saveStatusElement) {
          saveStatusElement.textContent = translate("vaultSaveFailed");
          saveStatusElement.dataset.state = "error";
        }
        if (retrySaveButton) retrySaveButton.hidden = false;
        throw failure;
      } finally { bytes?.fill(0); }
    };
    const result = saveQueue.then(save, save);
    saveQueue = result.catch(() => {});
    return result;
  }
  async function runTest(config, onStep) {
    running = true;
    testButton.disabled = true;
    saveButton.disabled = true;
    const operation = operationStatus?.begin(translate("storageTestOperation"));
    try {
      const report = await test(config, { fetch, crypto, now, onStep });
      operation?.complete(translate("operationSuccess"), { suppressSuccess: true });
      running = false;
      testButton.disabled = false;
      return report;
    } catch (failure) {
      operation?.fail(translate("storageTestFailed"));
      running = false;
      testButton.disabled = false;
      throw failure;
    }
  }
  async function runSavedArea(area, status) {
    if (status) status.textContent = translate("storageConnectionChecking");
    const operation = operationStatus?.begin(translate("storageTestOperation"));
    const steps = [];
    const stepsElement = root.querySelector(`[data-storage-steps="${area.id}"]`);
    const onStep = (step) => {
      const index = steps.findIndex((previous) => previous.key === step.key);
      if (index < 0) steps.push(step);
      else steps[index] = step;
      renderSteps(stepsElement, steps);
    };
    try {
      const report = await test(area, { fetch, crypto, now, onStep });
      operation?.complete(translate("operationSuccess"), { suppressSuccess: true });
      connection.set(area.id, report);
      if (status) status.textContent = translate(report.passed ? "storageConnectionPassed" : "storageConnectionFailed");
      renderSteps(stepsElement, report.steps, report.cleanup.map((item) => ({ key: item.key, ...item })));
    } catch (failure) {
      operation?.fail(translate("storageTestFailed"));
      throw failure;
    }
  }
  function resetDialog() {
    form.reset();
    pendingArea = null;
    testedFingerprint = "";
    error.hidden = true;
    error.textContent = "";
    testResults.replaceChildren();
    testResults.dataset.passed = "false";
    saveButton.disabled = true;
    testButton.textContent = translate("testConnection");
  }
  for (const tab of tabs) tab.addEventListener("click", () => { activeTab = tab.dataset.workspaceTab; showTabs(); });
  openButton.addEventListener("click", () => { resetDialog(); dialog.showModal(); inputs.name.focus(); });
  dialog.addEventListener("close", resetDialog);
  closeButton.addEventListener("click", () => { if (!running) dialog.close(); });
  form.addEventListener("input", (event) => {
    if (event.target.name !== "name") endpointEditRevision += 1;
    if (event.target.name !== "name" && testedFingerprint && endpointFingerprint(configFromInputs()) !== testedFingerprint) {
      testedFingerprint = "";
      saveButton.disabled = true;
      testResults.dataset.passed = "false";
      error.hidden = false;
      error.textContent = translate("storageTestRequiredAgain");
    }
  });
  testButton.addEventListener("click", async () => {
    const config = configFromInputs();
    if (!validConfig(config)) {
      error.textContent = translate("storageFieldsRequired");
      error.hidden = false;
      return;
    }
    testResults.replaceChildren();
    const progress = [];
    const testedRevision = endpointEditRevision;
    const report = await runTest(config, (step) => {
      const index = progress.findIndex((previous) => previous.key === step.key);
      if (index < 0) progress.push(step);
      else progress[index] = step;
      renderSteps(testResults, progress);
    });
    setDialogResult(report, testedRevision);
  });
  saveButton.addEventListener("click", async () => {
    const config = configFromInputs();
    if (!validConfig(config) || !testedFingerprint || endpointFingerprint(config) !== testedFingerprint || testResults.dataset.passed !== "true") {
      error.textContent = translate("storageTestRequiredAgain");
      error.hidden = false;
      return;
    }
    const area = pendingArea ?? createStorageArea(config, crypto.randomUUID());
    if (!pendingArea) {
      pendingArea = area;
      payload.vault.storageAreas.push(area);
    }
    try {
      await persist();
      connection.set(area.id, { passed: true, steps: [] });
      render();
    } catch (failure) {
      saveButton.disabled = true;
      error.textContent = `${translate("storageSaveFailed")}: ${failure?.message ?? ""}`;
      error.hidden = false;
      render();
    }
  });
  retrySaveButton?.addEventListener("click", async () => {
    try { await persist(); } catch { /* The in-memory changes remain available for another retry. */ }
  });
  render();
  return {
    async checkSavedAreas() {
      for (const area of [...payload.vault.storageAreas]) {
        const status = root.querySelector(`[data-connection="${area.id}"]`);
        if (!area.bucket) {
          const legacy = { passed: false, steps: [{ key: "storageBucketMissing", state: "FAIL" }], cleanup: [] };
          connection.set(area.id, legacy);
          if (status) status.textContent = translate("storageBucketMissing");
          renderSteps(root.querySelector(`[data-storage-steps="${area.id}"]`), legacy.steps);
          continue;
        }
        try { await runSavedArea(area, status); }
        catch { connection.set(area.id, { passed: false, steps: [] }); if (status) status.textContent = translate("storageConnectionFailed"); }
      }
    },
    getActiveTab() { return activeTab; },
    getConnectionState(id) { return connection.get(id); },
  };
}
