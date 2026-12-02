import { test, expect } from "@playwright/test";
async function authenticate(
  context: import("@playwright/test").BrowserContext,
) {
  const r = await fetch("http://127.0.0.1:4319/token");
  const { token } = (await r.json()) as { token: string };
  await context.addCookies([
    {
      name: "CF_Authorization",
      value: token,
      url: "http://127.0.0.1:3000",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
test.beforeEach(async ({ context }) => authenticate(context));
test("sharesUpdatesAcrossEntryRoutes", async ({ page }) => {
  await page.goto("/todo");
  await expect(
    page.getByRole("heading", { name: "To Do", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("House");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "New sublist", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Calls");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByPlaceholder("What needs doing?").fill("Call the workshop");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await page
    .getByRole("button", { name: "Edit Call the workshop", exact: true })
    .click();
  await page.getByLabel("Due date", { exact: true }).fill("2026-12-03");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /^All tasks/ }).click();
  await expect(
    page.getByText("Call the workshop", { exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole("checkbox", { name: "Complete Call the workshop", exact: true })
    .check();
  await expect(page.getByRole("button", { name: /^All tasks/ })).toContainText(
    "0",
  );
  await page
    .getByRole("button", { name: "Edit Call the workshop", exact: true })
    .click();
  await page.getByLabel("Move to list").selectOption({ label: "House" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "Edit Call the workshop", exact: true })
    .click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(
    page.getByText("Call the workshop", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: "Restore Call the workshop" }).click();
  await page.getByRole("button", { name: "Back to active" }).click();
  await expect(
    page.getByText("Call the workshop", { exact: true }),
  ).toHaveCount(1);
  await page.goto("/shopping");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Groceries");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByPlaceholder("Add something to buy…").fill("Oats");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Complete Oats", exact: true })
    .check();
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: "Complete Oats", exact: true }),
  ).toBeChecked();
  await page.goto("/todo");
  await expect(
    page.getByText("Call the workshop", { exact: true }),
  ).toHaveCount(1);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
  await page.screenshot({
    path: "test-results/todo-phone.png",
    fullPage: true,
  });
});
test("manually edits project metadata, confirmed chats and activity", async ({
  page,
}) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Controlfreak");
  await page.getByLabel("Code", { exact: true }).fill("ctrl");
  await page.getByLabel("Goal", { exact: true }).fill("Keep real life moving");
  await page.getByLabel("Stack", { exact: true }).fill("React · Workers · D1");
  await page
    .getByLabel("Repository", { exact: true })
    .fill("https://github.com/jonbali99dev/controlfreak");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Keep real life moving")).toBeVisible();
  await page.getByRole("button", { name: "Flag update" }).click();
  await expect(
    page.getByRole("button", { name: "Clear update flag" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Link chat", exact: true }).click();
  await page
    .getByLabel("Name", { exact: true })
    .fill("ctrl_Build mobile lists");
  await page
    .getByLabel("Conversation URL")
    .fill("https://chatgpt.com/c/synthetic-test");
  await page.getByLabel("Confirm project selection").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "ctrl_Build mobile lists" }),
  ).toHaveAttribute("href", "https://chatgpt.com/c/synthetic-test");
  await page.screenshot({
    path: "test-results/projects-phone.png",
    fullPage: true,
  });
});
test("keepsUnsavedDraftOnExpiredSession", async ({ page, context }) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Unsaved draft");
  await context.clearCookies();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Session expired/)).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Unsaved draft",
  );
  await authenticate(context);
  await page.getByRole("button", { name: "Retry connection" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Unsaved draft/ }),
  ).toBeVisible();
});
test("rejects unauthenticated direct API and cross-origin writes", async ({
  request,
  context,
}) => {
  const denied = await request.get("/api/v1/workspace");
  expect(denied.status()).toBe(401);
  const cookies = await context.cookies();
  const response = await request.post("/api/v1/batches", {
    headers: {
      Cookie: `CF_Authorization=${cookies[0].value}`,
      Origin: "https://evil.test",
      "Idempotency-Key": "cross-site",
    },
    data: { version: 1, operations: [] },
  });
  expect(response.status()).toBe(403);
});
test("retries a lost save response without creating a duplicate", async ({
  page,
}) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Retry safe");
  let lost = false;
  await page.route("**/api/v1/batches", async (route) => {
    if (!lost) {
      lost = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByText(/Connection unavailable/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const state = (await page.evaluate(
    async () => await (await fetch("/api/v1/workspace")).json(),
  )) as { lists: { title: string }[] };
  expect(state.lists.filter((x) => x.title === "Retry safe")).toHaveLength(1);
});

test("fits narrow phones and supplies distinct authenticated entry manifests", async ({
  page,
}) => {
  const ids = new Set<string>();
  for (const route of ["todo", "projects", "shopping"]) {
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/" + route);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Archive", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
    const manifest = (await page.evaluate(async () => {
      const link = document.querySelector(
        "link[rel=manifest]",
      ) as HTMLLinkElement;
      return await (await fetch(link.href)).json();
    })) as { id: string; start_url: string; icons: { src: string }[] };
    expect(manifest.start_url).toBe("/" + route);
    ids.add(manifest.id);
    for (const icon of manifest.icons)
      expect((await page.request.get(icon.src)).status()).toBe(200);
    await page.screenshot({
      path: `test-results/${route}-phone.png`,
      fullPage: true,
    });
  }
  expect(ids.size).toBe(3);
});
