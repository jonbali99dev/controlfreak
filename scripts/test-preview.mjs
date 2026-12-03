// Loopback-only integration harness. Never deploy this fixture signer or its keys.
import { Miniflare } from "miniflare";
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
const mf = new Miniflare({
  host: "127.0.0.1",
  port: 3000,
  modules: true,
  script: await readFile(
    ".cloudflare/output/v1/workers/default/bundle/index.js",
    "utf8",
  ),
  compatibilityDate: "2026-07-30",
  d1Databases: ["DB"],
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
});
const db = await mf.getD1Database("DB");
for (const migration of ["0001_lists.sql", "0002_imports.sql"]) {
  await db.exec(
    (await readFile("migrations/" + migration, "utf8"))
      .split("\n")
      .filter((x) => !x.startsWith("--"))
      .join(" "),
  );
}
await mf.ready;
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
  process.exit(0);
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
