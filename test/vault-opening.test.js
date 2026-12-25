import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeVaultOpening } from "../src/vault-opening.js";

function makeTarget(properties = {}) {
  return {
    listeners: {},
    attributes: {},
    focusCount: 0,
    addEventListener(name, listener) { this.listeners[name] = listener; },
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; },
    focus() { this.focusCount += 1; },
    ...properties,
  };
}

function makeUi(options = {}) {
  const stepPanels = [makeTarget({ hidden: false }), makeTarget({ hidden: true })];
  const stepIndicators = [makeTarget(), makeTarget()];
  const dialog = makeTarget({
    showCount: 0,
    closeCount: 0,
    showModal() { this.showCount += 1; },
    close() {
      this.closeCount += 1;
      this.listeners.close?.();
    },
  });
  const fileInput = makeTarget({ value: "", files: [], clickCount: 0, click() { this.clickCount += 1; } });
  const ui = {
    openButton: makeTarget(),
    dialog,
    form: makeTarget(),
    fileInput,
    chooseFileButton: makeTarget(),
    selectedFileElement: makeTarget({ hidden: true, textContent: "" }),
    nextFileButton: makeTarget({ disabled: true }),
    backFileButton: makeTarget(),
    passwordInput: makeTarget({ value: "" }),
    recoveryFileInput: makeTarget({ value: "", files: [], click() { this.clickCount = (this.clickCount ?? 0) + 1; } }),
    openWithRecoveryButton: makeTarget(),
    closeButton: makeTarget({ disabled: false }),
    cancelButton: makeTarget({ disabled: false }),
    submitButton: makeTarget({ disabled: false }),
    errorElement: makeTarget({ hidden: true, textContent: "" }),
    progressElement: makeTarget({ hidden: true, textContent: "" }),
    stepPanels,
    stepIndicators,
    opened: [],
  };
  initializeVaultOpening({
    ...ui,
    translate: (key) => `message:${key}`,
    onVaultOpened(payload) { ui.opened.push(payload); },
    desktop: options.desktop ?? null,
    decrypt: options.decrypt ?? (async () => ({ vault: { name: "Archive" } })),
  });
  return ui;
}

test("opens and decrypts vault bytes selected by the Electron bridge", async () => {
  const ui = makeUi({ desktop: { async openVault() { return { name: "Archive.vault", bytes: new Uint8Array([7, 8, 9]) }; } }, decrypt: async (bytes) => {
    assert.deepEqual([...bytes], [7, 8, 9]);
    return { vault: { name: "Archive" } };
  } });
  await ui.chooseFileButton.listeners.click();
  assert.equal(ui.fileInput.clickCount, 0);
  assert.equal(ui.selectedFileElement.textContent, "Archive.vault");
  ui.nextFileButton.listeners.click();
  await submit(ui);
  assert.equal(ui.opened[0].vault.name, "Archive");
  assert.equal(ui.dialog.closeCount, 1);
});

test("opens an Electron-selected vault with a recovery key", async () => {
  const ui = makeUi({ desktop: { async openVault() { return { name: "Archive.vault", bytes: new Uint8Array([7, 8, 9]) }; } }, decrypt: async (bytes, password, options) => {
    assert.deepEqual([...bytes], [7, 8, 9]);
    assert.equal(password, "");
    assert.ok(options.recoveryKeyFile instanceof Uint8Array);
    return { vault: { name: "Recovered" } };
  } });
  await ui.chooseFileButton.listeners.click();
  ui.openWithRecoveryButton.listeners.click();
  ui.recoveryFileInput.files = [{ arrayBuffer: async () => new Uint8Array([4, 5]).buffer }];
  await ui.recoveryFileInput.listeners.change();
  assert.equal(ui.opened[0].vault.name, "Recovered");
});

test("handles canceled and failed native vault selection", async () => {
  const ui = makeUi({ desktop: { async openVault() { return null; } } });
  await ui.chooseFileButton.listeners.click();
  assert.equal(ui.nextFileButton.disabled, true);
  const failed = makeUi({ desktop: { async openVault() { throw new Error("unavailable"); } } });
  await failed.chooseFileButton.listeners.click();
  assert.equal(failed.errorElement.textContent, "message:openFailure");
  assert.equal(failed.errorElement.hidden, false);
  assert.equal(ui.selectedFileElement.hidden, true);
});

function selectFile(ui, file) {
  ui.fileInput.files = file === undefined ? [] : [file];
  ui.fileInput.listeners.change();
}

function submit(ui) {
  return ui.form.listeners.submit({ preventDefault() {} });
}

