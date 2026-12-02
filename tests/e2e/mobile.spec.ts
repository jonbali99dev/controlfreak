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
    .click();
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
    .click();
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
  await page.getByLabel("Confirm project selection").click();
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
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Sign in again" }),
  ).toHaveAttribute("target", "_blank");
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
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByRole("button", { name: /^Retry safe/, includeHidden: true }),
  ).toHaveCount(1);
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

async function seed(
  page: import("@playwright/test").Page,
  operations: unknown[],
) {
  const response = await page.request.post("/api/v1/batches", {
    headers: {
      Origin: "http://127.0.0.1:3000",
      "Idempotency-Key": crypto.randomUUID(),
    },
    data: { version: 1, operations },
  });
  expect(response.status()).toBe(200);
}
test("uses browser credentials for the real manifest request", async ({
  page,
  context,
}) => {
  await page.goto("/todo");
  await expect(
    page.getByRole("button", { name: "New list", exact: true }),
  ).toBeVisible();
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send("Page.getAppManifest");
  expect(manifest.errors).toEqual([]);
  expect(JSON.parse(manifest.data || "{}").start_url).toBe("/todo");
});
test("keeps authoritative completion after another tab wins a revision race", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "conflict-list",
      data: { title: "Conflict", kind: "todo" },
    },
    {
      op: "items.create",
      id: "conflict-item",
      data: {
        title: "Conflict item",
        listId: "conflict-list",
        dueDate: "2026-12-03",
      },
    },
  ]);
  await page.goto("/todo");
  const checkbox = page.getByRole("checkbox", {
    name: "Complete Conflict item",
    exact: true,
  });
  await expect(checkbox).not.toBeChecked();
  await seed(page, [
    {
      op: "items.update",
      id: "conflict-item",
      expectedRevision: 1,
      data: { completed: true },
    },
  ]);
  await checkbox.click();
  await expect(page.getByRole("alert")).toContainText("changed elsewhere");
  await expect(checkbox).toBeChecked();
});
test("ignores an older workspace read released after a successful save", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "read-list",
      data: { title: "Read race", kind: "todo" },
    },
    {
      op: "items.create",
      id: "read-item",
      data: { title: "Read race item", listId: "read-list" },
    },
  ]);
  await page.goto("/todo");
  await expect(page.getByText("Read race item", { exact: true })).toBeVisible();
  let release!: () => void;
  let ready!: () => void;
  const blocked = new Promise<void>((resolve) => (release = resolve));
  const started = new Promise<void>((resolve) => (ready = resolve));
  let first = true;
  await page.route("**/api/v1/workspace", async (route) => {
    if (first) {
      first = false;
      const response = await route.fetch();
      ready();
      await blocked;
      await route.fulfill({ response });
    } else await route.continue();
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await started;
  await page
    .getByRole("checkbox", { name: "Complete Read race item", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", {
      name: "Complete Read race item",
      exact: true,
    }),
  ).toBeChecked();
  release();
  await page.waitForResponse((r) => r.url().endsWith("/workspace"));
  await expect(
    page.getByRole("checkbox", {
      name: "Complete Read race item",
      exact: true,
    }),
  ).toBeChecked();
});
test("advances due sections on a visible screen at Sydney midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-02T12:59:59Z") });
  await seed(page, [
    {
      op: "lists.create",
      id: "midnight-list",
      data: { title: "Midnight", kind: "todo" },
    },
    {
      op: "items.create",
      id: "midnight-item",
      data: {
        title: "Midnight item",
        listId: "midnight-list",
        dueDate: "2026-12-02",
      },
    },
  ]);
  await page.goto("/todo");
  const today = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Today", exact: true }) });
  await expect(today.getByText("Midnight item", { exact: true })).toBeVisible();
  await page.clock.fastForward(2000);
  const overdue = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Overdue", exact: true }),
  });
  await expect(
    overdue.getByText("Midnight item", { exact: true }),
  ).toBeVisible();
});

test("reorders adjacent visible tasks and top-level list tabs", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "order-a",
      data: { title: "Order A", kind: "todo", position: 100 },
    },
    {
      op: "lists.create",
      id: "order-child",
      data: {
        title: "Order child",
        kind: "todo",
        position: 101,
        parentId: "order-a",
      },
    },
    {
      op: "lists.create",
      id: "order-b",
      data: { title: "Order B", kind: "todo", position: 102 },
    },
    {
      op: "items.create",
      id: "order-t1",
      data: {
        title: "First today",
        listId: "order-a",
        dueDate: "2026-12-03",
        position: 100,
      },
    },
    {
      op: "items.create",
      id: "order-u",
      data: {
        title: "Between upcoming",
        listId: "order-a",
        dueDate: "2026-12-04",
        position: 101,
      },
    },
    {
      op: "items.create",
      id: "order-t2",
      data: {
        title: "Second today",
        listId: "order-a",
        dueDate: "2026-12-03",
        position: 102,
      },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Order A/ }).click();
  await page
    .getByRole("button", { name: "Move First today down", exact: true })
    .click();
  const today = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Today", exact: true }) });
  await expect(today.locator(".item-title>span")).toHaveText([
    "Second today",
    "First today",
  ]);
  await page.getByRole("button", { name: "Move list right" }).click();
  await expect(async () => {
    const tabs = await page.locator(".tabs>button").allTextContents();
    expect(tabs.findIndex((x) => x.startsWith("Order B"))).toBeLessThan(
      tabs.findIndex((x) => x.startsWith("Order A")),
    );
  }).toPass();
});
test("retries quick entry after a lost response and focus refresh", async ({
  page,
}) => {
  await page.goto("/todo");
  await expect(page.getByPlaceholder("What needs doing?")).toBeVisible();
  let lost = false;
  await page.route("**/api/v1/batches", async (route) => {
    if (!lost) {
      lost = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByPlaceholder("What needs doing?").fill("Retry quick entry");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Connection unavailable");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    page.getByText("Retry quick entry", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByPlaceholder("What needs doing?")).toHaveValue("");
  const state = (await page.evaluate(
    async () => await (await fetch("/api/v1/workspace")).json(),
  )) as { items: { title: string }[] };
  expect(
    state.items.filter((x) => x.title === "Retry quick entry"),
  ).toHaveLength(1);
});
