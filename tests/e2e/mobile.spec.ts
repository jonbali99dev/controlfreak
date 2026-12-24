import type { Workspace } from "../../src/domain/contracts";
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
async function addInline(
  page: import("@playwright/test").Page,
  list: string,
  title: string,
) {
  await page
    .getByRole("button", { name: `Add item to ${list}`, exact: true })
    .click();
  await page.getByPlaceholder("Task title", { exact: true }).fill(title);
  await page
    .getByRole("button", { name: "Save new task", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Cancel new task", exact: true })
    .click();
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
  await addInline(page, "Calls", "Call the workshop");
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
  await page.getByRole("button", { name: /^House/ }).click();
  await page
    .getByRole("button", { name: "Expand list Calls", exact: true })
    .click();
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
  await push(page);
  await page.goto("/shopping");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Groceries");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await addInline(page, "Groceries", "Oats");
  await page
    .getByRole("checkbox", { name: "Complete Oats", exact: true })
    .click();
  await push(page);
  await page.reload();
  await page.getByRole("button", { name: /^Groceries/ }).click();
  await expect(
    page.getByRole("checkbox", { name: "Complete Oats", exact: true }),
  ).toBeChecked();
  await page.goto("/todo");
  await page.getByRole("button", { name: /^House/ }).click();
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
  await page
    .getByRole("button", { name: "Add project task", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "New list", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.screenshot({
    path: "test-results/projects-phone.png",
    fullPage: true,
  });
});
test("keeps local changes on expired session and pushes after reauthentication", async ({
  page,
  context,
}) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Unsaved draft");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await context.clearCookies();
  await page.getByRole("button", { name: "Push changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Session expired");
  await expect(
    page.getByRole("button", { name: /^Unsaved draft/ }),
  ).toBeVisible();
  await authenticate(context);
  await page.getByRole("button", { name: "Retry connection" }).click();
  await push(page);
  const state = await workspace(page);
  expect(
    state.lists.some(
      (list: { title: string }) => list.title === "Unsaved draft",
    ),
  ).toBe(true);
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
test("retries a lost push response with the same key after reload", async ({
  page,
}) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Retry safe");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const keys: string[] = [];
  let lost = false;
  await page.route("**/api/v1/batches", async (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (!lost) {
      lost = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Push changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("changes are kept");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(page.getByRole("button", { name: /^Retry safe/ })).toHaveCount(
    1,
  );
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[1]).toBe(keys[0]);
  expect(
    (await workspace(page)).lists.filter(
      (list: { title: string }) => list.title === "Retry safe",
    ),
  ).toHaveLength(1);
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
test("preserves a conflicting draft until explicitly discarded", async ({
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
      data: { title: "Conflict item", listId: "conflict-list" },
    },
  ]);
  await page.goto("/todo");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Conflict/ })
    .click();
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
      data: { title: "Updated elsewhere" },
    },
  ]);
  await checkbox.click();
  await page.getByRole("button", { name: "Push changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("conflict");
  await expect(checkbox).toBeChecked();
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Discard local changes" }).click();
  await expect(
    page.getByRole("button", { name: "Edit Updated elsewhere", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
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
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Read race/ })
    .click();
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
test("updates prominent dates at the app timezone midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-02T15:59:59Z") });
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
  const row = page.locator('[data-task-id="midnight-item"]');
  await expect(row.locator("time")).toHaveText("Today");
  await page.clock.fastForward(2000);
  await expect(row.locator("time")).toHaveText("02.12");
  await expect(row.locator("time")).toHaveClass("overdue-date");
});
test("drags tasks to reorder and nest, then collapses subtasks", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "drag-list",
      data: { title: "Drag list", kind: "todo" },
    },
    ...["Alpha", "Beta", "Gamma"].map((title, position) => ({
      op: "items.create",
      id: `drag-${title}`,
      data: { title, listId: "drag-list", position },
    })),
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Drag list/ }).click();
  const handle = page.getByRole("group", { name: "Move Alpha", exact: true });
  await handle.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator(".task-tree .item-title>span")).toHaveText([
    "Beta",
    "Alpha",
    "Gamma",
  ]);
  const moving = await page
    .locator(".task-tree")
    .evaluate((tree) => tree.getAnimations({ subtree: true }).length);
  expect(moving).toBeGreaterThanOrEqual(2);
  await page
    .locator(".task-tree")
    .evaluateAll((trees) =>
      Promise.all(
        trees.flatMap((tree) =>
          tree
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => {})),
        ),
      ),
    );
  const start = await page
    .getByRole("group", { name: "Move Gamma", exact: true })
    .boundingBox();
  const target = await page.locator('[data-task-id="drag-Beta"]').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      {
        x: start!.x + start!.width / 2,
        y: start!.y + start!.height / 2,
        id: 1,
      },
    ],
  });
  await page.waitForTimeout(400);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      {
        x: target!.x + target!.width / 2,
        y: target!.y + target!.height / 2,
        id: 1,
      },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(
    page.getByRole("button", { name: "Collapse Beta", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Collapse Beta", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit Gamma", exact: true }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Expand Beta", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Gamma", exact: true }),
  ).toBeVisible();
  await push(page);
  expect(
    (await workspace(page)).items.find(
      (item: { id: string }) => item.id === "drag-Gamma",
    )?.parentId,
  ).toBe("drag-Beta");
});
test("adds comma-separated tasks immediately and saves once after idle", async ({
  page,
}) => {
  await page.clock.install();
  await seed(page, [
    {
      op: "lists.create",
      id: "idle-list",
      data: { title: "Idle", kind: "todo" },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Idle/ }).click();
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/batches")) writes++;
  });
  await addInline(page, "Idle", "One, Two, Three");
  await expect(
    page.getByRole("button", { name: "Edit One", exact: true }),
  ).toBeVisible();
  expect(writes).toBe(0);
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeEnabled();
  await page.clock.fastForward(85000);
  expect(writes).toBe(0);
  await page.clock.fastForward(10000);
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
  expect(writes).toBe(1);
  await page.clock.fastForward(120000);
  expect(writes).toBe(1);
});
test("edits task cards, adds subtasks and fits the date field on narrow phones", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "card-list",
      data: { title: "Cards", kind: "todo" },
    },
    {
      op: "items.create",
      id: "card-item",
      data: { title: "Card task", listId: "card-list" },
    },
  ]);
  await page.goto("/todo");
  await page.setViewportSize({ width: 320, height: 740 });
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Cards/ })
    .click();
  await page
    .getByRole("button", { name: "Edit Card task", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill("Updated card");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Long description ".repeat(20));
  await page.getByLabel("Due date", { exact: true }).fill("2026-12-03");
  await page.getByLabel("Urgent", { exact: true }).check();
  const bounds = await page
    .getByLabel("Due date", { exact: true })
    .boundingBox();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(310);
  expect(
    await page
      .getByLabel("Due date", { exact: true })
      .evaluate((el) => getComputedStyle(el).fontSize),
  ).toBe("16px");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "Edit Updated card", exact: true })
    .click();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue(
    "Long description ".repeat(20),
  );
  await page
    .getByLabel("Name", { exact: true })
    .fill("Saved while adding child");
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  await page.getByLabel("Subtask 1", { exact: true }).fill("Child card");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Collapse Saved while adding child",
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/nested-tasks-phone.png",
    fullPage: true,
  });
});
test("shows today's overview and confirms sign out through the user menu", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("PRIVATE SPACE")).toHaveCount(0);
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Sign out?" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/today-phone.png",
    fullPage: true,
  });
});
async function workspace(page: import("@playwright/test").Page) {
  return page.evaluate(
    async () => (await (await fetch("/api/v1/workspace")).json()) as Workspace,
  );
}
async function push(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Push changes", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
}

