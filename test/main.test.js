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
  addEventListener(name, listener) { this.listener = listener; }
}

test("initializes vault status and browser theme preference", async () => {
  const statusElement = new FakeHTMLElement();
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
  const dialog = { addEventListener() {}, showModal() {}, close() {} };
  const form = {
    addEventListener(name, listener) { this.listener = listener; },
    querySelector() { return { disabled: false }; },
    reset() {},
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
      if (selector === "#theme-switch") return control;
      if (selector === "#language-select") return languageControl;
      if (selector === "#current-crypto-version") return generic;
      if (selector === "#create-vault-dialog") return dialog;
      if (selector === "#create-vault-form") return form;
      if (selector === "#vault-name" || selector === "#master-password" || selector === "#confirm-master-password") return Object.assign(generic, { focus() {} });
      if (selector === "#create-vault-button" || selector === "#close-vault-dialog" || selector === "#cancel-vault-create" || selector === "#create-vault-error" || selector === "#next-vault-name" || selector === "#back-to-vault-name" || selector === "#next-vault-password" || selector === "#back-to-vault-password" || selector === "#password-length-rule" || selector === "#password-byte-rule" || selector === "#password-match-rule" || selector === "#download-vault-name") return generic;
      return generic;
    },
    querySelectorAll(selector) { return selector === "[data-step-panel]" || selector === "[data-step-indicator]" ? [new FakeHTMLElement(), new FakeHTMLElement(), new FakeHTMLElement()] : []; },
  };
  globalThis.window = browserWindow;

  await import("../src/main.js");

  assert.deepEqual(selectors, [
    "#vault-operation-status", "#theme-switch", "#language-select", "#current-crypto-version",
    "#create-vault-button", "#create-vault-dialog", "#create-vault-form",
    "#vault-name", "#master-password", "#confirm-master-password", "#close-vault-dialog",
    "#cancel-vault-create", "#create-vault-error", "#next-vault-name", "#back-to-vault-name",
    "#next-vault-password", "#back-to-vault-password", "#password-length-rule", "#password-byte-rule", "#password-match-rule", "#download-vault-name",
    "#download-recovery-name", "#download-recovery-key", "#recovery-key-saved", "#create-vault-submit",
    "#vault-created-success", "#vault-created-message", "#vault-created-acknowledgement", "#close-created-vault",
  ]);
  assert.equal(typeof browserWindow.selfcryptVaultOperations.begin, "function");
  assert.equal(root.dataset.theme, "light");
  assert.equal(control.getAttribute("aria-checked"), "true");
  assert.equal(typeof control.listener, "function");
  assert.equal(languageButtons.every((button) => button.eventName === "click"), true);
  assert.equal(generic.textContent, "1.0");
  assert.equal(typeof form.listener, "function");
});
