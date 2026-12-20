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

test("initializes the vault operation status API", async () => {
  const statusElement = new FakeHTMLElement();
  const selectors = [];
  const browserWindow = {};

  globalThis.HTMLElement = FakeHTMLElement;
  globalThis.document = {
    querySelector(selector) {
      selectors.push(selector);
      return statusElement;
    },
  };
  globalThis.window = browserWindow;

  await import("../src/main.js");

  assert.deepEqual(selectors, ["#vault-operation-status"]);
  assert.equal(typeof browserWindow.selfcryptVaultOperations.begin, "function");
});