test("keeps edits instant while a multi-batch push is in flight", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "flight-list",
      data: { title: "Flight", kind: "todo" },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Flight/ }).click();
  await addInline(
    page,
    "Flight",
    Array.from({ length: 30 }, (_, i) => `Flight ${i}`).join(","),
  );
  let release!: () => void;
  let started!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  let writes = 0;
  await page.route("**/api/v1/batches", async (route) => {
    writes++;
    if (writes === 1) {
      started();
      await blocked;
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Push changes", exact: true }).click();
  await ready;
  const checkbox = page.getByRole("checkbox", {
    name: "Complete Flight 0",
    exact: true,
  });
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  release();
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
  expect(writes).toBe(2);
  expect(
    (await workspace(page)).items.find((item) => item.title === "Flight 0")
      ?.completed,
  ).toBe(true);
});

test("recovers a local draft when the server cannot be read", async ({
  page,
}) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Recovered offline");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.route("**/api/v1/workspace", (route) =>
    route.fulfill({ status: 503, body: "unavailable" }),
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Recovered offline/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export workspace & draft" }),
  ).toBeVisible();
});

test("keyboard dragging skips collapsed descendants", async ({ page }) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "keyboard-list",
      data: { title: "Keyboard", kind: "todo" },
    },
    {
      op: "items.create",
      id: "keyboard-a",
      data: { title: "Visible parent", listId: "keyboard-list", position: 0 },
    },
    {
      op: "items.create",
      id: "keyboard-c",
      data: {
        title: "Hidden child",
        listId: "keyboard-list",
        parentId: "keyboard-a",
        position: 1,
      },
    },
    {
      op: "items.create",
      id: "keyboard-b",
      data: { title: "Visible sibling", listId: "keyboard-list", position: 2 },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Keyboard/ }).click();
  await page
    .getByRole("button", { name: "Collapse Visible parent", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Move Visible sibling", exact: true })
    .focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.locator(".task-tree .item-title>span")).toHaveText([
    "Visible sibling",
    "Visible parent",
  ]);
});

test("opens a standalone overview with header sync and persistent text controls", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".brand")
      .getByRole("button", { name: "Push changes", exact: true }),
  ).toBeVisible();
  const manifest = await page.evaluate(async () =>
    (
      await fetch(
        document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href,
      )
    ).json(),
  );
  expect((manifest as { start_url: string }).start_url).toBe("/");
  await page.getByRole("button", { name: "To Do", exact: true }).click();
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(4);
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "Today", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await page.getByLabel("Text size", { exact: true }).selectOption("large");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "large");
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(
    await page
      .locator(".quick-entry")
      .evaluate((el) => getComputedStyle(el).borderRadius),
  ).toBe("0px");
});

test("list plus opens a focused inline task title instead of a details card", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "inline-list",
      data: { title: "Inline list", kind: "todo" },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Inline list/ }).click();
  await page
    .getByRole("button", { name: "Add item to Inline list", exact: true })
    .click();
  const title = page.getByRole("textbox", {
    name: "New task title",
    exact: true,
  });
  await expect(title).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await title.fill("Written inline");
  await title.press("Enter");
  await expect(
    page.getByRole("button", { name: "Edit Written inline", exact: true }),
  ).toBeVisible();
  await expect(title).toHaveValue("");
  await title.press("Escape");
  await expect(title).toHaveCount(0);
  await page
    .getByRole("button", { name: "Edit Written inline", exact: true })
    .click();
  await expect(
    page.getByPlaceholder("Task title", { exact: true }),
  ).toHaveValue("Written inline");
});

