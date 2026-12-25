import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateFragmentation, initializeFragmentationSettings, renderProviderStatus } from "../src/fragmentation-settings.js";

class Element {
  constructor(value = "") {
    this.value = value;
    this.textContent = "";
    this.children = [];
    this.listeners = {};
    this.files = [];
    this.hidden = false;
  }
  addEventListener(name, listener) { this.listeners[name] = listener; }
  replaceChildren(...children) { this.children = children; }
  append(...children) { this.children.push(...children); }
  querySelector(selector) { return this.elements[selector]; }
}

function makeHarness({ providers = null } = {}) {
  const root = new Element();
  root.elements = {
    "#total-fragments": new Element("4"),
    "#recovery-threshold": new Element("3"),
    "#total-fragments-value": new Element(),
    "#recovery-threshold-value": new Element(),
    "#fragmentation-summary": new Element(),
    "#fragmentation-overhead": new Element(),
    "#fragmentation-file-estimates": new Element(),
    "#fragmentation-files": new Element(),
    "#provider-count": new Element(),
    "#provider-status-list": new Element(),
  };
  const translate = (key) => ({
    providerCountUnavailable: "Available providers: unavailable",
    providerCount: "Available providers: {count}",
    providerAssignedFragments: "Assigned: {count}",
    providerUploadedFragments: "Uploaded: {count}",
    fragmentationSummary: "{n} total · {k} needed · {missing} can be missing",
    fragmentationOverhead: "N/K {ratio}; +{extra}%; {total}% total",
    fragmentationFileEstimate: "{name}: {original} → {estimated}",
    fragmentationTotalEstimate: "{count} files: {original} → {estimated}",
  })[key];
  const documentObject = { documentElement: { lang: "en" }, createElement: () => new Element() };
  const settings = initializeFragmentationSettings({ root, documentObject, translate, getProviders: () => providers });
  return { root, elements: root.elements, settings };
}

test("estimates N/K overhead and per-file and aggregate sizes", () => {
  const estimate = estimateFragmentation([{ name: "one.bin", size: 300 }, { name: "two.bin", size: 600 }], 4, 3);
  assert.equal(estimate.ratio, 4 / 3);
  assert.equal(Math.round(estimate.extraPercent * 10) / 10, 33.3);
  assert.equal(Math.round(estimate.totalPercent * 10) / 10, 133.3);
  assert.deepEqual(estimate.files.map(({ estimatedSize }) => estimatedSize), [400, 800]);
  assert.equal(estimate.originalTotal, 900);
  assert.equal(estimate.estimatedTotal, 1200);
});

test("starts at N=4 and K=3 and shows provider status as unavailable without service data", () => {
  const ui = makeHarness();
  assert.deepEqual(ui.settings.getSettings(), { totalFragments: 4, recoveryThreshold: 3 });
  assert.equal(ui.elements["#fragmentation-summary"].textContent, "4 total · 3 needed · 1 can be missing");
  assert.equal(ui.elements["#fragmentation-overhead"].textContent, "N/K 1.3; +33.3%; 133.3% total");
  assert.equal(ui.elements["#provider-count"].textContent, "Available providers: unavailable");
  assert.deepEqual(ui.elements["#provider-status-list"].children, []);
});

test("clamps K when N decreases and leaves K unchanged when N increases", () => {
  const ui = makeHarness();
  ui.elements["#total-fragments"].value = "3";
  ui.elements["#total-fragments"].listeners.input();
  assert.deepEqual(ui.settings.getSettings(), { totalFragments: 3, recoveryThreshold: 2 });
  assert.equal(ui.elements["#recovery-threshold"].max, "2");
  ui.elements["#total-fragments"].value = "8";
  ui.elements["#total-fragments"].listeners.input();
  assert.deepEqual(ui.settings.getSettings(), { totalFragments: 8, recoveryThreshold: 2 });
});

test("updates estimates from selected files and follows K changes", () => {
  const ui = makeHarness();
  const files = ui.elements["#fragmentation-files"];
  files.files = [{ name: "one.bin", size: 300 }, { name: "two.bin", size: 600 }];
  files.listeners.change();
  assert.equal(ui.elements["#fragmentation-file-estimates"].hidden, false);
  assert.deepEqual(ui.elements["#fragmentation-file-estimates"].children.map((line) => line.textContent), [
    "one.bin: 300 B → 400 B",
    "two.bin: 600 B → 800 B",
    "2 files: 900 B → 1,200 B",
  ]);
  ui.elements["#recovery-threshold"].value = "2";
  ui.elements["#recovery-threshold"].listeners.input();
  assert.equal(ui.settings.getEstimate().estimatedTotal, 1800);
  files.files = [];
  files.listeners.change();
  assert.equal(ui.elements["#fragmentation-file-estimates"].hidden, true);
  assert.deepEqual(ui.settings.getEstimate().files, []);
});

test("renders provider count and assigned and uploaded fragment counts from supplied data", () => {
  const ui = makeHarness({ providers: [
    { name: "Provider A", assignedFragments: 2, uploadedFragments: 1 },
    { name: "Provider B", assignedFragments: 2, uploadedFragments: 2 },
  ] });
  assert.equal(ui.elements["#provider-count"].textContent, "Available providers: 2");
  assert.deepEqual(ui.elements["#provider-status-list"].children.map((card) => card.children.map((line) => line.textContent)), [
    ["Provider A", "Assigned: 2", "Uploaded: 1"],
    ["Provider B", "Assigned: 2", "Uploaded: 2"],
  ]);
});

test("reports a real zero-provider service response without creating provider cards", () => {
  const countElement = new Element();
  const listElement = new Element();
  renderProviderStatus({ countElement, listElement, providers: [], documentObject: { createElement: () => new Element() }, translate: (key) => key === "providerCount" ? "Available providers: {count}" : key });
  assert.equal(countElement.textContent, "Available providers: 0");
  assert.deepEqual(listElement.children, []);
});
