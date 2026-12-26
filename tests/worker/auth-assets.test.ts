import { expect, it } from "vitest";
import { passkeyPage, safeAuthAsset } from "../../src/worker/passkey-page";
it("never forwards the private SPA shell as a public authentication asset", async () => {
  for (const path of ["/auth/webauthn.js", "/favicon.ico", "/icons/app.svg"]) {
    const response = await safeAuthAsset(
      new Response("PRIVATE_APP_SHELL", {
        headers: { "Content-Type": "text/html" },
      }),
      path,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("PRIVATE_APP_SHELL");
  }
});
it("serves only successful JS, CSS, and icon auth assets with matching MIME types", async () => {
  const cases: Array<[string, string]> = [
    ["/auth/client.js", "text/javascript"],
    ["/auth/login.css", "text/css"],
    ["/icons/app.svg", "image/svg+xml"],
    ["/icons/apple-touch-icon.png", "image/png"],
    ["/icons/app-192.png", "image/png"],
    ["/icons/app-512.png", "image/png"],
    ["/favicon.ico", "image/x-icon"],
  ];
  for (const [path, mime] of cases) {
    expect(
      (
        await safeAuthAsset(
          new Response("valid", {
            headers: { "Content-Type": mime },
          }),
          path,
        )
      ).status,
    ).toBe(200);
  }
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
  expect(passkeyPage).toContain('href="/icons/app.svg?v=2"');
  expect(passkeyPage).toContain('href="/icons/app-192.png?v=2"');
  expect(passkeyPage).toContain('href="/icons/apple-touch-icon.png?v=2"');
});
