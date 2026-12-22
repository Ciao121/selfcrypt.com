import assert from "node:assert/strict";
import { test } from "node:test";
import { createStorageArea, endpointFingerprint, testStorageArea, updateStorageAreaEnabled } from "../src/storage-area.js";

const config = { name: "Archive", bucket: "user-bucket", endpoint: "https://s3.example.test", region: "eu-test-1", accessKeyId: "access", secretAccessKey: "secret" };
function response(status = 200, bytes) { return { ok: status >= 200 && status < 300, status, async arrayBuffer() { return bytes; } }; }
function harness(failAt = -1, mismatch = false) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    if ((Array.isArray(failAt) ? failAt : [failAt]).includes(calls.length - 1)) return response(403);
    if (options.method === "GET") {
      const body = calls.find((call) => call.options.method === "PUT").options.body;
      return response(200, mismatch ? new Uint8Array(1).buffer : body.slice().buffer);
    }
    return response();
  };
  return { calls, fetch, crypto: globalThis.crypto };
}

test("tests an existing bucket with HEAD, PUT, GET and DELETE only", async () => {
  const h = harness(); const steps = [];
  const report = await testStorageArea(config, { ...h, now: () => new Date("2026-01-02T03:04:05.000Z"), onStep: (step) => steps.push(step.key) });
  assert.equal(report.passed, true);
  assert.deepEqual(report.steps.map((step) => step.state), Array(5).fill("PASS"));
  assert.deepEqual(h.calls.map((call) => call.options.method), ["HEAD", "PUT", "GET", "DELETE"]);
  assert.ok(h.calls.every((call) => new URL(call.url).pathname === "/user-bucket" || new URL(call.url).pathname.startsWith("/user-bucket/")));
  assert.match(h.calls[0].options.headers.authorization, /^AWS4-HMAC-SHA256 Credential=access\//u);
  assert.equal(h.calls[0].options.headers["x-amz-date"], "20260102T030405Z");
  assert.equal(h.calls[1].options.body.length, 257);
  assert.deepEqual(report.cleanup.map((step) => [step.key, step.state]), [["cleanupObject", "PASS"]]);
  assert.ok(steps.includes("cleanupObject"));
});

test("encodes endpoint path segments using SigV4 URI rules", async () => {
  const h = harness(); await testStorageArea({ ...config, endpoint: "https://s3.example.test/base!path" }, h);
  assert.match(h.calls[0].url, /base%21path/u);
});

test("cleans the temporary object after access, upload, download, comparison and delete failures", async () => {
  for (const failAt of [0, 1, 2, 3]) {
    const h = harness(failAt); const report = await testStorageArea(config, h);
    assert.equal(report.passed, false);
    assert.deepEqual(report.cleanup.map((step) => step.state), failAt === 0 ? [] : [failAt === 3 ? "FAIL" : "PASS"]);
  }
  const h = harness(-1, true); const mismatch = await testStorageArea(config, h);
  assert.equal(mismatch.steps[3].state, "FAIL");
  assert.deepEqual(mismatch.cleanup.map((step) => step.state), ["PASS"]);
  const deleteFail = await testStorageArea(config, harness(3));
  assert.equal(deleteFail.passed, false);
  assert.equal(deleteFail.cleanup[0].state, "FAIL");
});

test("reports cleanup failure and continues with a stable diagnostic", async () => {
  const h = harness([3, 4]); const report = await testStorageArea(config, h);
  assert.equal(report.cleanup[0].state, "FAIL");
  assert.equal(report.passed, false);
  const thrown = await testStorageArea(config, { crypto: globalThis.crypto, async fetch() { throw undefined; } });
  assert.equal(thrown.steps[0].details, "requestFailed");
});

test("marks browser CORS blocks on access and object cleanup", async () => {
  const blockedAccess = await testStorageArea(config, { crypto: globalThis.crypto, async fetch() { throw new TypeError("Failed to fetch"); } });
  assert.equal(blockedAccess.steps[0].details, "corsBlocked");
  const emptyMessage = await testStorageArea(config, { crypto: globalThis.crypto, async fetch() { throw new Error(""); } });
  assert.equal(emptyMessage.steps[0].details, undefined);
  const calls = [];
  const progress = [];
  const blockedCleanup = await testStorageArea(config, { crypto: globalThis.crypto, onStep: (step) => progress.push(step), async fetch(url, options) {
    calls.push({ url, options });
    if (options.method === "GET") return { ok: true, arrayBuffer: async () => calls.find((call) => call.options.method === "PUT").options.body.slice().buffer };
    if (options.method === "DELETE") throw new TypeError("Failed to fetch");
    return { ok: true, status: 200 };
  } });
  assert.equal(blockedCleanup.cleanup[0].details, "corsBlocked");
  assert.equal(progress.at(-1).state, "FAIL");
});

test("uses fetch, crypto, and clock defaults", async () => {
  const original = globalThis.fetch; globalThis.fetch = harness().fetch;
  try { assert.equal((await testStorageArea(config)).passed, true); } finally { globalThis.fetch = original; }
});

test("stores bucket settings and models enabled preferences", () => {
  const area = createStorageArea({ ...config, bucket: " bucket " }, "area-1");
  assert.equal(area.bucket, "bucket"); assert.equal(area.enabled, true);
  assert.equal(updateStorageAreaEnabled(area, false).enabled, false);
  assert.notEqual(endpointFingerprint(config), endpointFingerprint({ ...config, bucket: "other" }));
});