test("dropping into the gap between tasks updates order without nesting", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "gap-list",
      data: { title: "Gap list", kind: "todo" },
    },
    ...["First gap", "Second gap", "Third gap"].map((title, position) => ({
      op: "items.create",
      id: `gap-${position}`,
      data: { title, listId: "gap-list", position },
    })),
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Gap list/ }).click();
  await page
    .locator(".task-tree")
    .evaluateAll((trees) =>
      Promise.all(
        trees.flatMap((tree) =>
          tree
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => {})),
        ),
      ),
    );
  await page
    .getByRole("button", { name: "Edit Third gap", exact: true })
    .hover();
  const start = await page
    .getByRole("group", { name: "Move Third gap", exact: true })
    .boundingBox();
  const target = await page.locator('[data-drop-before="gap-1"]').boundingBox();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.waitForTimeout(400);
  await expect(page.locator(".item-row.dragging")).toHaveCount(1);
  await page.mouse.move(
    target!.x + target!.width / 2,
    target!.y + target!.height / 2,
    { steps: 6 },
  );
  await page.mouse.up();
  await expect(page.locator(".task-tree .item-title>span")).toHaveText([
    "First gap",
    "Third gap",
    "Second gap",
  ]);
  await push(page);
  const rows = (await workspace(page)).items
    .filter((item) => item.listId === "gap-list")
    .sort((a, b) => a.position - b.position);
  expect(rows.map((item) => item.title)).toEqual([
    "First gap",
    "Third gap",
    "Second gap",
  ]);
  expect(rows.every((item) => !item.parentId)).toBe(true);
});

test("overview and secondary project lists expose inline subtask entry", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "projects.create",
      id: "multi-project",
      data: { title: "Multiple lists", code: "multi" },
    },
    {
      op: "lists.create",
      id: "multi-one",
      data: {
        title: "First project list",
        kind: "todo",
        projectId: "multi-project",
      },
    },
    {
      op: "lists.create",
      id: "multi-two",
      data: {
        title: "Second project list",
        kind: "todo",
        projectId: "multi-project",
      },
    },
    {
      op: "items.create",
      id: "multi-parent",
      data: {
        title: "Overview parent",
        listId: "multi-two",
        dueDate: "2026-12-03",
        urgent: true,
      },
    },
  ]);
  await page.goto("/");
  await page
    .getByRole("button", { name: "Edit Overview parent", exact: true })
    .click();
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  const input = page.getByLabel("Subtask 1", { exact: true });
  await expect(input).toBeFocused();
  await input.fill("Overview child");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Overview child", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: /multi.*Multiple lists/ }).click();
  await page
    .getByRole("button", { name: "Edit Overview parent", exact: true })
    .click();
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  await expect(input).toBeFocused();
});

test("dropping in the middle of a task row nests rather than reordering", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "row-nest-list",
      data: { title: "Row nest", kind: "todo" },
    },
    ...["Source row", "Target row"].map((title, position) => ({
      op: "items.create",
      id: `row-nest-${position}`,
      data: { title, listId: "row-nest-list", position },
    })),
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Row nest/ }).click();
  await page
    .locator(".task-tree")
    .evaluateAll((trees) =>
      Promise.all(
        trees.flatMap((tree) =>
          tree
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => {})),
        ),
      ),
    );
  const start = await page
    .getByRole("group", { name: "Move Source row", exact: true })
    .boundingBox();
  const target = await page
    .locator('[data-task-id="row-nest-1"]')
    .boundingBox();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.waitForTimeout(400);
  await expect(page.locator(".item-row.dragging")).toHaveCount(1);
  await page.mouse.move(
    target!.x + target!.width / 2,
    target!.y + target!.height / 2,
    {
      steps: 5,
    },
  );
  await page.mouse.up();
  await expect(
    page.getByRole("button", { name: "Collapse Target row", exact: true }),
  ).toBeVisible();
});

test("list header colour uses an 8 by 4 picker and persists contrasting header and tab blocks", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "colour-list",
      data: { title: "Colour list", kind: "todo" },
    },
  ]);
  await page.goto("/todo");
  await page.setViewportSize({ width: 320, height: 740 });
  const header = page.locator('[data-list-id="colour-list"] .section-label');
  await page
    .getByRole("button", { name: "Colour for Colour list", exact: true })
    .click();
  const grid = page.getByRole("grid", { name: "Header colours" });
  await expect(grid.getByRole("button")).toHaveCount(32);
  await expect(grid.getByRole("row")).toHaveCount(4);
  const first = await grid
    .getByRole("button", { name: "Deep red", exact: true })
    .boundingBox();
  const eighth = await grid
    .getByRole("button", { name: "Deep pink", exact: true })
    .boundingBox();
  const ninth = await grid
    .getByRole("button", { name: "Strong red", exact: true })
    .boundingBox();
  expect(Math.abs(first!.y - eighth!.y)).toBeLessThan(2);
  expect(ninth!.y).toBeGreaterThan(first!.y);
  expect(eighth!.x + eighth!.width).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: "test-results/colour-grid-phone.png",
    fullPage: true,
  });
  await grid.getByRole("button", { name: "Deep blue", exact: true }).click();
  await expect(header).toHaveCSS("background-color", "rgb(30, 58, 138)");
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.screenshot({
    path: "test-results/coloured-list-phone.png",
    fullPage: true,
  });
  await expect(
    header.getByRole("button", {
      name: "Add item to Colour list",
      exact: true,
    }),
  ).toHaveCSS("color", "rgb(255, 255, 255)");
  const tab = page
    .locator(".tabs")
    .getByRole("button", { name: /^Colour list/ });
  await expect(tab).toHaveCSS("background-color", "rgb(30, 58, 138)");
  await page
    .getByRole("button", { name: "Colour for Colour list", exact: true })
    .click();
  await page.getByRole("button", { name: "Pale yellow", exact: true }).click();
  await expect(header).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(tab).toHaveCSS("color", "rgb(0, 0, 0)");
  await push(page);
  await page.reload();
  await expect(header).toHaveCSS("background-color", "rgb(254, 240, 138)");
  await page
    .getByRole("button", { name: "Colour for Colour list", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove colour", exact: true })
    .click();
  await expect(header).not.toHaveClass(/accented/);
  await push(page);
  expect(
    (await workspace(page)).lists.find((list) => list.id === "colour-list")
      ?.color,
  ).toBeNull();
});