test("opens the dialog, selects a local vault, and navigates between steps", () => {
  const ui = makeUi();
  ui.openButton.listeners.click();
  assert.equal(ui.dialog.showCount, 1);
  assert.equal(ui.chooseFileButton.focusCount, 1);
  assert.equal(ui.stepPanels[0].hidden, false);
  assert.equal(ui.stepPanels[1].hidden, true);
  assert.equal(ui.stepIndicators[0].attributes["aria-current"], "step");
  assert.equal(ui.stepIndicators[1].attributes["aria-current"], undefined);

  ui.chooseFileButton.listeners.click();
  assert.equal(ui.fileInput.clickCount, 1);
  selectFile(ui);
  assert.equal(ui.selectedFileElement.hidden, true);
  assert.equal(ui.nextFileButton.disabled, true);
  ui.nextFileButton.listeners.click();
  assert.equal(ui.errorElement.textContent, "message:selectVaultFile");

  selectFile(ui, { name: "Archive.vault" });
  assert.equal(ui.selectedFileElement.textContent, "Archive.vault");
  assert.equal(ui.selectedFileElement.hidden, false);
  assert.equal(ui.nextFileButton.disabled, false);
  ui.nextFileButton.listeners.click();
  assert.equal(ui.stepPanels[0].hidden, true);
  assert.equal(ui.stepPanels[1].hidden, false);
  assert.equal(ui.passwordInput.focusCount, 1);
  assert.equal(ui.stepIndicators[0].attributes["aria-current"], undefined);
  assert.equal(ui.stepIndicators[1].attributes["aria-current"], "step");

  ui.backFileButton.listeners.click();
  assert.equal(ui.stepPanels[0].hidden, false);
  assert.equal(ui.stepPanels[1].hidden, true);
  assert.equal(ui.chooseFileButton.focusCount, 2);
  ui.closeButton.listeners.click();
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.fileInput.value, "");
  assert.equal(ui.selectedFileElement.hidden, true);
  assert.equal(ui.stepPanels[0].hidden, false);
});

test("opens the selected vault with a recovery file and clears both byte buffers", async () => {
  const ui = makeUi({ decrypt: async (_vault, _password, options) => {
    assert.ok(options.recoveryKeyFile instanceof Uint8Array);
    return { vault: { name: "Recovered" } };
  } });
  const vaultBytes = new Uint8Array([1, 2, 3]);
  const recoveryBytes = new Uint8Array([4, 5, 6]);
  selectFile(ui, { name: "archive.vault", arrayBuffer: async () => vaultBytes.slice().buffer });
  ui.nextFileButton.listeners.click();
  ui.openWithRecoveryButton.listeners.click();
  assert.equal(ui.recoveryFileInput.clickCount, 1);
  ui.recoveryFileInput.files = [{ name: "archive.recovery", arrayBuffer: async () => recoveryBytes.slice().buffer }];
  await ui.recoveryFileInput.listeners.change();
  assert.equal(ui.opened[0].vault.name, "Recovered");
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.errorElement.hidden, true);
});

test("recovery picker cancellation keeps the password step without an error", async () => {
  const ui = makeUi();
  selectFile(ui, { name: "archive.vault", arrayBuffer: async () => new ArrayBuffer(8) });
  ui.nextFileButton.listeners.click();
  ui.recoveryFileInput.files = [];
  await ui.recoveryFileInput.listeners.change();
  assert.equal(ui.stepPanels[1].hidden, false);
  assert.equal(ui.errorElement.hidden, true);
});

