// Loopback-only integration harness. Never deploy this fixture signer or its keys.
import { Miniflare } from "miniflare";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
const keys = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(keys.publicKey)), kid: "e2e-fixture" };
const issuer = "http://127.0.0.1:4319";
let ready = false;
const issuerServer = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/cdn-cgi/access/certs")
    res.end(JSON.stringify({ keys: [jwk] }));
  else if (req.url === "/token") {
    const token = await new SignJWT({ email: "owner@example.test" })
      .setProtectedHeader({ alg: "RS256", kid: "e2e-fixture" })
      .setIssuer(issuer)
      .setAudience("e2e")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(keys.privateKey);
    res.end(JSON.stringify({ token }));
  } else if (req.url === "/reset-passkeys" && req.method === "POST" && ready) {
    await resetPasskeyAuth();
    res.end(JSON.stringify({ ok: true }));
  } else {
    res.statusCode = ready ? 200 : 503;
    res.end(JSON.stringify({ ready }));
  }
});
await new Promise((resolve) => issuerServer.listen(4319, "127.0.0.1", resolve));
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const runtimeOptions = {
  host: "127.0.0.1",
  port: 3000,
  modules: true,
  script: await readFile(
    ".cloudflare/output/v1/workers/default/bundle/index.js",
    "utf8",
  ),
  compatibilityDate: "2026-07-30",
  compatibilityFlags: ["nodejs_compat"],
  d1Databases: ["DB", "INBOX"],
  bindings: {
    ACCESS_TEAM_DOMAIN: issuer,
    ACCESS_AUD: "e2e",
    OWNER_EMAIL: "owner@example.test",
  },
  serviceBindings: {
    ASSETS: async (request) => {
      const pathname = new URL(request.url).pathname;
      const path = pathname === "/" ? "/index.html" : pathname;
      const file = resolve(
        ".cloudflare/output/v1/workers/default/assets",
        "." + path,
      );
      if (
        !file.startsWith(
          resolve(".cloudflare/output/v1/workers/default/assets") + "/",
        )
      )
        return new Response("Not found", { status: 404 });
      try {
        return new Response(await readFile(file), {
          headers: {
            "Content-Type": mime[extname(file)] || "application/octet-stream",
          },
        });
      } catch {
        return new Response(
          await readFile(
            ".cloudflare/output/v1/workers/default/assets/index.html",
          ),
          {
            headers: { "Content-Type": "text/html" },
          },
        );
      }
    },
  },
};
const mf = new Miniflare(runtimeOptions);
const passkeyMf = new Miniflare({
  ...runtimeOptions,
  port: 3001,
  kvNamespaces: ["OAUTH_KV"],
  bindings: {
    AUTH_MODE: "passkey",
    APP_ORIGIN: "http://localhost:3001",
    PASSKEY_RP_ID: "localhost",
    MCP_ENABLED: "1",
    MCP_REDIRECT_URI: "https://client.example.test/callback",
  },
});
const passkeyDb = await passkeyMf.getD1Database("DB");
for (const migration of [
  "0001_lists.sql",
  "0002_imports.sql",
  "0003_passkeys.sql",
  "0004_mcp_connections.sql",
]) {
  await passkeyDb.exec(
    (await readFile("migrations/" + migration, "utf8"))
      .split("\n")
      .filter((x) => !x.startsWith("--"))
      .join(" "),
  );
}
async function resetPasskeyAuth() {
  await passkeyDb.exec(
    "DELETE FROM mcp_connections; DELETE FROM auth_sessions; DELETE FROM auth_credentials; DELETE FROM auth_challenges; DELETE FROM auth_rate; UPDATE auth_owner SET auth_version=0,bootstrap_hash=NULL,bootstrap_expires=0,recovery_hash=NULL;",
  );
  await passkeyDb
    .prepare(
      "UPDATE auth_owner SET bootstrap_hash=?,bootstrap_expires=? WHERE id=1",
    )
    .bind(
      createHash("sha256")
        .update("synthetic-passkey-bootstrap-code")
        .digest("hex"),
      Date.now() + 3600000,
    )
    .run();
}
await resetPasskeyAuth();
const db = await mf.getD1Database("DB");
for (const migration of ["0001_lists.sql", "0002_imports.sql"]) {
  await db.exec(
    (await readFile("migrations/" + migration, "utf8"))
      .split("\n")
      .filter((x) => !x.startsWith("--"))
      .join(" "),
  );
}
const inbox = await mf.getD1Database("INBOX");
await inbox.exec(
  (await readFile("migrations-inbox/0001_inbox.sql", "utf8")).replaceAll(
    "\n",
    " ",
  ),
);
await inbox
  .prepare("INSERT INTO inbox_requests(id,payload) VALUES (?,?)")
  .bind(
    "65dc203b-9a88-4885-826b-6becb57e4428",
    JSON.stringify({
      destinationId: "inbox-groceries",
      batch: {
        version: 1,
        operations: [
          { op: "shopping.add", title: "Inbox tomatoes", quantity: "4" },
        ],
      },
    }),
  )
  .run();
await mf.ready;
await passkeyMf.ready;
ready = true;
console.log(
  "Authenticated synthetic preview ready on loopback port 3000. Fixture issuer on 4319.",
);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  issuerServer.closeAllConnections();
  issuerServer.close();
  await mf.dispose();
  await passkeyMf.dispose();
  process.exit(0);
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