test("project colour survives metadata edits and styles the matching tab", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "projects.create",
      id: "colour-project",
      data: { title: "Colour project", code: "tone" },
    },
  ]);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/projects/colour-project");
  await page
    .getByRole("button", { name: "Colour for Colour project", exact: true })
    .click();
  await page.getByRole("button", { name: "Soft pink", exact: true }).click();
  await expect(page.locator(".page-heading")).toHaveCSS(
    "background-color",
    "rgb(244, 114, 182)",
  );
  await expect(
    page
      .locator(".page-heading")
      .getByRole("button", { name: "Edit project", exact: true }),
  ).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(
    page.locator(".tabs").getByRole("button", { name: /tone.*Colour project/ }),
  ).toHaveCSS("background-color", "rgb(244, 114, 182)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: "test-results/coloured-project-phone.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Edit project", exact: true }).click();
  await page.getByLabel("Goal", { exact: true }).fill("Colour survives edits");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await push(page);
  await page.reload();
  await expect(page.locator(".page-heading")).toHaveCSS(
    "background-color",
    "rgb(244, 114, 182)",
  );
  expect(
    (await workspace(page)).projects.find(
      (project) => project.id === "colour-project",
    )?.color,
  ).toBe("#f472b6");
});

test("creates subtasks inside editor and swipes tasks to delete", async ({
  page,
}) => {
  await page.goto("/todo");
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Gesture checks");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await addInline(page, "Gesture checks", "Parent gesture");
  await page
    .getByRole("button", { name: "Edit Parent gesture", exact: true })
    .click();
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  await page.getByLabel("Subtask 1", { exact: true }).fill("Child gesture");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Child gesture", exact: true }),
  ).toBeVisible();
  const swipe = async (title: string, fraction: number, touch = false) => {
    const row = page.locator("[data-task-id]").filter({
      has: page.getByRole("button", { name: `Edit ${title}`, exact: true }),
    });
    const box = (await row.boundingBox())!;
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: box.x + box.width * 0.95, y, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: box.x + box.width * (0.95 - fraction), y, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await cdp.detach();
      return;
    }
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width * (0.85 - fraction),
      box.y + box.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
  };
  await swipe("Child gesture", 0.3);
  await expect(
    page.getByRole("button", { name: "Delete Child gesture", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Delete Child gesture", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit Child gesture", exact: true }),
  ).toHaveCount(0);
  await swipe("Parent gesture", 0.65, true);
  await expect(
    page.getByRole("button", { name: "Edit Parent gesture", exact: true }),
  ).toBeVisible();
  await swipe("Parent gesture", 0.9, true);
  await expect(
    page.getByRole("button", { name: "Edit Parent gesture", exact: true }),
  ).toHaveCount(0);
});

test("notes save recipes and checklists, switch views, and support undo before Push", async ({
  page,
}) => {
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Family recipe");
  await page.getByLabel("Section", { exact: true }).fill("Recipes");
  await page
    .getByLabel("Note", { exact: true })
    .fill("Mix flour and water.\nBake for twenty minutes.");
  await page
    .getByLabel("Checklist items", { exact: true })
    .fill("Flour, Water, Salt");
  await page
    .getByRole("button", { name: "Add checklist items", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Check Flour", exact: true })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".note-card")).toContainText("Family recipe");
  await expect(page.locator(".note-card")).toContainText("☑ Flour");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await push(page);
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await page.locator(".note-card").click();
  await expect(page.getByLabel("Note", { exact: true })).toHaveValue(
    "Mix flour and water.\nBake for twenty minutes.",
  );
  await expect(
    page.getByRole("checkbox", { name: "Check Flour", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Show notes as list", exact: true })
    .click();
  await expect(page.locator(".notes-list")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: "test-results/notes-list-phone.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Show notes as cards", exact: true })
    .click();
  const columns = await page
    .locator(".notes-grid")
    .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(2);
  await page.screenshot({
    path: "test-results/notes-cards-phone.png",
    fullPage: true,
  });
});

test("comma separated subtasks undo and redo as one edit", async ({ page }) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "comma-children-list",
      data: { title: "Comma children", kind: "todo" },
    },
    {
      op: "items.create",
      id: "comma-parent",
      data: { title: "Comma parent", listId: "comma-children-list" },
    },
  ]);
  await page.goto("/todo");
  await page.getByRole("button", { name: /^Comma children/ }).click();
  await page
    .getByRole("button", { name: "Edit Comma parent", exact: true })
    .click();
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  await page
    .getByLabel("Subtask 1", { exact: true })
    .fill("One child, Two child, Three child");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Two child", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Two child", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Three child", exact: true }),
  ).toBeVisible();
});

