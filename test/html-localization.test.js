import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("the HTML has no visible text fallback before localization runs", () => {
  const textNodes = [...html.matchAll(/>([^<]+)</gu)]
    .map((match) => match[1].trim())
    .filter(Boolean);
  assert.deepEqual(textNodes.filter((text) => !/^\d+$/u.test(text)), []);
});

test("localized HTML elements contain keys without hardcoded fallback copy", () => {
  const localizedElements = [...html.matchAll(/<([A-Za-z][A-Za-z0-9:-]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1\s*>/gu)];
  assert.ok(localizedElements.length > 0);
  assert.ok(localizedElements.every((match) => match[3].trim() === ""));
});

test("vault name uses a non-credential field name without a password autocomplete token", () => {
  const vaultName = html.match(/<input\b(?=[^>]*\bid="vault-title")([^>]*)>/u)?.[1];
  assert.ok(vaultName);
  assert.match(vaultName, /\bname="vaultTitle"/u);
  assert.match(vaultName, /\btype="text"/u);
  assert.doesNotMatch(vaultName, /\bautocomplete=/u);
});

test("vault title is outside the password and final-submit form", () => {
  const nameForm = html.match(/<form\b(?=[^>]*\bid="create-vault-name-form")[^>]*>([\s\S]*?)<\/form>/u)?.[1];
  const passwordForm = html.match(/<form\b(?=[^>]*\bid="create-vault-form")[^>]*>([\s\S]*?)<\/form>/u)?.[1];
  assert.ok(nameForm);
  assert.ok(passwordForm);
  assert.match(nameForm, /id="vault-title"/u);
  assert.doesNotMatch(nameForm, /type="password"/u);
  assert.match(passwordForm, /id="master-password"/u);
  assert.match(passwordForm, /id="confirm-master-password"/u);
  assert.match(passwordForm, /id="create-vault-submit"[^>]*type="submit"/u);
});
