import assert from "node:assert/strict";
import { test } from "node:test";
import { initializeStorageManager } from "../src/storage-manager.js";

class Element {
  constructor(name = "") {
    this.name = name; this.listeners = {}; this.children = []; this.attributes = {}; this.dataset = {}; this.value = "";
    this.hidden = false; this.disabled = false; this.textContent = "";
  }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  replaceChildren(...children) { this.children = children; }
  append(...children) { this.children.push(...children); }
  reset() { for (const input of Object.values(this.elements.named)) input.value = ""; }
  showModal() { this.open = true; }
  close() { this.open = false; this.listeners.close?.(); }
  focus() { this.focused = true; }
}
function makeReport(passed = true) {
  return { passed, steps: [{ key: "endpointAccess", state: passed ? "PASS" : "FAIL" }], cleanup: [] };
}
function harness({ payload, outcomes = [makeReport()], persistFailure = false, operationStatus, defaultNow = false, testImpl, separateDialog = false } = {}) {
  const selectors = {};
  const root = new Element();
  const tabs = ["storage", "fragmentation", "upload"].map((key) => Object.assign(new Element(), { dataset: { workspaceTab: key } }));
  const panels = ["storage", "fragmentation", "upload"].map((key) => Object.assign(new Element(), { dataset: { workspacePanel: key } }));
  const list = new Element(); const dialog = new Element(); const form = new Element();
  const inputs = Object.fromEntries(["name", "bucket", "endpoint", "region", "accessKeyId", "secretAccessKey"].map((key) => [key, new Element(key)]));
  form.elements = { namedItem(key) { return inputs[key]; }, named: inputs };
  const keys = { "#storage-area-list": list, "#storage-area-dialog": dialog, "#storage-area-form": form,
    "#add-storage-area": new Element(), "#test-storage-area": new Element(), "#save-storage-area": new Element(),
    "#close-storage-area": new Element(), "#storage-area-error": new Element(), "#storage-area-test-results": new Element() };
  Object.assign(root, { querySelectorAll(selector) { return selector === "[data-workspace-tab]" ? tabs : panels; }, querySelector(selector) {
    if (separateDialog && selector !== "#storage-area-list" && selector !== "#add-storage-area" && !selector.startsWith("[data-")) return null;
    if (keys[selector]) return keys[selector];
    const status = selector.match(/^\[data-connection="(.+)"\]$/u);
    if (status) return list.children.find((card) => card.children.some((child) => child.dataset.connection === status[1]))?.children.find((child) => child.dataset.connection === status[1]) ?? null;
    const steps = selector.match(/^\[data-storage-steps="(.+)"\]$/u);
    if (steps) return list.children.find((card) => card.children.some((child) => child.dataset.storageSteps === steps[1]))?.children.find((child) => child.dataset.storageSteps === steps[1]) ?? null;
    return null;
  } });
  const dialogRoot = { querySelector(selector) { return keys[selector] ?? null; } };
  const doc = { createElement() { return new Element(); } };
  let testIndex = 0; const downloads = []; const encrypted = []; const testConfigs = [];
  const manager = initializeStorageManager({ root, dialogRoot: separateDialog ? dialogRoot : root, payload: payload ?? { vault: { name: "Archive", storageAreas: [] } }, translate: (key) => key, operationStatus,
    documentObject: doc, urlApi: {}, crypto: { randomUUID: () => "area-new" }, ...(defaultNow ? {} : { now: () => new Date("2026-02-01T00:00:00Z") }),
    async test(_config, options) { testConfigs.push({ ..._config }); options.onStep?.({ key: "endpointAccess", state: "RUNNING" }); options.onStep?.({ key: "endpointAccess", state: "PASS" }); if (testImpl) return testImpl(_config, options); const outcome = outcomes[Math.min(testIndex++, outcomes.length - 1)]; if (outcome instanceof Error) throw outcome; return outcome; },
    async encrypt(value) { encrypted.push(value); if (persistFailure === "empty") throw undefined; if (persistFailure) throw new Error("offline"); return new Uint8Array([1, 2]); },
    download(name, bytes) { downloads.push({ name, bytes: [...bytes] }); },
  });
  return { manager, root, dialogRoot, tabs, panels, list, dialog, form, inputs, keys, downloads, encrypted, testConfigs };
}