test("overview collapses lists, floats priority/untabbed tasks and remembers list sections", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "overview-root",
      data: { title: "Overview root", kind: "todo", position: 100 },
    },
    {
      op: "lists.create",
      id: "overview-child",
      data: {
        title: "Overview child",
        kind: "todo",
        parentId: "overview-root",
      },
    },
    {
      op: "lists.create",
      id: "overview-loose",
      data: { title: "Untabbed overview", kind: "todo", showAsTab: false },
    },
    {
      op: "items.create",
      id: "overview-normal",
      data: { title: "Normal overview task", listId: "overview-root" },
    },
    {
      op: "items.create",
      id: "overview-urgent",
      data: {
        title: "Urgent overview task",
        listId: "overview-root",
        urgent: true,
      },
    },
    {
      op: "items.create",
      id: "overview-dated",
      data: {
        title: "Dated overview task",
        listId: "overview-child",
        dueDate: "2026-12-05",
      },
    },
    {
      op: "items.create",
      id: "overview-loose-task",
      data: { title: "Loose overview task", listId: "overview-loose" },
    },
    {
      op: "items.create",
      id: "overview-child-task",
      data: { title: "Child overview task", listId: "overview-child" },
    },
  ]);
  await page.goto("/todo");
  await expect(
    page.getByRole("button", {
      name: "Expand list Overview root",
      exact: true,
    }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("button", {
      name: "Edit Normal overview task",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: "Edit Urgent overview task",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit Dated overview task", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit Loose overview task", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".tabs").getByRole("button", { name: /^Untabbed overview/ }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Priority & loose tasks", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Edit Urgent overview task",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Priority & loose tasks", exact: true })
    .click();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({ path: "test-results/all-tasks-overview-phone.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Expand list Overview root", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Edit Normal overview task",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Expand list Overview child",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add item to Overview root", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "New task title", exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: "Cancel new task", exact: true })
    .click();
  await page
    .locator(".floating-tasks")
    .getByRole("button", { name: "Open list Overview child", exact: true })
    .click();
  await expect(page.getByPlaceholder("What needs doing?")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit Child overview task", exact: true }),
  ).toBeVisible();
  // The selected list uses the page heading, with no repeated collapsible group header.
  await expect(
    page.getByRole("heading", { name: "Overview child", exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-list-header="overview-child"]')).toHaveCount(
    0,
  );
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Overview root/ })
    .click();
  await page
    .getByRole("button", { name: "Expand list Overview child", exact: true })
    .click();
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^All tasks/ })
    .click();
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Overview root/ })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Collapse list Overview child",
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Overview root/ })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Collapse list Overview child",
      exact: true,
    }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: "test-results/list-overview-phone.png",
    fullPage: true,
  });
});

test("list and sublist order persist and untabbed setting is editable", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "order-first",
      data: { title: "Order first", kind: "todo", position: 50 },
    },
    {
      op: "lists.create",
      id: "order-second",
      data: { title: "Order second", kind: "todo", position: 51 },
    },
    {
      op: "lists.create",
      id: "order-child-first",
      data: {
        title: "Child first",
        kind: "todo",
        parentId: "order-first",
        position: 0,
      },
    },
    {
      op: "lists.create",
      id: "order-child-second",
      data: {
        title: "Child second",
        kind: "todo",
        parentId: "order-first",
        showAsTab: false,
        position: 1,
      },
    },
  ]);
  await page.goto("/todo");
  await page
    .getByRole("group", { name: "Reorder list Order second", exact: true })
    .press("ArrowUp");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Order first/ })
    .click();
  await expect(
    page.locator(".sublists").getByRole("button", { name: /Child second/ }),
  ).toHaveCount(0);
  await page
    .getByRole("group", { name: "Reorder list Child second", exact: true })
    .press("ArrowUp");
  await page
    .getByRole("button", { name: "Edit list Order first", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Show as a list tab", exact: true })
    .uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await push(page);
  await page.reload();
  const data = await workspace(page);
  expect(
    data.lists.find((list) => list.id === "order-second")!.position,
  ).toBeLessThan(
    data.lists.find((list) => list.id === "order-first")!.position,
  );
  expect(
    data.lists.find((list) => list.id === "order-child-second")!.position,
  ).toBeLessThan(
    data.lists.find((list) => list.id === "order-child-first")!.position,
  );
  expect(data.lists.find((list) => list.id === "order-first")!.showAsTab).toBe(
    false,
  );
});

test("pull refresh pushes before reading and retains a failed draft", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "refresh-list",
      data: { title: "Refresh checks", kind: "todo" },
    },
  ]);
  await page.goto("/todo");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Refresh checks/ })
    .click();
  await addInline(page, "Refresh checks", "Refresh saved task");
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/batches")) calls.push("push");
    if (request.url().endsWith("/workspace")) calls.push("read");
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 180, y: 95, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 180, y: 300, id: 1 }],
  });
  await expect(page.getByRole("status")).toContainText("Pull");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeEnabled();
  expect(calls).toEqual([]);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 180, y: 95, id: 1 }],
  });
  await page.waitForTimeout(400);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 180, y: 550, id: 1 }],
  });
  await expect(page.getByRole("status")).toContainText("Release to refresh");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeDisabled();
  await expect.poll(() => calls).toContain("read");
  expect(calls[0]).toBe("push");
  expect(
    (await workspace(page)).items.some(
      (item) => item.title === "Refresh saved task",
    ),
  ).toBe(true);
  await addInline(page, "Refresh checks", "Keep failed refresh");
  await page.route("**/api/v1/batches", (route) => route.abort("failed"));
  await page.getByRole("button", { name: "User menu", exact: true }).click();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("changes are kept");
  await expect(
    page.getByRole("button", { name: "Edit Keep failed refresh", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Push changes", exact: true }),
  ).toBeEnabled();
});

test("touch dragging reorders collapsed list sections", async ({ page }) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "touch-list-one",
      data: { title: "Touch list one", kind: "todo", position: 900000 },
    },
    {
      op: "lists.create",
      id: "touch-list-two",
      data: { title: "Touch list two", kind: "todo", position: 900001 },
    },
  ]);
  await page.goto("/todo");
  const handle = page.getByRole("group", {
    name: "Reorder list Touch list two",
    exact: true,
  });
  await handle.scrollIntoViewIfNeeded();
  const source = await handle.boundingBox();
  const target = await page
    .locator('[data-list-header="touch-list-one"]')
    .boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      {
        x: source!.x + source!.width / 2,
        y: source!.y + source!.height / 2,
        id: 1,
      },
    ],
  });
  await page.waitForTimeout(400);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: target!.x + target!.width / 2, y: target!.y + 8, id: 1 },
    ],
  });
  await expect(page.locator('[data-list-id="touch-list-one"]')).toHaveClass(
    /list-drop-before/,
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await push(page);
  const data = await workspace(page);
  expect(
    data.lists.find((list) => list.id === "touch-list-two")!.position,
  ).toBeLessThan(
    data.lists.find((list) => list.id === "touch-list-one")!.position,
  );
});

