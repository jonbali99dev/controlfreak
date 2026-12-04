import { test, expect } from "@playwright/test";
const origin = "http://localhost:3001";
test.beforeEach(async () => {
  expect(
    (await fetch("http://127.0.0.1:4319/reset-passkeys", { method: "POST" }))
      .ok,
  ).toBe(true);
});
test("native passkey enrollment, replay denial, logout/login, recovery and shopping import", async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const denied = await page.request.get(origin + "/api/v1/workspace");
  expect(denied.status()).toBe(401);
  expect(
    (
      await page.request.get(origin + "/manifests/shopping.webmanifest")
    ).status(),
  ).toBe(401);
  let enrollment: unknown;
  page.on("request", (r) => {
    if (r.url() === origin + "/api/v1/auth/register/verify")
      enrollment = r.postDataJSON();
  });
  await page.goto(origin + "/shopping");
  await expect(
    page.getByRole("heading", { name: "Unlock Controlfreak" }),
  ).toBeVisible();
  await page
    .getByLabel("Setup or recovery code")
    .fill("synthetic-passkey-bootstrap-code");
  await page
    .getByRole("button", { name: "Create owner passkey", exact: true })
    .click();
  await expect(page.getByLabel("New recovery code")).toBeVisible();
  const recovery = await page.getByLabel("New recovery code").inputValue();
  expect(recovery.length).toBeGreaterThanOrEqual(40);
  const replay = await page.request.post(
    origin + "/api/v1/auth/register/verify",
    { data: enrollment, headers: { Origin: origin } },
  );
  expect(replay.status()).toBe(400);
  expect((await replay.json()).code).toBe("CHALLENGE_EXPIRED");
  await page.getByLabel("I saved my recovery code").check();
  await page
    .getByRole("button", { name: "Open Controlfreak", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Shopping", exact: true }),
  ).toBeVisible();
  const session = (await context.cookies(origin)).find(
    (cookie) => cookie.name === "__Host-controlfreak",
  );
  expect(session).toBeDefined();
  expect(session!.expires - Date.now() / 1000).toBeGreaterThan(7 * 86400 - 60);
  expect(session!.expires - Date.now() / 1000).toBeLessThanOrEqual(7 * 86400);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Shopping", exact: true }),
  ).toBeVisible();
  let releaseLogout!: () => void;
  let logoutStarted!: () => void;
  const pendingLogout = new Promise<void>((resolve) => {
    releaseLogout = resolve;
  });
  const startedLogout = new Promise<void>((resolve) => {
    logoutStarted = resolve;
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    logoutStarted();
    await pendingLogout;
    await route.continue();
  });
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm sign out", exact: true })
    .click();
  await startedLogout;
  await expect(
    page.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Sign out?" })).toBeVisible();
  releaseLogout();
  await expect(
    page.getByRole("heading", { name: "Unlock Controlfreak" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign in with passkey", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Shopping", exact: true }),
  ).toBeVisible();
  const oldCookie = (await context.cookies(origin)).find(
    (x) => x.name === "__Host-controlfreak",
  )!;
  expect(oldCookie.httpOnly).toBe(true);
  expect(oldCookie.secure).toBe(true);
  expect(oldCookie.sameSite).toBe("Strict");
  const seed = await page.request.post(origin + "/api/v1/batches", {
    headers: { Origin: origin, "Idempotency-Key": "passkey-list" },
    data: {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "passkey-groceries",
          data: { title: "Passkey groceries", kind: "shopping" },
        },
      ],
    },
  });
  expect(seed.status()).toBe(200);
  await page.reload();
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await page
    .getByLabel("Destination", { exact: true })
    .selectOption("passkey-groceries");
  await page.getByLabel("JSON batch").fill(
    JSON.stringify({
      version: 1,
      operations: [
        { op: "shopping.add", title: "Passkey milk", quantity: "2 L" },
      ],
    }),
  );
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved 1 additions");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const liveOldSession = await page.request.get(origin + "/api/v1/workspace", {
    headers: { Cookie: `__Host-controlfreak=${oldCookie.value}` },
  });
  expect(liveOldSession.status()).toBe(200);
  await page.goto(origin + "/auth?returnTo=/shopping");
  await page.getByText("Set up or recover access", { exact: true }).click();
  await page.getByLabel("Use a recovery code").check();
  await page.getByLabel("Setup or recovery code").fill(recovery);
  await page
    .getByRole("button", { name: "Replace lost passkey", exact: true })
    .click();
  await expect(page.getByLabel("New recovery code")).toBeVisible();
  expect(await page.getByLabel("New recovery code").inputValue()).not.toBe(
    recovery,
  );
  const stale = await page.request.get(origin + "/api/v1/workspace", {
    headers: { Cookie: `__Host-controlfreak=${oldCookie.value}` },
  });
  expect(stale.status()).toBe(401);
  const used = await page.request.post(
    origin + "/api/v1/auth/register/options",
    { headers: { Origin: origin }, data: { mode: "recovery", code: recovery } },
  );
  expect(used.status()).toBe(401);
  await page.getByLabel("I saved my recovery code").check();
  await page
    .getByRole("button", { name: "Open Controlfreak", exact: true })
    .click();
  await page
    .locator(".tabs")
    .getByRole("button", { name: "Passkey groceries", exact: true })
    .click();
  await expect(page.getByText("Passkey milk", { exact: true })).toHaveCount(1);
  await page.screenshot({
    path: "test-results/passkey-shopping.png",
    fullPage: true,
  });
});

test("retains a working sign-in after a committed enrollment response is lost", async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(origin + "/auth?returnTo=/shopping");
  await page
    .getByLabel("Setup or recovery code")
    .fill("synthetic-passkey-bootstrap-code");
  await page.route("**/api/v1/auth/register/verify", async (route) => {
    await route.fetch();
    await route.abort("failed");
  });
  await page
    .getByRole("button", { name: "Create owner passkey", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Connection unavailable");
  await expect(
    page.getByRole("button", { name: "Sign in with passkey", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign in with passkey", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Shopping", exact: true }),
  ).toBeVisible();
});
test("unavailable auth status never claims that the owner is unenrolled", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/status", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"code":"INTERNAL_ERROR"}',
    }),
  );
  await page.goto(origin + "/auth");
  await expect(page.getByRole("alert")).toContainText("Connection unavailable");
  await expect(
    page.getByRole("button", { name: "Sign in with passkey", exact: true }),
  ).toBeVisible();
});
