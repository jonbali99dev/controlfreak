// Packages the already-tested build for connector/API deployment. No upload or login.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, extname } from "node:path";
const output = process.argv[2];
if (!output)
  throw Error(
    "Usage: node scripts/prepare-owner-deploy.mjs /tmp/controlfreak-owner-deploy.json",
  );
const root = ".cloudflare/output/v1/workers/default";
const config = JSON.parse(
  await readFile(join(root, "worker.config.json"), "utf8"),
);
const production = process.env.CONTROLFREAK_DEPLOY_TARGET === "production";
const workerName = production ? "controlfreak" : "controlfreak-preview";
const host = workerName + ".jonbali99dev.workers.dev";
const previewDbId = "8aa84f6f-d56b-4289-a9a2-215c428df3b8";
const databaseId = production ? process.env.CONTROLFREAK_D1_ID : previewDbId;
if (!databaseId || (production && databaseId === previewDbId)) {
  throw Error("Set CONTROLFREAK_D1_ID to the production database UUID");
}
if (config.name !== workerName || config.assets?.runWorkerFirst !== true)
  throw Error("Unexpected build configuration");
const manifest = {};
const files = {};
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};
async function walk(relative = "") {
  for (const entry of await readdir(join(root, "assets", relative), {
    withFileTypes: true,
  })) {
    const path = join(relative, entry.name);
    if (entry.isDirectory()) await walk(path);
    else {
      const bytes = await readFile(join(root, "assets", path));
      const base64 = bytes.toString("base64");
      const hash = createHash("sha256")
        .update(base64 + extname(path).slice(1))
        .digest("hex")
        .slice(0, 32);
      manifest["/" + path] = { hash, size: bytes.length };
      files[hash] = {
        base64,
        mime: types[extname(path)] ?? "application/octet-stream",
        path: "/" + path,
      };
    }
  }
}
await walk();
const enableMcp = process.env.CONTROLFREAK_MCP_ENABLED === "1";
if (production && enableMcp)
  throw Error(
    "The standalone MCP endpoint is retired in production. Use controlfreak-control.",
  );
const oauthKvId = process.env.CONTROLFREAK_OAUTH_KV_ID;
const callback = process.env.CONTROLFREAK_MCP_REDIRECT_URI;
if (enableMcp && (!oauthKvId || !callback)) {
  throw Error("Supply this deployment’s OAuth KV ID and exact client callback");
}
const metadata = {
  main_module: "index.js",
  // Never remove live credentials when replacing code or static assets.
  keep_bindings: ["secret_text"],
  compatibility_date: config.compatibilityDate,
  compatibility_flags: config.compatibilityFlags ?? [],
  assets: {
    config: {
      not_found_handling: "single-page-application",
      run_worker_first: true,
    },
  },
  bindings: [
    {
      name: "DB",
      type: "d1",
      database_id: databaseId,
    },
    { name: "ASSETS", type: "assets" },
    { name: "AI", type: "ai" },
    { name: "AUTH_MODE", type: "plain_text", text: "passkey" },
    {
      name: "APP_ORIGIN",
      type: "plain_text",
      text: "https://" + host,
    },
    {
      name: "PASSKEY_RP_ID",
      type: "plain_text",
      text: host,
    },
    ...(enableMcp
      ? [
          { name: "OAUTH_KV", type: "kv_namespace", namespace_id: oauthKvId },
          { name: "MCP_ENABLED", type: "plain_text", text: "1" },
          { name: "MCP_REDIRECT_URI", type: "plain_text", text: callback },
        ]
      : []),
  ],
  observability: {
    enabled: true,
    traces: { enabled: true },
    redact_query_string: true,
  },
};
await writeFile(
  output,
  JSON.stringify({
    workerName: config.name,
    manifest,
    files,
    metadata,
    source: await readFile(join(root, "bundle/index.js"), "utf8"),
  }),
);
console.log(
  JSON.stringify({
    files: Object.keys(manifest).length,
    output,
    worker: config.name,
    privateAssetsRequireWorker: true,
  }),
);