test("long press preserves tapping and scrolling and keeps insertion targets steady", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "steady-list",
      data: { title: "Steady gestures", kind: "todo" },
    },
    ...["Steady first", "Steady middle", "Steady last"].map(
      (title, position) => ({
        op: "items.create",
        id: `steady-${position}`,
        data: { title, listId: "steady-list", position },
      }),
    ),
  ]);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/todo");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Steady gestures/ })
    .click();
  await expect(page.locator(".drag-handle")).toHaveCount(0);
  const lastTitle = page.getByRole("button", {
    name: "Edit Steady last",
    exact: true,
  });
  await lastTitle.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const source = await lastTitle.boundingBox();
  await page.mouse.move(source!.x + 15, source!.y + 15);
  await page.mouse.down();
  await page.mouse.move(2, 65);
  await page.mouse.up();
  await page.waitForTimeout(400);
  await expect(page.locator(".drag-preview")).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.mouse.move(source!.x + 15, source!.y + 15);
  await page.mouse.down();
  await expect(page.locator(".drag-preview")).toBeVisible();
  const middle = page.locator('[data-task-id="steady-1"]');
  const bounds = await middle.boundingBox();
  await page.mouse.move(bounds!.x + 70, bounds!.y + 3);
  await expect(middle).toHaveClass(/drop-before/);
  const stable = await middle.boundingBox();
  for (const jitter of [2, -2, 3, -3]) {
    await page.mouse.move(bounds!.x + 70, bounds!.y + 3 + jitter);
    await expect(middle).toHaveClass(/drop-before/);
  }
  expect((await middle.boundingBox())!.y).toBeCloseTo(stable!.y, 0);
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".drag-preview")).toHaveCount(0);
  await expect(page.locator(".task-tree .item-title>span")).toHaveText([
    "Steady first",
    "Steady last",
    "Steady middle",
  ]);
});

test("untabbed empty lists open settings from their title and footer clears the dock", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "hidden-shopping",
      data: { title: "Loose shopping", kind: "shopping", showAsTab: false },
    },
  ]);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/shopping");
  await expect(
    page.locator(".tabs").getByRole("button", { name: /^Loose shopping/ }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open list Loose shopping", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Loose shopping", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-list-header="hidden-shopping"]'),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Edit list Loose shopping", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Show as a list tab", exact: true })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const tab = page
    .locator(".tabs")
    .getByRole("button", { name: /^Loose shopping/ });
  await expect(tab).toBeVisible();
  await expect(tab).toHaveCSS("outline-offset", "-3px");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const footer = await page.locator(".page-footer").boundingBox();
  const dock = await page.locator(".navigation-dock").boundingBox();
  const mainNav = await page.locator(".bottom-nav").boundingBox();
  const tabs = await page.locator(".tabs").boundingBox();
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(dock!.y);
  expect(Math.abs(tabs!.y + tabs!.height - mainNav!.y)).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({ path: "test-results/docked-list-phone.png" });
});

test("Notes section tabs filter a section named all and remove repeated headings", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "notes.create",
      id: "section-all",
      data: { title: "Only in all", section: "all", body: "Literal section" },
    },
    {
      op: "notes.create",
      id: "section-recipes",
      data: { title: "Only in recipes", section: "Recipes", body: "Recipe" },
    },
  ]);
  await page.goto("/notes");
  const tabs = page.locator('[aria-label="Note sections"]');
  await tabs.getByRole("button", { name: "all", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "all", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".notes-section")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Only in all/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Only in recipes/ }),
  ).toHaveCount(0);
  await tabs.getByRole("button", { name: "Recipes", exact: true }).click();
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(page.getByLabel("Section", { exact: true })).toHaveValue(
    "Recipes",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await tabs.getByRole("button", { name: "All notes", exact: true }).click();
  await expect(
    page.locator(".notes-section").filter({ hasText: /^all$/ }),
  ).toBeVisible();
  await expect(
    page.locator(".notes-section").filter({ hasText: /^Recipes$/ }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/notes-docked-phone.png" });
});

test("ordinary edits after scrolling do not replay reorder animations", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "motion-memory",
      data: { title: "Motion memory", kind: "todo" },
    },
    ...Array.from({ length: 14 }, (_, position) => ({
      op: "items.create",
      id: `motion-memory-${position}`,
      data: {
        title: `Motion row ${position}`,
        listId: "motion-memory",
        position,
      },
    })),
  ]);
  await page.goto("/todo");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Motion memory/ })
    .click();
  const checkbox = page.getByRole("checkbox", {
    name: "Complete Motion row 10",
    exact: true,
  });
  await checkbox.scrollIntoViewIfNeeded();
  await checkbox.check();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const translations = await page
    .locator(".swipe-task, .list-section")
    .evaluateAll(
      (rows) =>
        rows
          .flatMap((row) => row.getAnimations())
          .filter((animation) => {
            const effect = animation.effect;
            return (
              effect instanceof KeyframeEffect &&
              effect
                .getKeyframes()
                .some((frame) => frame.translate !== undefined)
            );
          }).length,
    );
  expect(translations).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const row = page.getByRole("group", {
    name: "Move Motion row 10",
    exact: true,
  });
  await row.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  const animations = await page
    .locator(".swipe-task")
    .evaluateAll((rows) => rows.flatMap((row) => row.getAnimations()).length);
  expect(animations).toBe(0);
});

