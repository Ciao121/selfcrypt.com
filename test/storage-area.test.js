import assert from "node:assert/strict";
import { test } from "node:test";
import { createStorageArea, endpointFingerprint, testStorageArea, updateStorageAreaEnabled } from "../src/storage-area.js";

const config = { name: "Archive", endpoint: "https://s3.example.test", region: "eu-test-1", accessKeyId: "access", secretAccessKey: "secret" };
function response(status = 200, body = "") {
  return { ok: status >= 200 && status < 300, status, async text() { return body; }, async arrayBuffer() { return new TextEncoder().encode(body).buffer; } };
}
function harness(failAt = -1, xml = true) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    if ((Array.isArray(failAt) ? failAt : [failAt]).includes(calls.length - 1)) return response(403);
    if (options.method === "GET" && new URL(url).searchParams.has("list-type")) {
      const key = new URL(url).searchParams.get("prefix");
      return response(200, xml ? `<ListBucketResult><Contents><Key>${key}</Key></Contents></ListBucketResult>` : "<ListBucketResult />");
    }
    if (options.method === "GET" && url.includes("selfcrypt-validation-")) return { ...response(), async arrayBuffer() { return optionsBody(calls, url); } };
    return response();
  };
  function optionsBody(allCalls, url) {
    const objectPath = new URL(url).pathname;
    return allCalls.find((call) => call.options.method === "PUT" && new URL(call.url).pathname === objectPath)?.options.body.slice().buffer;
  }
  const crypto = { subtle: globalThis.crypto.subtle, getRandomValues(bytes) { return globalThis.crypto.getRandomValues(bytes); } };
  return { fetch, crypto, calls };
}

test("runs the full S3 workflow, signs requests, and cleans temporary resources", async () => {
  const h = harness();
  const steps = [];
  const states = [];
  const report = await testStorageArea(config, { ...h, now: () => new Date("2026-01-02T03:04:05.000Z"), onStep: (step) => { steps.push(step.key); states.push(step.state); } });
  assert.equal(report.steps[5].state, "PASS", report.steps[5].details);
  assert.equal(report.passed, true);
  assert.deepEqual(report.steps.map((step) => step.state), Array(8).fill("PASS"));
  assert.deepEqual(steps, report.steps.slice(0, 6).flatMap((step) => [step.key, step.key]).concat(["deleteObject", "deleteBucket"]));
  assert.ok(states.includes("RUNNING"));
  assert.ok(states.includes("PASS"));
  assert.equal(h.calls.length, 7);
  assert.match(h.calls[0].options.headers.authorization, /^AWS4-HMAC-SHA256 Credential=access\//u);
  assert.equal(h.calls[0].options.headers["x-amz-date"], "20260102T030405Z");
  assert.match(h.calls[1].url, /selfcrypt-test-/u);
  assert.equal(h.calls[5].options.method, "DELETE");
  assert.equal(h.calls[6].options.method, "DELETE");
});

test("encodes endpoint path segments using the SigV4 URI rules", async () => {
  const h = harness();
  const report = await testStorageArea({ ...config, endpoint: "https://s3.example.test/base!path" }, h);
  assert.equal(report.passed, true);
  assert.match(h.calls[0].url, /base%21path/u);
});

test("uses the S3 default region bucket creation request", async () => {
  const h = harness();
  const report = await testStorageArea({ ...config, region: "us-east-1" }, h);
  assert.equal(report.passed, true);
  assert.equal(h.calls[1].options.body, undefined);
});

test("escapes region values in the temporary bucket request", async () => {
  const h = harness();
  await testStorageArea({ ...config, region: "region&name" }, h);
  assert.match(new TextDecoder().decode(h.calls[1].options.body), /region&amp;name/u);
});

test("uses the platform fetch, crypto, and clock defaults", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (options.method === "GET" && new URL(url).searchParams.has("list-type")) {
      return { ok: true, status: 200, text: async () => `<Key>${new URL(url).searchParams.get("prefix")}</Key>` };
    }
    if (options.method === "GET" && url.includes("selfcrypt-validation-")) {
      return { ok: true, status: 200, arrayBuffer: async () => calls.find((call) => call.options.method === "PUT" && new URL(call.url).pathname === new URL(url).pathname).options.body.slice().buffer };
    }
    return { ok: true, status: 200 };
  };
  try {
    const report = await testStorageArea(config);
    assert.equal(report.passed, true);
  } finally { globalThis.fetch = originalFetch; }
});

test("stops on upload failure and attempts cleanup for both possibly-created resources", async () => {
  const h = harness(2);
  const report = await testStorageArea(config, h);
  assert.equal(report.passed, false);
  assert.deepEqual(report.steps.slice(0, 3).map((step) => step.state), ["PASS", "PASS", "FAIL"]);
  assert.deepEqual(report.cleanup.map((step) => [step.key, step.state]), [["cleanupObject", "PASS"], ["cleanupBucket", "PASS"]]);
  assert.equal(h.calls.length, 5);
});

test("attempts bucket cleanup if bucket creation returns a failure", async () => {
  const h = harness(1);
  const report = await testStorageArea(config, h);
  assert.equal(report.steps[1].state, "FAIL");
  assert.deepEqual(report.cleanup.map((step) => step.key), ["cleanupBucket"]);
  assert.equal(h.calls.length, 3);
});

