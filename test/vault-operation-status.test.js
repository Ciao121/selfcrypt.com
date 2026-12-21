import assert from "node:assert/strict";
import { test } from "node:test";

class FakeHTMLElement {
  constructor() {
    this.hidden = true;
    this.dataset = {};
    this.textContent = "";
    this.attributes = new Map();
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
}

globalThis.HTMLElement = FakeHTMLElement;

const { createVaultOperationStatus } = await import(
  "../src/vault-operation-status.js"
);

function createStatus() {
  const element = new FakeHTMLElement();
  return { element, status: createVaultOperationStatus(element) };
}

test("requires an HTML element and starts with an idle hidden alert", () => {
  assert.throws(
    () => createVaultOperationStatus(null),
    { name: "TypeError" },
  );

  const { element } = createStatus();
  assert.equal(element.hidden, true);
  assert.equal(element.dataset.state, undefined);
});

test("shows a warning until a vault operation completes", () => {
  const { element, status } = createStatus();
  const operation = status.begin("Saving the vault");

  assert.equal(element.hidden, false);
  assert.equal(element.dataset.state, "warning");
  assert.equal(element.textContent, "Saving the vault is in progress. Do not close this page.");
  assert.equal(element.attributes.get("role"), "alert");
  assert.equal(element.attributes.get("aria-live"), "assertive");

  assert.equal(operation.complete("Vault updated. Safe to continue."), true);
  assert.equal(element.dataset.state, "success");
  assert.equal(element.textContent, "Vault updated. Safe to continue.");
  assert.equal(element.attributes.get("role"), "status");
  assert.equal(element.attributes.get("aria-live"), "polite");
  assert.equal(operation.complete(), false);
  assert.equal(operation.fail(), false);
});

test("uses default and fallback operation labels and completion messages", () => {
  const { element, status } = createStatus();
  const defaultLabelOperation = status.begin();

  assert.equal(
    element.textContent,
    "A vault operation is in progress. Do not close this page.",
  );
  assert.equal(defaultLabelOperation.complete(), true);
  assert.equal(
    element.textContent,
    "Vault updated. You can close this page or continue with other operations.",
  );

  const blankLabelOperation = status.begin("   ");
  assert.equal(
    element.textContent,
    "A vault operation is in progress. Do not close this page.",
  );
  assert.equal(blankLabelOperation.complete(""), true);
  assert.equal(
    element.textContent,
    "Vault updated. You can close this page or continue with other operations.",
  );
});

test("keeps the warning visible until all active operations finish", () => {
  const { element, status } = createStatus();
  const first = status.begin("Uploading a file");
  const second = status.begin("Saving vault metadata");

  assert.equal(element.textContent, "2 operations are in progress. Do not close this page.");
  assert.equal(first.complete(), true);
  assert.equal(
    element.textContent,
    "Saving vault metadata is in progress. Do not close this page.",
  );
  assert.equal(element.dataset.state, "warning");

  assert.equal(second.complete(), true);
  assert.equal(element.dataset.state, "success");
});

test("shows a failure after the remaining concurrent operations finish", () => {
  const { element, status } = createStatus();
  const first = status.begin("Uploading a file");
  const second = status.begin("Saving vault metadata");

  assert.equal(first.fail("The upload failed."), true);
  assert.equal(element.dataset.state, "warning");
  assert.equal(second.complete(), true);
  assert.equal(element.dataset.state, "error");
  assert.equal(element.textContent, "The upload failed.");
  assert.equal(element.attributes.get("role"), "alert");
  assert.equal(element.attributes.get("aria-live"), "assertive");
});

test("shows the default failure message and prevents settling twice", () => {
  const { element, status } = createStatus();
  const operation = status.begin();

  assert.equal(operation.fail(), true);
  assert.equal(element.dataset.state, "error");
  assert.equal(
    element.textContent,
    "An operation failed. Check its status before closing this page.",
  );
  assert.equal(operation.fail("Another failure."), false);
  assert.equal(operation.complete(), false);
});

test("uses the selected website language for progress and default results", () => {
  const element = new FakeHTMLElement();
  const translations = {
    operationProgressSingular: "{operation} in corso. Non chiudere.",
    operationProgressPlural: "{count} operazioni in corso. Non chiudere.",
    operationSuccess: "Vault aggiornato.",
    operationFailure: "Operazione non riuscita.",
    defaultOperation: "Operazione del vault",
  };
  const status = createVaultOperationStatus(element, (key) => translations[key]);
  const operation = status.begin("Creazione");

  assert.equal(element.textContent, "Creazione in corso. Non chiudere.");
  assert.equal(operation.complete(), true);
  assert.equal(element.textContent, "Vault aggiornato.");

  const failedOperation = status.begin();
  assert.equal(element.textContent, "Operazione del vault in corso. Non chiudere.");
  assert.equal(failedOperation.fail(), true);
  assert.equal(element.textContent, "Operazione non riuscita.");
});

test("can suppress a completed operation's global success alert", () => {
  const { element, status } = createStatus();
  const operation = status.begin("Create vault");
  assert.equal(operation.complete("Vault created.", { suppressSuccess: true }), true);
  assert.equal(element.hidden, true);
});