test("initializes the storage dialog outside the workspace and Add opens it", () => {
  const ui = harness({ separateDialog: true });
  assert.equal(ui.dialog.open, undefined);
  ui.keys["#add-storage-area"].listeners.click();
  assert.equal(ui.dialog.open, true);
});
test("renders pending and unrecognized step states with the neutral indicator", async () => {
  const ui = harness({ testImpl: async () => ({ passed: false, steps: [{ key: "endpointAccess", state: "SKIPPED" }, { key: "uploadObject", state: "pending" }], cleanup: [] }) });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  const step = ui.keys["#storage-area-test-results"].children[0];
  assert.equal(step.dataset.state, "SKIPPED");
  assert.equal(step.children[1].textContent, "storageStepPending");
  assert.equal(ui.keys["#storage-area-test-results"].children[1].children[1].textContent, "storageStepPending");
});
test("renders a localized CORS diagnostic in a failed connection step", async () => {
  const ui = harness({ testImpl: async () => ({ passed: false, steps: [{ key: "endpointAccess", state: "FAIL", details: "corsBlocked" }], cleanup: [] }) });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#storage-area-test-results"].children[0].children[2].textContent, "storageCorsBlocked");
});
function fill(ui) {
  Object.assign(ui.inputs.name, { value: "Primary" });
  Object.assign(ui.inputs.bucket, { value: "primary-bucket" });
  Object.assign(ui.inputs.endpoint, { value: "https://s3.example.test" });
  Object.assign(ui.inputs.region, { value: "eu-test-1" });
  Object.assign(ui.inputs.accessKeyId, { value: "key" });
  Object.assign(ui.inputs.secretAccessKey, { value: "secret" });
}

test("renders only real tab shells and switches between the three areas", () => {
  const ui = harness();
  assert.equal(ui.manager.getActiveTab(), "storage");
  assert.equal(ui.panels[0].hidden, false);
  assert.equal(ui.panels[1].hidden, true);
  ui.tabs[1].listeners.click();
  assert.equal(ui.manager.getActiveTab(), "fragmentation");
  assert.equal(ui.tabs[1].attributes["aria-selected"], "true");
  ui.tabs[2].listeners.click();
  assert.equal(ui.panels[2].hidden, false);
});

test("closes the dialog while idle and prevents close while a test is running", async () => {
  const idle = harness();
  idle.keys["#add-storage-area"].listeners.click();
  idle.keys["#close-storage-area"].listeners.click();
  assert.equal(idle.dialog.open, false);

  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const ui = harness();
  ui.manager = initializeStorageManager({ root: ui.root, dialogRoot: ui.root, payload: { vault: { name: "Archive", storageAreas: [] } }, translate: (key) => key,
    documentObject: { createElement() { return new Element(); } }, urlApi: {}, crypto: { randomUUID: () => "id" }, test: () => pending,
    async encrypt() { return new Uint8Array(); }, download() {}, });
  ui.keys["#add-storage-area"].listeners.click();
  fill(ui);
  const testing = ui.keys["#test-storage-area"].listeners.click();
  ui.keys["#close-storage-area"].listeners.click();
  assert.equal(ui.dialog.open, true);
  release(makeReport());
  await testing;
});

test("requires a complete pass, persists credentials in the encrypted vault, and downloads the updated vault", async () => {
  const operations = [];
  const ui = harness({ outcomes: [makeReport()], operationStatus: { begin(label) { operations.push(label); return { complete() { operations.push("complete"); }, fail() { operations.push("fail"); } }; } } });
  ui.keys["#add-storage-area"].listeners.click();
  assert.equal(ui.dialog.open, true);
  fill(ui);
  ui.inputs.name.value = " Primary ";
  ui.inputs.bucket.value = " primary-bucket ";
  ui.inputs.endpoint.value = " https://s3.example.test ";
  ui.inputs.region.value = " eu-test-1 ";
  ui.inputs.accessKeyId.value = " key ";
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#save-storage-area"].disabled, false);
  await ui.keys["#save-storage-area"].listeners.click();
  assert.equal(ui.encrypted[0].vault.storageAreas[0].secretAccessKey, "secret");
  assert.equal(ui.encrypted[0].vault.storageAreas[0].bucket, "primary-bucket");
  assert.deepEqual(ui.testConfigs[0], { name: "Primary", bucket: "primary-bucket", endpoint: "https://s3.example.test", region: "eu-test-1", accessKeyId: "key", secretAccessKey: "secret" });
  assert.equal(ui.downloads[0].name, "Archive");
  assert.deepEqual(ui.downloads[0].bytes, [1, 2]);
  assert.equal(ui.dialog.open, false);
  assert.deepEqual(operations, ["storageTestOperation", "complete", "storageSaveOperation", "complete"]);
  assert.equal(ui.list.children.length, 1);
});

test("uses the module clock default when saving", async () => {
  const ui = harness({ defaultNow: true });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  await ui.keys["#save-storage-area"].listeners.click();
  assert.ok(ui.encrypted[0].vault.updatedAt);
});