test("cleans both resources after a listing failure and reports each cleanup result", async () => {
  const h = harness(-1, false);
  const report = await testStorageArea(config, h);
  assert.equal(report.passed, false);
  assert.equal(report.steps[3].state, "FAIL");
  assert.deepEqual(report.cleanup.map((step) => step.key), ["cleanupObject", "cleanupBucket"]);
  assert.equal(h.calls.length, 6);
});

test("attempts bucket cleanup even when object cleanup fails", async () => {
  const h = harness(5);
  const report = await testStorageArea(config, h);
  assert.equal(report.passed, false);
  assert.equal(report.steps[6].state, "FAIL");
  assert.deepEqual(report.cleanup.map((step) => step.state), ["PASS", "PASS"]);
});

test("reports endpoint access failure without creating temporary resources", async () => {
  const h = harness(0);
  const report = await testStorageArea(config, h);
  assert.equal(report.steps[0].state, "FAIL");
  assert.equal(h.calls.length, 1);
  assert.deepEqual(report.cleanup, []);
});

test("stops the workflow if downloaded temporary bytes do not match", async () => {
  const h = harness();
  const original = h.fetch;
  h.fetch = async (url, options) => {
    if (new URL(url).searchParams.has("list-type")) return original(url, options);
    if (options.method === "GET" && url.includes("selfcrypt-validation-")) return { ok: true, status: 200, async arrayBuffer() { return new Uint8Array(256).buffer; } };
    return original(url, options);
  };
  const report = await testStorageArea(config, h);
  assert.equal(report.steps[4].state, "PASS", report.steps[4].details);
  assert.equal(report.steps[5].state, "FAIL");
  assert.deepEqual(report.cleanup.map((step) => step.key), ["cleanupObject", "cleanupBucket"]);
});

test("reports non-Error failures with a stable diagnostic message", async () => {
  const crypto = globalThis.crypto;
  const report = await testStorageArea(config, { crypto, async fetch() { throw undefined; } });
  assert.equal(report.steps[0].details, "requestFailed");
  const calls = [];
  const cleanupReport = await testStorageArea(config, { crypto, async fetch(_url, options) {
    calls.push({ url: _url, options });
    if (calls.length === 4) return { ok: true, status: 200, text: async () => `<Key>${new URL(_url).searchParams.get("prefix")}</Key>` };
    if (calls.length === 5) return { ok: true, status: 200, arrayBuffer: async () => calls.find((call) => call.options.method === "PUT" && new URL(call.url).pathname === new URL(_url).pathname).options.body.slice().buffer };
    if (calls.length === 6) return response(500);
    if (calls.length === 7) throw undefined;
    return { ok: true, status: 200 };
  } });
  assert.equal(cleanupReport.cleanup[0].details, "undefined");
});

test("uses the fallback diagnostic for an error during final deletion", async () => {
  const calls = [];
  const report = await testStorageArea(config, { crypto: globalThis.crypto, async fetch(url, options) {
    calls.push({ url, options });
    if (options.method === "GET" && new URL(url).searchParams.has("list-type")) return { ok: true, status: 200, text: async () => `<Key>${new URL(url).searchParams.get("prefix")}</Key>` };
    if (options.method === "GET" && url.includes("selfcrypt-validation-") && !new URL(url).searchParams.has("list-type")) {
      return { ok: true, status: 200, arrayBuffer: async () => calls.find((call) => call.options.method === "PUT" && new URL(call.url).pathname === new URL(url).pathname).options.body.slice().buffer };
    }
    if (calls.length === 6) throw undefined;
    return { ok: true, status: 200 };
  } });
  assert.equal(report.steps[6].details, "requestFailed");
});

test("reports cleanup failures after either final deletion and continues cleanup", async () => {
  const cleanupProgress = [];
  const objectDelete = await testStorageArea(config, { ...harness([5, 6]), onStep: (step) => cleanupProgress.push(step) });
  assert.equal(objectDelete.passed, false);
  assert.equal(objectDelete.steps[6].state, "FAIL");
  assert.deepEqual(objectDelete.cleanup.map((step) => step.state), ["FAIL", "PASS"]);
  assert.deepEqual(cleanupProgress.slice(-4).map((step) => step.state), ["RUNNING", "FAIL", "RUNNING", "PASS"]);
  assert.deepEqual(objectDelete.cleanup.map((step) => step.key), ["cleanupObject", "cleanupBucket"]);
  const bucketDelete = await testStorageArea(config, harness(6));
  assert.equal(bucketDelete.passed, false);
  assert.equal(bucketDelete.steps[7].state, "FAIL");
  assert.deepEqual(bucketDelete.cleanup.map((step) => step.key), ["cleanupBucket"]);
});

test("models enabled preference and invalidates endpoint fingerprints after credential changes", () => {
  const area = createStorageArea(config, "area-1");
  assert.equal(area.enabled, true);
  const disabled = updateStorageAreaEnabled(area, false);
  assert.equal(disabled.enabled, false);
  assert.equal(area.enabled, true);
  assert.notEqual(endpointFingerprint(config), endpointFingerprint({ ...config, secretAccessKey: "changed" }));
  assert.equal(updateStorageAreaEnabled(disabled, true).enabled, true);
});
