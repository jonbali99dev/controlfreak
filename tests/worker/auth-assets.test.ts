import { expect, it } from "vitest";
import { safeAuthAsset } from "../../src/worker/passkey-page";
it("never forwards the private SPA shell as a public authentication asset", async () => {
  const response = await safeAuthAsset(
    new Response("PRIVATE_APP_SHELL", {
      headers: { "Content-Type": "text/html" },
    }),
    "/auth/webauthn.js",
  );
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("PRIVATE_APP_SHELL");
});
it("serves only successful JS and CSS auth assets", async () => {
  expect(
    (
      await safeAuthAsset(
        new Response("valid", {
          headers: { "Content-Type": "text/javascript" },
        }),
        "/auth/client.js",
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await safeAuthAsset(
        new Response("missing", {
          status: 404,
          headers: { "Content-Type": "text/javascript" },
        }),
        "/auth/client.js",
      )
    ).status,
  ).toBe(503);
});
