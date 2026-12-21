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

test("vault name does not advertise itself as a username to credential autofill", () => {
  const vaultName = html.match(/<input\b(?=[^>]*\bid="vault-name")([^>]*)>/u)?.[1];
  assert.ok(vaultName);
  assert.match(vaultName, /\bname="vaultName"/u);
  assert.match(vaultName, /\btype="text"/u);
  assert.match(vaultName, /\bautocomplete="new-password"/u);
  assert.doesNotMatch(vaultName, /\bautocomplete="(?:username|current-password)"/u);
});
