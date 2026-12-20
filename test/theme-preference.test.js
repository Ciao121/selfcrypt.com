import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeThemePreference } from "../src/theme-preference.js";

function createSelector(value = "") {
  return {
    value,
    listener: null,
    addEventListener(eventName, listener) {
      assert.equal(eventName, "change");
      this.listener = listener;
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
  const selector = createSelector();
  const root = { dataset: {} };
  const storage = createStorage("light");

  initializeThemePreference(selector, root, storage);

  assert.equal(root.dataset.theme, "light");
  assert.equal(selector.value, "light");
  selector.value = "dark";
  selector.listener();
  assert.equal(root.dataset.theme, "dark");
  assert.equal(storage.savedValue, "dark");
});

test("defaults to dark and persists a switch to light", () => {
  const selector = createSelector();
  const root = { dataset: {} };
  const storage = createStorage(null);

  initializeThemePreference(selector, root, storage);

  assert.equal(root.dataset.theme, "dark");
  assert.equal(selector.value, "dark");
  selector.value = "light";
  selector.listener();
  assert.equal(root.dataset.theme, "light");
  assert.equal(storage.savedValue, "light");
});

test("keeps the page usable when browser storage is unavailable", () => {
  const selector = createSelector();
  const root = { dataset: {} };
  const storage = createStorage(null, { failRead: true, failWrite: true });

  initializeThemePreference(selector, root, storage);

  assert.equal(root.dataset.theme, "dark");
  selector.value = "light";
  assert.doesNotThrow(() => selector.listener());
  assert.equal(root.dataset.theme, "light");
});
