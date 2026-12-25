import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");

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

test("fragmentation controls are labeled native integer sliders with a dependent recovery range", () => {
  const total = html.match(/<input\b(?=[^>]*\bid="total-fragments")([^>]*)>/u)?.[1];
  const threshold = html.match(/<input\b(?=[^>]*\bid="recovery-threshold")([^>]*)>/u)?.[1];
  assert.ok(total);
  assert.ok(threshold);
  assert.match(total, /\btype="range"/u);
  assert.match(total, /\bmin="3"/u);
  assert.match(total, /\bmax="10"/u);
  assert.match(total, /\bstep="1"/u);
  assert.match(total, /\bvalue="4"/u);
  assert.match(total, /\bdata-i18n-aria-label="totalFragments"/u);
  assert.match(threshold, /\btype="range"/u);
  assert.match(threshold, /\bmin="2"/u);
  assert.match(threshold, /\bmax="3"/u);
  assert.match(threshold, /\bstep="1"/u);
  assert.match(threshold, /\bvalue="3"/u);
  assert.match(threshold, /\bdata-i18n-aria-label="recoveryThreshold"/u);
  assert.match(html, /<label\b[^>]*\bfor="total-fragments"/u);
  assert.match(html, /<label\b[^>]*\bfor="recovery-threshold"/u);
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

test("password fields use CSS masking and disable text corrections", () => {
  for (const id of ["master-password", "confirm-master-password"]) {
    const input = html.match(new RegExp(`<input\\b(?=[^>]*\\bid="${id}")([^>]*)>`, "u"))?.[1];
    assert.ok(input);
    assert.match(input, /type="text"/u);
    assert.match(input, /class="masked-input"/u);
    assert.match(input, /autocomplete="off"/u);
    assert.match(input, /autocapitalize="none"/u);
    assert.match(input, /autocorrect="off"/u);
    assert.match(input, /spellcheck="false"/u);
  }
  assert.match(css, /\.masked-input\s*\{[^}]*-webkit-text-security:\s*disc;/u);
});
