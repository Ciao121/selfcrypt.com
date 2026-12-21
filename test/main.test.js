import assert from "node:assert/strict";
import { test } from "node:test";

class FakeHTMLElement {
  constructor() {
    this.hidden = true;
    this.dataset = {};
    this.textContent = "";
  }

  setAttribute() {}
}

test("initializes vault status and browser theme preference", async () => {
  const statusElement = new FakeHTMLElement();
  const selectors = [];
  const themeSwitch = {
    attributes: {},
    listener: null,
    addEventListener(eventName, listener) {
      assert.equal(eventName, "click");
      this.listener = listener;
    },
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
  const root = { dataset: {} };
  const browserWindow = {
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
    querySelector(selector) {
      selectors.push(selector);
      return selector === "#vault-operation-status" ? statusElement : themeSwitch;
    },
  };
  globalThis.window = browserWindow;

  await import("../src/main.js");

  assert.deepEqual(selectors, ["#vault-operation-status", "#theme-switch"]);
  assert.equal(typeof browserWindow.selfcryptVaultOperations.begin, "function");
  assert.equal(root.dataset.theme, "light");
  assert.equal(themeSwitch.getAttribute("aria-checked"), "true");
  assert.equal(typeof themeSwitch.listener, "function");
});
