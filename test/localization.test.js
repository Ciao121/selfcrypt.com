import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeLocalization } from "../src/localization.js";

function makeElement(dataset = {}) {
  return {
    dataset,
    attributes: {},
    textContent: "original",
    value: "",
    listener: null,
    addEventListener(name, listener) {
      this.eventName = name;
      this.listener = listener;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
}

function makeHarness(savedLanguage = null, failures = {}, browserLanguage = "en-US") {
  const languageControl = makeElement();
  const languageButtons = [makeElement({ language: "en" }), makeElement({ language: "it" })];
  languageControl.querySelectorAll = () => languageButtons;
  const root = { dataset: {} };
  const translated = [
    makeElement({ i18n: "createVault" }),
    makeElement({ i18n: "missingKey" }),
    makeElement({ i18nAriaLabel: "language" }),
    makeElement({ i18nPlaceholder: "vaultName" }),
    makeElement({ i18nTitle: "language" }),
    makeElement({ i18nContent: "metaDescription" }),
  ];
  const documentObject = {
    title: "",
    querySelectorAll(selector) {
      if (selector === "[data-i18n]") return translated.slice(0, 2);
      if (selector === "[data-i18n-aria-label]") return translated.slice(2, 3);
      if (selector === "[data-i18n-placeholder]") return translated.slice(3);
      if (selector === "[data-i18n-title]") return translated.slice(4, 5);
      if (selector === "[data-i18n-content]") return translated.slice(5, 6);
      return [];
    },
  };
  const storage = {
    value: savedLanguage,
    saved: null,
    getItem(key) {
      assert.equal(key, "selfcrypt-language");
      if (failures.read) throw new Error("Storage unavailable");
      return this.value;
    },
    setItem(key, value) {
      assert.equal(key, "selfcrypt-language");
      if (failures.write) throw new Error("Storage unavailable");
      this.saved = value;
    },
  };
  return { languageControl, languageButtons, root, translated, documentObject, storage, browserLanguage };
}

test("uses English by default and safely ignores a missing translation key", () => {
  const h = makeHarness();
  const locale = initializeLocalization(h.languageControl, h.root, h.storage, h.documentObject, h.browserLanguage);

  assert.equal(locale.language, "en");
  assert.equal(h.root.lang, "en");
  assert.equal(h.languageButtons[0].attributes["aria-pressed"], "true");
  assert.equal(h.languageButtons[1].attributes["aria-pressed"], "false");
  assert.equal(h.documentObject.title, "selfcrypt.com — Secure storage, under your control");
  assert.equal(locale.translate("footerTagline"), "SECURE STORAGE, UNDER YOUR CONTROL");
  assert.equal(h.translated[0].textContent, "Create a new vault");
  assert.equal(h.translated[1].textContent, "original");
  assert.equal(h.translated[2].attributes["aria-label"], "Language");
  assert.equal(h.translated[3].attributes.placeholder, "Vault name");
  assert.equal(h.translated[4].attributes.title, "Language");
  assert.equal(h.translated[5].attributes.content, "Free, anonymous cloud storage with client-side encryption, a user-held vault, and direct S3 transfers.");
  assert.equal(h.root.dataset.localeReady, "true");
});

test("restores Italian and persists a supported language change", () => {
  const h = makeHarness("it");
  h.translated[1].dataset.i18n = "futureTranslationFallback";
  const locale = initializeLocalization(h.languageControl, h.root, h.storage, h.documentObject, h.browserLanguage);

  assert.equal(locale.language, "it");
  assert.equal(locale.translate("footerTagline"), "ARCHIVIAZIONE SICURA, SOTTO IL TUO CONTROLLO");
  assert.equal(h.translated[0].textContent, "Crea un nuovo vault");
  assert.equal(h.translated[1].textContent, "English fallback");
  assert.equal(h.translated[4].attributes.title, "Lingua");
  assert.match(h.translated[5].attributes.content, /^Archiviazione cloud gratuita/);
  h.languageControl.open = true;
  h.languageButtons[0].listener({ currentTarget: h.languageButtons[0] });
  assert.equal(h.languageControl.open, false);
  assert.equal(locale.language, "en");
  assert.equal(h.root.lang, "en");
  assert.equal(h.storage.saved, "en");
});

test("ignores unsupported choices and keeps working when storage fails", () => {
  const h = makeHarness("fr", { read: true, write: true });
  const locale = initializeLocalization(h.languageControl, h.root, h.storage, h.documentObject, h.browserLanguage);

  assert.equal(locale.language, "en");
  h.languageButtons[0].listener({ currentTarget: { dataset: { language: "fr" } } });
  assert.equal(locale.language, "en");
  h.languageButtons[1].listener({ currentTarget: h.languageButtons[1] });
  assert.equal(locale.language, "it");
  assert.equal(h.root.lang, "it");
  assert.equal(h.translated[0].textContent, "Crea un nuovo vault");
});

test("uses the browser language for a new visitor and falls back to English", () => {
  const italian = makeHarness(null, {}, "it-IT");
  const italianLocale = initializeLocalization(italian.languageControl, italian.root, italian.storage, italian.documentObject, italian.browserLanguage);
  assert.equal(italianLocale.language, "it");
  assert.equal(italian.root.lang, "it");

  const unsupported = makeHarness(null, {}, "fr-FR");
  const fallbackLocale = initializeLocalization(unsupported.languageControl, unsupported.root, unsupported.storage, unsupported.documentObject, unsupported.browserLanguage);
  assert.equal(fallbackLocale.language, "en");
  assert.equal(unsupported.root.lang, "en");

  const missingBrowserLanguage = makeHarness(null, {}, null);
  const defaultLocale = initializeLocalization(missingBrowserLanguage.languageControl, missingBrowserLanguage.root, missingBrowserLanguage.storage, missingBrowserLanguage.documentObject, missingBrowserLanguage.browserLanguage);
  assert.equal(defaultLocale.language, "en");
});

test("keeps native language names regardless of the active interface language", () => {
  const h = makeHarness("it");
  const locale = initializeLocalization(h.languageControl, h.root, h.storage, h.documentObject, h.browserLanguage);
  assert.equal(locale.translate("englishLanguage"), "English");
  assert.equal(locale.translate("italianLanguage"), "Italiano");
});
