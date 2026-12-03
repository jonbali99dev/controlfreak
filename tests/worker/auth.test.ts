import { expect, it } from "vitest";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import { createServer } from "node:http";
import { browserActor } from "../../src/worker/browser-auth";
it("rejectsUnauthorizedDirectApiAccess", async () => {
  const keys = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: "fixture" };
  const server = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("address");
  const issuer = `http://127.0.0.1:${address.port}`;
  const env = {
    ACCESS_TEAM_DOMAIN: issuer,
    ACCESS_AUD: "test-audience",
    OWNER_EMAIL: "owner@example.test",
  };
  const sign = (email: string, exp: number, aud = "test-audience") =>
    new SignJWT({ email })
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setIssuer(issuer)
      .setAudience(aud)
      .setExpirationTime(exp)
      .sign(keys.privateKey);
  try {
    await expect(
      browserActor(new Request("http://127.0.0.1/api/v1/workspace"), env),
    ).rejects.toThrow("UNAUTHENTICATED");
    for (const [email, exp, aud] of [
      ["other@example.test", Date.now() / 1000 + 120, "test-audience"],
      ["owner@example.test", 1, "test-audience"],
      ["owner@example.test", Date.now() / 1000 + 120, "wrong"],
    ] as const) {
      const jwt = await sign(email, exp, aud);
      await expect(
        browserActor(
          new Request("http://127.0.0.1/api/v1/workspace", {
            headers: { "Cf-Access-Jwt-Assertion": jwt },
          }),
          env,
        ),
      ).rejects.toThrow();
    }
    const jwt = await sign("owner@example.test", Date.now() / 1000 + 120);
    const ownerRequest = new Request("http://127.0.0.1/api/v1/workspace", {
      headers: { "Cf-Access-Jwt-Assertion": jwt },
    });
    await expect(
      browserActor(ownerRequest, { ...env, AUTH_MODE: "" }),
    ).rejects.toThrow("AUTH_NOT_CONFIGURED");
    await expect(
      browserActor(ownerRequest, {
        ...env,
        APP_ORIGIN: "https://preview.example.test",
        PASSKEY_RP_ID: "preview.example.test",
      }),
    ).rejects.toThrow("AUTH_NOT_CONFIGURED");

    expect(
      (
        await browserActor(
          new Request("http://127.0.0.1/api/v1/workspace", {
            headers: { "Cf-Access-Jwt-Assertion": jwt },
          }),
          env,
        )
      ).id,
    ).toBe("owner@example.test");
    await expect(
      browserActor(
        new Request("https://external.test/api/v1/workspace", {
          headers: { "Cf-Access-Jwt-Assertion": jwt },
        }),
        env,
      ),
    ).rejects.toThrow();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
