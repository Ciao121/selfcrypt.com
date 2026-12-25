import assert from "node:assert/strict";
import { test } from "node:test";

class FakeHTMLElement {
  constructor() {
    this.hidden = true;
    this.dataset = {};
    this.textContent = "";
    this.attributes = {};
  }

  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, listener) { this.listener = listener; }
  replaceChildren(...children) { this.children = children; }
  append(...children) { this.children ??= []; this.children.push(...children); }
  focus() { this.focused = true; }
}

test("initializes vault status and browser theme preference", async () => {
  const statusElement = new FakeHTMLElement();
  const workspaceStatusElement = new FakeHTMLElement();
  const selectors = [];
  const control = {
    attributes: {}, listener: null, value: "",
    addEventListener(eventName, listener) { this.eventName = eventName; this.listener = listener; },
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
  const languageButtons = [{ dataset: { language: "en" }, addEventListener(eventName, listener) { this.eventName = eventName; this.listener = listener; }, setAttribute() {} }, { dataset: { language: "it" }, addEventListener(eventName, listener) { this.eventName = eventName; this.listener = listener; }, setAttribute() {} }];
  const languageControl = { querySelectorAll() { return languageButtons; } };
  const root = { dataset: {} };
  const generic = new FakeHTMLElement();
  const landingView = new FakeHTMLElement();
  const workspace = new FakeHTMLElement();
  const fragmentationElements = Object.fromEntries([
    ["#total-fragments", Object.assign(new FakeHTMLElement(), { value: "4" })],
    ["#recovery-threshold", Object.assign(new FakeHTMLElement(), { value: "3" })],
    ["#total-fragments-value", new FakeHTMLElement()], ["#recovery-threshold-value", new FakeHTMLElement()],
    ["#fragmentation-summary", new FakeHTMLElement()], ["#fragmentation-overhead", new FakeHTMLElement()],
    ["#fragmentation-file-estimates", new FakeHTMLElement()], ["#fragmentation-files", new FakeHTMLElement()],
    ["#provider-count", new FakeHTMLElement()], ["#provider-status-list", new FakeHTMLElement()],
  ]);
  workspace.querySelector = (selector) => fragmentationElements[selector];
  workspace.hidden = true;
  const workspaceHeading = new FakeHTMLElement();
  const dialog = { addEventListener() {}, showModal() {}, close() {} };
  const fileInput = { files: [], value: "", addEventListener() {}, click() {} };
  const form = {
    addEventListener(name, listener) { this.listener = listener; },
    querySelector() { return { disabled: false }; },
    setAttribute() {},
    removeAttribute() {},
    reset() {},
  };
  const openForm = {
    addEventListener(name, listener) { this.listener = listener; },
    setAttribute() {},
    removeAttribute() {},
  };
  const browserWindow = {
    navigator: { language: "it-IT" },
    localStorage: {
      getItem() {
        return "light";
      },
      setItem() {},
    },
  };

  globalThis.HTMLElement = FakeHTMLElement;
  globalThis.document = {
    documentElement: root,
    title: "",
    querySelector(selector) {
      selectors.push(selector);
      if (selector === "#vault-operation-status") return statusElement;
      if (selector === "#vault-workspace-operation-status") return workspaceStatusElement;
      if (selector === "#theme-switch") return control;
      if (selector === "#language-select") return languageControl;
      if (selector === "#current-crypto-version") return generic;
      if (selector === "#landing-view") return landingView;
      if (selector === "#vault-workspace") return workspace;
      if (selector === "#vault-workspace-heading") return workspaceHeading;
      if (selector === "#create-vault-dialog") return dialog;
      if (selector === "#create-vault-form") return form;
      if (selector === "#open-vault-dialog") return dialog;
      if (selector === "#open-vault-form") return openForm;
      if (selector === "#open-vault-file-input") return fileInput;
      if (selector === "#vault-title" || selector === "#master-password" || selector === "#confirm-master-password") return Object.assign(generic, { focus() {} });
      if (selector === "#create-vault-button" || selector === "#close-vault-dialog" || selector === "#cancel-vault-create" || selector === "#create-vault-error" || selector === "#next-vault-name" || selector === "#back-to-vault-name" || selector === "#next-vault-password" || selector === "#back-to-vault-password" || selector === "#password-length-rule" || selector === "#password-byte-rule" || selector === "#password-match-rule" || selector === "#download-vault-name") return generic;
      return generic;
    },
    createElement() { return new FakeHTMLElement(); },
    querySelectorAll(selector) { return selector === "[data-step-panel]" || selector === "[data-step-indicator]" ? [new FakeHTMLElement(), new FakeHTMLElement(), new FakeHTMLElement()] : selector === "[data-open-step-panel]" || selector === "[data-open-step-indicator]" ? [new FakeHTMLElement(), new FakeHTMLElement()] : []; },
  };
  globalThis.window = browserWindow;

  const main = await import("../src/main.js");

  assert.deepEqual(selectors, [
    "#vault-operation-status", "#theme-switch", "#language-select", "#vault-workspace-operation-status", "#current-crypto-version",
    "#create-vault-button", "#create-vault-dialog", "#create-vault-form",
    "#vault-title", "#master-password", "#confirm-master-password", "#close-vault-dialog",
    "#cancel-vault-create", "#create-vault-error", "#next-vault-name", "#back-to-vault-name",
    "#next-vault-password", "#next-vault-recovery", "#back-to-vault-password", "#back-to-vault-recovery", "#password-length-rule", "#password-byte-rule", "#password-match-rule",
    "#download-recovery-key", "#recovery-key-saved", "#create-vault-submit",
    "#vault-created-success", "#vault-created-message", "#vault-created-acknowledgement", "#close-created-vault",
    "#open-vault-button", "#open-vault-dialog", "#open-vault-form", "#open-vault-file-input", "#choose-vault-file", "#selected-vault-file",
    "#next-open-vault", "#back-open-vault", "#open-vault-password", "#open-vault-recovery-file", "#open-vault-with-recovery", "#close-open-vault", "#cancel-open-vault", "#submit-open-vault",
    "#open-vault-error", "#open-vault-progress",
  ]);
  assert.equal(typeof browserWindow.selfcryptVaultOperations.begin, "function");
  const operation = browserWindow.selfcryptVaultOperations.begin("Storage test");
  assert.equal(statusElement.hidden, false);
  assert.equal(workspaceStatusElement.hidden, false);
  operation.complete("done", { suppressSuccess: true });
  assert.equal(statusElement.hidden, true);
  assert.equal(workspaceStatusElement.hidden, true);
  const failedOperation = browserWindow.selfcryptVaultOperations.begin("Failed operation");
  failedOperation.fail("failed");
  assert.equal(statusElement.dataset.state, "error");
  assert.equal(workspaceStatusElement.dataset.state, "error");
  assert.equal(root.dataset.theme, "light");
  assert.equal(control.getAttribute("aria-checked"), "true");
  assert.equal(typeof control.listener, "function");
  assert.equal(languageButtons.every((button) => button.eventName === "click"), true);
  assert.equal(generic.textContent, "1.0");
  assert.equal(typeof form.listener, "function");
  assert.equal(typeof openForm.listener, "function");
  assert.equal(typeof generic.listener, "function");
  let checked = false;
  const manager = main.showVaultWorkspace({ vault: { name: "Archive" } }, (options) => {
    assert.equal(options.payload.vault.name, "Archive");
    return { checkSavedAreas() { checked = true; } };
  });
  assert.equal(landingView.hidden, true);
  assert.equal(workspace.hidden, false);
  assert.equal(workspaceHeading.textContent, "Archive");
  assert.equal(workspaceHeading.focused, true);
  assert.equal(checked, true);
  assert.equal(typeof manager.checkSavedAreas, "function");
  browserWindow.selfcryptDesktop = { saveVault() {} };
  let desktopOptions;
  main.showVaultWorkspace({ vault: { name: "Desktop archive" } }, (options) => { desktopOptions = options; return { checkSavedAreas() {} }; });
  assert.equal(typeof desktopOptions.autoSave, "function");
  assert.equal(desktopOptions.saveStatusElement, generic);
  await desktopOptions.autoSave(new Uint8Array([3, 4]));
  const failedManager = main.showVaultWorkspace({ vault: { name: "Archive" } }, () => { throw new Error("Storage UI failed"); });
  assert.equal(failedManager, null);
  assert.equal(landingView.hidden, true);
  assert.equal(workspace.hidden, false);
});