test("main list collapse and inline sublist guide replace bottom sub-tabs", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "guide-parent",
      data: { title: "Guide parent", kind: "todo", color: "#1e3a8a" },
    },
    {
      op: "lists.create",
      id: "guide-child",
      data: {
        title: "Guide child",
        kind: "todo",
        parentId: "guide-parent",
        color: "#fef08a",
      },
    },
    {
      op: "items.create",
      id: "guide-own",
      data: { title: "Guide main task", listId: "guide-parent" },
    },
    {
      op: "items.create",
      id: "guide-nested",
      data: { title: "Guide nested task", listId: "guide-child" },
    },
  ]);
  await page.goto("/todo");
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Guide parent/ })
    .click();
  await expect(page.locator(".navigation-dock .sublists")).toHaveCount(0);
  const guide = page.locator("#list-guide");
  await expect(
    guide.getByRole("button", {
      name: "Open sublist Guide child",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    guide.getByRole("button", { name: "New sublist", exact: true }),
  ).toBeVisible();
  const guideBounds = await guide.boundingBox();
  const filterBounds = await page.locator(".filter").boundingBox();
  expect(guideBounds!.y + guideBounds!.height).toBeLessThanOrEqual(
    filterBounds!.y,
  );
  await guide
    .getByRole("button", { name: "Collapse main list", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit Guide main task", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Expand list Guide child", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit Guide nested task", exact: true }),
  ).toBeVisible();
  await guide
    .getByRole("button", { name: "Open sublist Guide child", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Guide child", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Back to list Guide parent", exact: true })
    .click();
  await expect(
    guide.getByRole("button", { name: "Expand main list", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .locator(".tabs")
    .getByRole("button", { name: /^Guide parent/ })
    .click();
  await expect(
    guide.getByRole("button", { name: "Expand main list", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add item to Guide parent", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "New task title", exact: true }),
  ).toBeFocused();
  await expect(
    guide.getByRole("button", { name: "Collapse main list", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cancel new task", exact: true })
    .click();
});

test("navigation has a grey list strip, unboxed destinations and full-width aligned colour headings", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "lists.create",
      id: "edge-colour",
      data: { title: "Edge colour", kind: "todo", color: "#1e3a8a" },
    },
    {
      op: "lists.create",
      id: "edge-child",
      data: {
        title: "Edge child",
        kind: "todo",
        color: "#fef08a",
        parentId: "edge-colour",
      },
    },
    {
      op: "items.create",
      id: "edge-task",
      data: { title: "Edge task", listId: "edge-colour" },
    },
  ]);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/todo");
  const header = page.locator('[data-list-header="edge-colour"]');
  let bounds = await header.boundingBox();
  expect(bounds!.x).toBeCloseTo(0, 0);
  expect(bounds!.width).toBeCloseTo(320, 0);
  const strip = page.locator("#section-tabs");
  await expect(strip).toHaveCSS("background-color", "rgb(36, 36, 36)");
  const tab = strip.getByRole("button", { name: /^Edge colour/ });
  await expect(tab).toHaveCSS("outline-style", "none");
  await tab.click();
  await expect(tab).toHaveCSS("outline-width", "3px");
  await expect(tab).toHaveCSS("outline-color", "rgb(255, 255, 255)");
  bounds = await page.locator(".page-heading").boundingBox();
  expect(bounds!.x).toBeCloseTo(0, 0);
  expect(bounds!.width).toBeCloseTo(320, 0);
  const title = await page.locator(".page-heading h1").boundingBox();
  const checkbox = await page
    .locator('[data-task-id="edge-task"] .check-target')
    .boundingBox();
  expect(title!.x).toBeCloseTo(checkbox!.x, 0);
  const childHeader = page.locator('[data-list-header="edge-child"]');
  bounds = await childHeader.boundingBox();
  expect(bounds!.x).toBeCloseTo(0, 0);
  expect(bounds!.width).toBeCloseTo(320, 0);
  const main = page.getByRole("navigation", { name: "Main navigation" });
  await expect(main.locator('[aria-current="page"]')).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await expect(main.locator('[aria-current="page"]')).toHaveCSS(
    "outline-style",
    "none",
  );
  await expect(main.locator('a[href="/shopping"]')).toHaveCSS(
    "color",
    "rgb(188, 188, 188)",
  );
  expect(
    parseFloat(
      await main.evaluate((element) => getComputedStyle(element).paddingTop),
    ),
  ).toBeGreaterThanOrEqual(14);
  await expect(page.locator(".brand")).toHaveCSS("position", "sticky");
  expect(
    parseFloat(
      await page
        .locator(".brand")
        .evaluate((element) => getComputedStyle(element).paddingTop),
    ),
  ).toBeGreaterThanOrEqual(16);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect((await page.locator(".brand").boundingBox())!.y).toBeCloseTo(0, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({ path: "test-results/refined-navigation-phone.png" });
});

test("home shortcuts carry symbols and colours and source links open the right destination", async ({
  page,
}) => {
  await seed(page, [
    {
      op: "projects.create",
      id: "home-hub-project",
      data: {
        title: "Home hub project",
        code: "hub",
        color: "#1e3a8a",
        activity: true,
      },
    },
    {
      op: "lists.create",
      id: "home-hub-list",
      data: {
        title: "Home hub tasks",
        kind: "todo",
        projectId: "home-hub-project",
        color: "#1e3a8a",
      },
    },
    {
      op: "items.create",
      id: "home-hub-urgent",
      data: { title: "Home hub urgent", listId: "home-hub-list", urgent: true },
    },
    {
      op: "items.create",
      id: "home-hub-done",
      data: {
        title: "Home hub finished",
        listId: "home-hub-list",
        completed: true,
      },
    },
  ]);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const shortcuts = page.locator(".home-shortcuts");
  await expect(shortcuts.getByRole("button")).toHaveCount(4);
  for (const name of ["To Do", "Projects", "Shopping", "Notes"]) {
    const card = shortcuts.getByRole("button", { name, exact: true });
    await expect(card.locator("svg").first()).toBeVisible();
    await expect(card).toHaveClass(/accented/);
  }
  await expect(
    page.getByRole("region", { name: "AI task overview" }),
  ).toContainText("Morning and evening");
  const hub = page
    .locator(".home-project-chip")
    .filter({ hasText: "Home hub project" });
  await expect(hub).toContainText("1 open");
  await expect(hub).toContainText("Update");
  await expect(hub).toHaveCSS("background-color", "rgb(30, 58, 138)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: "test-results/home-hubs-phone.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "User menu", exact: true }).click();
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await page.getByLabel("Text size", { exact: true }).selectOption("large");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    shortcuts
      .getByRole("button", { name: "To Do", exact: true })
      .locator(".shortcut-detail"),
  ).toHaveCSS("font-size", "16px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );

  await hub.click();
  await expect(
    page.getByRole("heading", { name: "Home hub project", exact: true }),
  ).toBeVisible();
  await page
    .locator(".brand")
    .getByRole("link", { name: "controlfreak", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open list Home hub tasks", exact: true })
    .click();
  await expect(page).toHaveURL(/\/todo$/);
  await expect(
    page.getByRole("heading", { name: "Home hub tasks", exact: true }),
  ).toBeVisible();
  await page
    .locator(".brand")
    .getByRole("link", { name: "controlfreak", exact: true })
    .click();
  await shortcuts.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page).toHaveURL(/\/notes$/);
});

test("home reads the latest saved brief, labels old text and provides the exact Dot prompt", async ({
  page,
  context,
}) => {
  await page.clock.install({ time: new Date("2026-12-05T12:59:00+08:00") });
  const body =
    "Focus on the venue rehearsal.\nThe finance source still needs review.\nDo not assume anything was completed.";
  await seed(page, [
    {
      op: "notes.create",
      id: "cf-brief-morning",
      data: {
        title: "Morning brief · 2026-12-04T08:00:00+08:00",
        body: "Earlier morning priorities",
        section: "Daily briefs",
      },
    },
    {
      op: "notes.create",
      id: "cf-brief-evening",
      data: {
        title: "Evening brief · 2026-12-04T19:00:00+08:00",
        body,
        section: "Daily briefs",
      },
    },
  ]);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let writes = 0;
  let pulls = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/batches")) writes++;
    if (request.url().endsWith("/workspace")) pulls++;
  });
  await page.goto("/");
  await expect(page.locator(".brief-meta")).toContainText("Evening");
  await expect(page.locator(".brief-excerpt")).toHaveText(body);
  await page
    .getByRole("button", { name: "Read full brief", exact: true })
    .click();
  await expect(page.locator(".full-brief")).toHaveText(body);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Brief setup", exact: true }).click();
  const prompt = page.getByRole("textbox", {
    name: "Brief setup prompt",
    exact: true,
  });
  await expect(prompt).toHaveValue(/cf-brief-morning/);
  await expect(prompt).toHaveValue(/cf-brief-evening/);
  await expect(prompt).toHaveValue(/08:00.*19:00/);
  await expect(prompt).toHaveValue(/Asia\/Shanghai/);
  await page.getByRole("button", { name: "Copy prompt", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Prompt copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "controlfreak-control",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.clock.fastForward(61_000);
  await expect(page.locator(".brief-meta")).toContainText("Previous");
  expect(writes).toBe(0);
  expect(pulls).toBe(1);
  await page.screenshot({
    path: "test-results/home-brief-phone.png",
    fullPage: true,
  });
});

test("home and task labels use the same day and roll over at Shanghai midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-04T23:59:59+08:00") });
  await seed(page, [
    {
      op: "lists.create",
      id: "home-day-boundary",
      data: { title: "Home day boundary", kind: "todo" },
    },
    {
      op: "items.create",
      id: "home-tomorrow",
      data: {
        title: "Home tomorrow task",
        listId: "home-day-boundary",
        dueDate: "2026-12-05",
      },
    },
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Edit Home tomorrow task", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".overview-date")).toContainText("4 December");
  await page.clock.fastForward(2000);
  await expect(page.locator(".overview-date")).toContainText("5 December");
  await expect(page.locator('[data-task-id="home-tomorrow"] time')).toHaveText(
    "Today",
  );
  await page
    .getByRole("button", { name: "Open list Home day boundary", exact: true })
    .click();
  await expect(page.locator('[data-task-id="home-tomorrow"] time')).toHaveText(
    "Today",
  );
});

test("notification settings are opt-in and private before server provisioning", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = window as unknown as { notificationRequests: number };
    state.notificationRequests = 0;
    Notification.requestPermission = async () => {
      state.notificationRequests++;
      return "denied";
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  const settings = page.getByRole("region", { name: "Notifications" });
  await expect(settings).toContainText("Lock-screen text stays generic");
  await expect(
    settings.getByRole("button", { name: "Enable notifications", exact: true }),
  ).toBeDisabled();
  await expect(settings).toContainText("Push is awaiting server setup");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { notificationRequests: number })
          .notificationRequests,
    ),
  ).toBe(0);
  const worker = await page.request.get("/sw.js");
  expect(worker.status()).toBe(200);
  expect(worker.headers()["content-type"]).toContain("javascript");
  expect(worker.headers()["cache-control"]).toBe("no-store");
  expect(await worker.text()).toContain('self.addEventListener("push"');
  const response = await page.request.post("/api/v1/push/subscribe", {
    headers: { Origin: "https://other.example" },
    data: {},
  });
  expect(response.status()).toBe(403);
});
