const encoder = new TextEncoder();
const DAY = "aws4_request";

function hex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function encodePath(value) {
  return value.split("/").map((part) => encodeURIComponent(part).replace(/[!'()*]/gu, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/gu, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" })[character]);
}

async function digest(bytes, cryptoApi) {
  return new Uint8Array(await cryptoApi.subtle.digest("SHA-256", bytes));
}

async function hmac(key, value, cryptoApi) {
  const cryptoKey = await cryptoApi.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await cryptoApi.subtle.sign("HMAC", cryptoKey, encoder.encode(value)));
}

function timestamp(date) {
  const iso = date.toISOString();
  return `${iso.slice(0, 10).replaceAll("-", "")}T${iso.slice(11, 19).replaceAll(":", "")}Z`;
}

async function signedRequest(config, method, path, query, body, fetchApi, cryptoApi, now) {
  const endpoint = new URL(config.endpoint);
  const endpointPath = endpoint.pathname.split("/").map((part) => encodePath(part)).join("/");
  const canonicalUri = `${endpointPath.replace(/\/$/u, "")}/${encodePath(path)}`;
  const canonicalQuery = [...query.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  const host = endpoint.host;
  const date = timestamp(now());
  const shortDate = date.slice(0, 8);
  const payloadHash = hex(await digest(body ?? new Uint8Array(), cryptoApi));
  const headers = { host, "x-amz-content-sha256": payloadHash, "x-amz-date": date };
  const canonicalHeaders = Object.keys(headers).sort().map((key) => `${key}:${headers[key]}\n`).join("");
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonical = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${shortDate}/${config.region}/s3/${DAY}`;
  const stringToSign = `AWS4-HMAC-SHA256\n${date}\n${scope}\n${hex(await digest(encoder.encode(canonical), cryptoApi))}`;
  const dateKey = await hmac(encoder.encode(`AWS4${config.secretAccessKey}`), shortDate, cryptoApi);
  const regionKey = await hmac(dateKey, config.region, cryptoApi);
  const serviceKey = await hmac(regionKey, "s3", cryptoApi);
  const signingKey = await hmac(serviceKey, DAY, cryptoApi);
  const signature = hex(await hmac(signingKey, stringToSign, cryptoApi));
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const url = `${endpoint.origin}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ""}`;
  return fetchApi(url, { method, headers, body: body?.length ? body : undefined });
}

function assertOk(response, operation) {
  if (!response.ok) throw new Error(`${operation}:${response.status}`);
}

function uniqueBucket(cryptoApi, now) {
  const random = cryptoApi.getRandomValues(new Uint8Array(12));
  return `selfcrypt-test-${now().getTime().toString(36)}-${hex(random)}`;
}

export async function testStorageArea(config, options = {}) {
  const fetchApi = options.fetch ?? globalThis.fetch;
  const cryptoApi = options.crypto ?? globalThis.crypto;
  const now = options.now ?? (() => new Date());
  const steps = ["endpointAccess", "createBucket", "uploadObject", "listObject", "downloadObject", "compareBytes", "deleteObject", "deleteBucket"]
    .map((key) => ({ key, state: "pending" }));
  const report = (step, state, details) => {
    step.state = state;
    if (details) step.details = details;
    options.onStep?.({ ...step });
  };
  const bucket = uniqueBucket(cryptoApi, now);
  const objectKey = `selfcrypt-validation-${hex(cryptoApi.getRandomValues(new Uint8Array(12)))}`;
  const sample = cryptoApi.getRandomValues(new Uint8Array(257));
  let bucketCreated = false;
  let objectCreated = false;
  let downloaded;
  let failure = false;
  for (const step of steps.slice(0, 6)) {
    report(step, "RUNNING");
    try {
      if (step.key === "endpointAccess") {
        const response = await signedRequest(config, "GET", "", new URLSearchParams(), undefined, fetchApi, cryptoApi, now);
        assertOk(response, "access");
      } else if (step.key === "createBucket") {
        const body = encoder.encode(`<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${escapeXml(config.region)}</LocationConstraint></CreateBucketConfiguration>`);
        bucketCreated = true;
        const response = await signedRequest(config, "PUT", bucket, new URLSearchParams(), config.region === "us-east-1" ? undefined : body, fetchApi, cryptoApi, now);
        assertOk(response, "createBucket");
      } else if (step.key === "uploadObject") {
        objectCreated = true;
        const response = await signedRequest(config, "PUT", `${bucket}/${objectKey}`, new URLSearchParams(), sample, fetchApi, cryptoApi, now);
        assertOk(response, "uploadObject");
      } else if (step.key === "listObject") {
        const response = await signedRequest(config, "GET", bucket, new URLSearchParams([["list-type", "2"], ["prefix", objectKey]]), undefined, fetchApi, cryptoApi, now);
        assertOk(response, "listObject");
        const xml = await response.text();
        if (!xml.includes(`<Key>${objectKey}</Key>`)) throw new Error("objectNotListed");
      } else if (step.key === "downloadObject") {
        const response = await signedRequest(config, "GET", `${bucket}/${objectKey}`, new URLSearchParams(), undefined, fetchApi, cryptoApi, now);
        assertOk(response, "downloadObject");
        downloaded = new Uint8Array(await response.arrayBuffer());
      } else if (step.key === "compareBytes") {
        if (downloaded.length !== sample.length || sample.some((byte, index) => byte !== downloaded[index])) throw new Error("bytesMismatch");
      }
      report(step, "PASS");
    } catch (error) {
      failure = true;
      report(step, "FAIL", error?.message ?? "requestFailed");
      break;
    }
  }
  if (!failure) {
    for (const step of steps.slice(6)) {
      try {
        const path = step.key === "deleteObject" ? `${bucket}/${objectKey}` : bucket;
        const response = await signedRequest(config, "DELETE", path, new URLSearchParams(), undefined, fetchApi, cryptoApi, now);
        assertOk(response, step.key);
        if (step.key === "deleteObject") objectCreated = false;
        if (step.key === "deleteBucket") bucketCreated = false;
        report(step, "PASS");
      } catch (error) {
        failure = true;
        report(step, "FAIL", error?.message ?? "requestFailed");
        break;
      }
    }
  }
  const cleanup = [];
  if (objectCreated) cleanup.push(["cleanupObject", `${bucket}/${objectKey}`]);
  if (bucketCreated) cleanup.push(["cleanupBucket", bucket]);
  const cleanupResults = [];
  for (const [key, path] of cleanup) {
    options.onStep?.({ key, state: "RUNNING" });
    try {
      const response = await signedRequest(config, "DELETE", path, new URLSearchParams(), undefined, fetchApi, cryptoApi, now);
      assertOk(response, key);
      cleanupResults.push({ key, state: "PASS" });
      options.onStep?.({ key, state: "PASS" });
    } catch (error) {
      cleanupResults.push({ key, state: "FAIL", details: String(error) });
      options.onStep?.({ key, state: "FAIL", details: String(error) });
    }
  }
  return { passed: !failure && cleanupResults.length === 0, steps, cleanup: cleanupResults };
}

export function createStorageArea(config, id) {
  return { id, name: config.name.trim(), endpoint: config.endpoint.trim(), region: config.region.trim(), accessKeyId: config.accessKeyId.trim(), secretAccessKey: config.secretAccessKey, enabled: true };
}

export function updateStorageAreaEnabled(area, enabled) {
  return { ...area, enabled: Boolean(enabled) };
}

export function endpointFingerprint(config) {
  return [config.endpoint.trim(), config.region.trim(), config.accessKeyId.trim(), config.secretAccessKey].join("\u0000");
}