test("blocks save after a failed test and invalidates PASS when credentials change", async () => {
  const failedReport = { ...makeReport(false), cleanup: [{ key: "cleanupObject", state: "FAIL", details: "denied" }] };
  const ui = harness({ outcomes: [failedReport, makeReport()] });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  const failedStep = ui.keys["#storage-area-test-results"].children[0];
  assert.equal(failedStep.dataset.state, "FAIL");
  assert.equal(failedStep.children[0].textContent, "endpointAccess");
  assert.equal(failedStep.children[1].textContent, "storageStepFailed");
  assert.equal(ui.keys["#storage-area-test-results"].children[1].children[2].textContent, "denied");
  assert.equal(ui.keys["#save-storage-area"].disabled, true);
  assert.equal(ui.keys["#storage-area-error"].hidden, false);
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#save-storage-area"].disabled, false);
  ui.inputs.secretAccessKey.value = "different";
  ui.form.listeners.input({ target: ui.inputs.secretAccessKey });
  assert.equal(ui.keys["#save-storage-area"].disabled, true);
  await ui.keys["#save-storage-area"].listeners.click();
  assert.equal(ui.encrypted.length, 0);
});

test("validates endpoint fields before network access and allows a name-only edit after PASS", async () => {
  const ui = harness({ outcomes: [makeReport()] });
  ui.keys["#add-storage-area"].listeners.click();
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#storage-area-error"].textContent, "storageFieldsRequired");
  fill(ui);
  ui.inputs.endpoint.value = "not an endpoint";
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#storage-area-error"].textContent, "storageFieldsRequired");
  ui.inputs.endpoint.value = "https://user:pass@s3.example.test";
  await ui.keys["#test-storage-area"].listeners.click();
  assert.equal(ui.keys["#storage-area-error"].textContent, "storageFieldsRequired");
  for (const endpoint of ["http://s3.example.test", "https://:pass@s3.example.test", "https://s3.example.test?profile=one", "https://s3.example.test#bucket"]) {
    ui.inputs.endpoint.value = endpoint;
    await ui.keys["#test-storage-area"].listeners.click();
    assert.equal(ui.keys["#storage-area-error"].textContent, "storageFieldsRequired");
  }
  ui.inputs.endpoint.value = "https://s3.example.test";
  await ui.keys["#test-storage-area"].listeners.click();
  ui.inputs.name.value = "Renamed";
  ui.form.listeners.input({ target: ui.inputs.name });
  assert.equal(ui.keys["#save-storage-area"].disabled, false);
});

test("does not let a test authorize endpoint credentials changed while it was running", async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const ui = harness({ testImpl: () => pending });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  const testing = ui.keys["#test-storage-area"].listeners.click();
  ui.inputs.secretAccessKey.value = "changed during test";
  ui.form.listeners.input({ target: ui.inputs.secretAccessKey });
  release(makeReport());
  await testing;
  assert.equal(ui.keys["#save-storage-area"].disabled, true);
  assert.equal(ui.keys["#storage-area-error"].textContent, "storageTestRequiredAgain");
});

test("reports thrown connection tests and re-enables the test button", async () => {
  const operations = [];
  const ui = harness({ testImpl: async () => { throw new Error("connection failed"); }, operationStatus: {
    begin() { return { complete() { operations.push("complete"); }, fail(message) { operations.push(message); } }; },
  } });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await assert.rejects(ui.keys["#test-storage-area"].listeners.click(), /connection failed/u);
  assert.deepEqual(operations, ["storageTestFailed"]);
  assert.equal(ui.keys["#test-storage-area"].disabled, false);
});

test("does not persist if encryption or vault download preparation fails", async () => {
  const ui = harness({ persistFailure: true });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  await ui.keys["#save-storage-area"].listeners.click();
  assert.equal(ui.encrypted.length, 1);
  assert.equal(ui.list.children.length, 0);
  assert.match(ui.keys["#storage-area-error"].textContent, /offline/u);
});

test("shows a localized save error when encryption fails without an Error object", async () => {
  const ui = harness({ persistFailure: "empty" });
  ui.keys["#add-storage-area"].listeners.click(); fill(ui);
  await ui.keys["#test-storage-area"].listeners.click();
  await ui.keys["#save-storage-area"].listeners.click();
  assert.equal(ui.keys["#storage-area-error"].textContent, "storageSaveFailed: ");
});