test("recovery errors are distinct and temporary buffers are cleared", async () => {
  for (const [failure, expected] of [[{ code: "recoveryKeyInvalid" }, "recoveryKeyInvalid"], [new Error("bad key"), "recoveryUnlockFailed"], [{ code: "vaultInvalid" }, "vaultInvalid"]]) {
    const buffers = [];
    const ui = makeUi({ decrypt: async (vault, _password, options) => {
      buffers.push(vault, options.recoveryKeyFile);
      throw failure;
    } });
    selectFile(ui, { name: "archive.vault", arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
    ui.nextFileButton.listeners.click();
    ui.recoveryFileInput.files = [{ name: "key.recovery", arrayBuffer: async () => new Uint8Array([3, 4]).buffer }];
    await ui.recoveryFileInput.listeners.change();
    assert.equal(ui.errorElement.textContent, `message:${expected}`);
    assert.ok(buffers.every((bytes) => bytes.every((byte) => byte === 0)));
  }
});

test("decrypts a selected vault, clears temporary secrets, and hands it to the workspace", async () => {
  const encrypted = new Uint8Array([5, 6, 7]);
  let receivedBytes;
  let receivedPassword;
  const payload = { schemaVersion: 1, vault: { id: "vault-1", name: "Archive", files: [] } };
  const ui = makeUi({
    async decrypt(bytes, password) {
      receivedBytes = bytes;
      receivedPassword = password;
      return payload;
    },
  });
  ui.openButton.listeners.click();
  selectFile(ui, { name: "Archive.vault", async arrayBuffer() { return encrypted.buffer; } });
  ui.nextFileButton.listeners.click();
  ui.passwordInput.value = "a secure master password";
  await submit(ui);

  assert.equal(receivedPassword, "a secure master password");
  assert.deepEqual([...receivedBytes], [0, 0, 0]);
  assert.deepEqual(ui.opened, [payload]);
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.passwordInput.value, "");
  assert.equal(ui.progressElement.hidden, true);
  assert.equal(ui.submitButton.disabled, false);
  assert.equal(ui.form.attributes["aria-busy"], undefined);
});

test("keeps the dialog open and maps vault and password errors", async () => {
  for (const [code, expected] of [
    ["vaultInvalid", "vaultInvalid"],
    ["passwordShort", "passwordShort"],
    ["passwordLong", "passwordLong"],
    ["other", "passwordIncorrect"],
  ]) {
    const ui = makeUi({ decrypt: async () => { throw Object.assign(new Error("failed"), { code }); } });
    ui.openButton.listeners.click();
    selectFile(ui, { name: "Archive.vault", async arrayBuffer() { return new Uint8Array([1]).buffer; } });
    ui.nextFileButton.listeners.click();
    ui.passwordInput.value = "temporary password";
    await submit(ui);
    assert.equal(ui.errorElement.textContent, `message:${expected}`);
    assert.equal(ui.dialog.closeCount, 0);
    assert.equal(ui.passwordInput.value, "");
    assert.equal(ui.opened.length, 0);
    assert.equal(ui.progressElement.hidden, true);
  }
});

test("reports local file read failures", async () => {
  const ui = makeUi();
  ui.openButton.listeners.click();
  selectFile(ui, { name: "Unreadable.vault", async arrayBuffer() { throw new Error("read failed"); } });
  ui.nextFileButton.listeners.click();
  await submit(ui);
  assert.equal(ui.errorElement.textContent, "message:openFailure");
  assert.equal(ui.dialog.closeCount, 0);
});

test("prevents closing and duplicate submissions while the vault is unlocking", async () => {
  let resolveDecrypt;
  const pending = new Promise((resolve) => { resolveDecrypt = resolve; });
  const ui = makeUi({ decrypt: () => pending });
  ui.openButton.listeners.click();
  selectFile(ui, { name: "Archive.vault", async arrayBuffer() { return new Uint8Array([1]).buffer; } });
  ui.nextFileButton.listeners.click();
  ui.passwordInput.value = "temporary password";
  const opening = submit(ui);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(ui.progressElement.textContent, "message:openingVault");
  assert.equal(ui.progressElement.hidden, false);
  assert.equal(ui.submitButton.disabled, true);
  assert.equal(ui.closeButton.disabled, true);
  assert.equal(ui.cancelButton.disabled, true);
  assert.equal(ui.form.attributes["aria-busy"], "true");
  await submit(ui);
  ui.chooseFileButton.listeners.click();
  ui.closeButton.listeners.click();
  ui.cancelButton.listeners.click();
  let prevented = false;
  ui.dialog.listeners.cancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(ui.fileInput.clickCount, 0);
  assert.equal(ui.dialog.closeCount, 0);

  resolveDecrypt({ vault: { name: "Archive" } });
  await opening;
  assert.equal(ui.dialog.closeCount, 1);
  assert.equal(ui.opened.length, 1);
});

test("shows a missing-file error if the form is submitted without a selected file", async () => {
  const ui = makeUi();
  ui.openButton.listeners.click();
  await submit(ui);
  assert.equal(ui.errorElement.textContent, "message:selectVaultFile");
  assert.equal(ui.stepPanels[0].hidden, false);
  assert.equal(ui.dialog.closeCount, 0);
});

test("closes through cancel and handles an Escape cancellation while idle", () => {
  const ui = makeUi();
  ui.openButton.listeners.click();
  let prevented = false;
  ui.dialog.listeners.cancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  ui.dialog.close();
  assert.equal(ui.fileInput.value, "");
  ui.openButton.listeners.click();
  ui.cancelButton.listeners.click();
  assert.equal(ui.dialog.closeCount, 2);
});
