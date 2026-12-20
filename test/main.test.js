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
  const themeSelector = {
    value: "",
    listener: null,
    addEventListener(eventName, listener) {
      assert.equal(eventName, "change");
      this.listener = listener;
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
      return selector === "#vault-operation-status" ? statusElement : themeSelector;
    },
  };
  globalThis.window = browserWindow;

  await import("../src/main.js");

  assert.deepEqual(selectors, ["#vault-operation-status", "#theme-selector"]);
  assert.equal(typeof browserWindow.selfcryptVaultOperations.begin, "function");
  assert.equal(root.dataset.theme, "light");
  assert.equal(themeSelector.value, "light");
  assert.equal(typeof themeSelector.listener, "function");
});