test("checks every saved area on vault opening including disabled areas, continues after failure, and retries", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [
    { id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: true },
    { id: "two", name: "Two", bucket: "two-bucket", endpoint: "https://two.test", region: "x", enabled: false },
  ] } };
  const failedReport = { ...makeReport(false), cleanup: [{ key: "cleanupObject", state: "FAIL", details: "cleanup denied" }] };
  const ui = harness({ payload, outcomes: [failedReport, makeReport(), makeReport()] });
  await ui.manager.checkSavedAreas();
  assert.equal(ui.manager.getConnectionState("one").passed, false);
  assert.equal(ui.manager.getConnectionState("two").passed, true);
  const retry = ui.list.children[0].children.find((element) => element.textContent === "retryStorageTest");
  await retry.listeners.click();
  assert.equal(ui.manager.getConnectionState("one").passed, true);
});

test("continues opening checks after an unexpected thrown test error", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [
    { id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: false },
    { id: "two", name: "Two", bucket: "two-bucket", endpoint: "https://two.test", region: "x", enabled: true },
  ] } };
  const ui = harness({ payload, outcomes: [new Error("crypto unavailable"), makeReport()] });
  await ui.manager.checkSavedAreas();
  assert.equal(ui.manager.getConnectionState("one").passed, false);
  assert.equal(ui.manager.getConnectionState("two").passed, true);
});

test("keeps the vault open and explicitly marks saved areas without a bucket", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [{ id: "legacy", name: "Old", endpoint: "https://one.test", region: "x", enabled: true }] } };
  const ui = harness({ payload });
  await ui.manager.checkSavedAreas();
  assert.equal(ui.testConfigs.length, 0);
  assert.equal(ui.manager.getConnectionState("legacy").passed, false);
  assert.equal(ui.list.children[0].children[3].textContent, "storageBucketMissing");
});
test("checks saved areas when their optional status element is absent", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [{ id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: true }] } };
  const ui = harness({ payload, outcomes: [makeReport()] });
  const querySelector = ui.root.querySelector.bind(ui.root);
  ui.root.querySelector = (selector) => selector === '[data-connection="one"]' ? null : querySelector(selector);
  await ui.manager.checkSavedAreas();
  assert.equal(ui.manager.getConnectionState("one").passed, true);
});

test("tracks opening connection checks as vault operations and continues after one throws", async () => {
  const events = [];
  const payload = { vault: { name: "Archive", storageAreas: [
    { id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: true },
    { id: "two", name: "Two", bucket: "two-bucket", endpoint: "https://two.test", region: "x", enabled: false },
  ] } };
  const ui = harness({ payload, outcomes: [new Error("network error"), makeReport()], operationStatus: {
    begin(label) { events.push(label); return { complete(_message, options) { events.push(options.suppressSuccess ? "silent complete" : "complete"); }, fail() { events.push("failed"); } }; },
  }, testImpl(_area, options) {
    if (events.length === 1) throw new Error("network error");
    options.onStep({ key: "endpointAccess", state: "RUNNING" });
    options.onStep({ key: "endpointAccess", state: "PASS" });
    return makeReport();
  } });
  await ui.manager.checkSavedAreas();
  assert.deepEqual(events, ["storageTestOperation", "failed", "storageTestOperation", "silent complete"]);
  assert.equal(ui.manager.getConnectionState("two").passed, true);
});

test("persists enabled and disabled preferences while leaving connection state separate", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [{ id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: true }] } };
  const ui = harness({ payload });
  const toggle = ui.list.children[0].children.find((element) => element.textContent === "disableStorageArea");
  await toggle.listeners.click();
  assert.equal(payload.vault.storageAreas[0].enabled, false);
  assert.equal(ui.manager.getConnectionState("one"), undefined);
  assert.equal(ui.encrypted.length, 1);
  assert.equal(ui.list.children[0].children[3].textContent, "storageConnectionChecking");
});

test("restores an enabled preference when encrypted persistence fails", async () => {
  const payload = { vault: { name: "Archive", storageAreas: [
    { id: "one", name: "One", bucket: "one-bucket", endpoint: "https://one.test", region: "x", enabled: true },
    { id: "two", name: "Two", bucket: "two-bucket", endpoint: "https://two.test", region: "x", enabled: true },
  ], updatedAt: "previous-time" } };
  const operations = [];
  const ui = harness({ payload, persistFailure: true, operationStatus: { begin() { return { complete() { operations.push("complete"); }, fail() { operations.push("fail"); } }; } } });
  const toggle = ui.list.children[0].children.find((element) => element.textContent === "disableStorageArea");
  await toggle.listeners.click();
  assert.equal(payload.vault.storageAreas[0].enabled, true);
  assert.equal(ui.list.children[0].children[4].textContent, "disableStorageArea");
  assert.equal(payload.vault.storageAreas[1].enabled, true);
  assert.equal(payload.vault.updatedAt, "previous-time");
  assert.deepEqual(operations, ["fail"]);
});
