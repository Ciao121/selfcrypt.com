import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeThemePreference } from "../src/theme-preference.js";

function createSwitch() {
  return {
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
}

function createStorage(savedTheme, options = {}) {
  return {
    savedTheme,
    savedValue: null,
    getItem(key) {
      assert.equal(key, "selfcrypt-theme");
      if (options.failRead) {
        throw new Error("Storage read blocked");
      }
      return this.savedTheme;
    },
    setItem(key, value) {
      assert.equal(key, "selfcrypt-theme");
      if (options.failWrite) {
        throw new Error("Storage write blocked");
      }
      this.savedValue = value;
    },
  };
}

test("restores a saved light theme and persists a switch to dark", () => {
  const switchControl = createSwitch();
  const root = { dataset: {} };
  const storage = createStorage("light");

  initializeThemePreference(switchControl, root, storage);

  assert.equal(root.dataset.theme, "light");
  assert.equal(switchControl.getAttribute("aria-checked"), "true");
  switchControl.listener();
  assert.equal(root.dataset.theme, "dark");
  assert.equal(switchControl.getAttribute("aria-checked"), "false");
  assert.equal(storage.savedValue, "dark");
});

test("defaults to dark and persists a switch to light", () => {
  const switchControl = createSwitch();
  const root = { dataset: {} };
  const storage = createStorage(null);

  initializeThemePreference(switchControl, root, storage);

  assert.equal(root.dataset.theme, "dark");
  assert.equal(switchControl.getAttribute("aria-checked"), "false");
  switchControl.listener();
  assert.equal(root.dataset.theme, "light");
  assert.equal(switchControl.getAttribute("aria-checked"), "true");
  assert.equal(storage.savedValue, "light");
});

test("keeps the page usable when browser storage is unavailable", () => {
  const switchControl = createSwitch();
  const root = { dataset: {} };
  const storage = createStorage(null, { failRead: true, failWrite: true });

  initializeThemePreference(switchControl, root, storage);

  assert.equal(root.dataset.theme, "dark");
  assert.doesNotThrow(() => switchControl.listener());
  assert.equal(root.dataset.theme, "light");
  assert.equal(switchControl.getAttribute("aria-checked"), "true");
});
