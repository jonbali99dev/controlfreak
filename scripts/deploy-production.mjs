/* global Blob, FormData, Headers */
// Deploys the packaged production build using Cloudflare's REST API.
// Intended for Cloudflare Workers Builds (reads CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID).
import { readFile } from "node:fs/promises";

const packagePath = process.argv[2] || "/tmp/controlfreak-production.json";
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) {
  throw Error(
    "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set to deploy.",
  );
}

const pkg = JSON.parse(await readFile(packagePath, "utf8"));
const workerConfig = JSON.parse(
  await readFile(
    ".cloudflare/output/v1/workers/default/worker.config.json",
    "utf8",
  ),
);
const apiBase = `https://api.cloudflare.com/client/v4/accounts/${accountId}`;

async function cfRequest(path, options = {}, bearer = apiToken) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${bearer}`);
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers,
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw Error(`Cloudflare API ${path} returned HTTP ${response.status}`);
  }
  if (!response.ok || json.success === false) {
    const detail = (json.errors || [])
      .map((entry) => `${entry.code}: ${entry.message}`)
      .join("; ");
    throw Error(
      `Cloudflare API ${path} failed (${response.status}): ${detail || "unknown error"}`,
    );
  }
  return json.result;
}

// 1. Upload only changed static assets via an assets upload session.
const session = await cfRequest(
  `/workers/scripts/${pkg.workerName}/assets-upload-session`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ manifest: pkg.manifest }),
  },
);

let completionJwt = session.jwt;
let uploadedAssets = 0;
for (const bucket of session.buckets || []) {
  const form = new FormData();
  for (const hash of bucket) {
    const file = pkg.files[hash];
    if (!file) throw Error(`Missing asset hash ${hash} in package`);
    form.append(hash, new Blob([file.base64], { type: file.mime }), hash);
    uploadedAssets++;
  }
  const uploaded = await cfRequest(
    `/workers/assets/upload?base64=true`,
    { method: "POST", body: form },
    completionJwt,
  );
  if (uploaded?.jwt) completionJwt = uploaded.jwt;
}

// 2. Upload Worker module with preserved secret_text bindings and worker-first assets.
const metadata = {
  ...pkg.metadata,
  assets: {
    ...pkg.metadata.assets,
    jwt: completionJwt,
  },
};
const workerForm = new FormData();
workerForm.append(
  "metadata",
  new Blob([JSON.stringify(metadata)], { type: "application/json" }),
);
workerForm.append(
  "index.js",
  new Blob([pkg.source], { type: "application/javascript+module" }),
  "index.js",
);

const deployed = await cfRequest(`/workers/scripts/${pkg.workerName}`, {
  method: "PUT",
  body: workerForm,
});

// 3. Sync scheduled cron triggers declared in cloudflare.config.ts.
const crons = (workerConfig.triggers || [])
  .filter((trigger) => trigger.type === "scheduled" && trigger.schedule)
  .map((trigger) => ({ cron: trigger.schedule }));

let syncedSchedules = [];
if (crons.length) {
  const result = await cfRequest(
    `/workers/scripts/${pkg.workerName}/schedules`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(crons),
    },
  );
  syncedSchedules = (result?.schedules || []).map((entry) => entry.cron);
}

console.log(
  JSON.stringify({
    ok: true,
    worker: pkg.workerName,
    etag: deployed?.etag ?? null,
    uploadedAssets,
    schedules: syncedSchedules,
  }),
);
