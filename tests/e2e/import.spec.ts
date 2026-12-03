import { test, expect, type BrowserContext, type Page } from "@playwright/test";
async function authenticate(context: BrowserContext) {
  const { token } = (await (
    await fetch("http://127.0.0.1:4319/token")
  ).json()) as { token: string };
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
async function seed(page: Page, id: string, kind = "shopping") {
  const r = await page.request.post("/api/v1/batches", {
    headers: {
      Origin: "http://127.0.0.1:3000",
      "Idempotency-Key": crypto.randomUUID(),
    },
    data: {
      version: 1,
      operations: [{ op: "lists.create", id, data: { title: id, kind } }],
    },
  });
  expect(r.status()).toBe(200);
}
const batch = {
  version: 1,
  operations: [
    { op: "shopping.add", title: "Import milk", quantity: "2 L" },
    { op: "shopping.add", title: "Import eggs", quantity: "12" },
  ],
};
test.beforeEach(async ({ context }) => authenticate(context));
test("pasteReviewApplyRetryAndUndo against the authenticated Worker", async ({
  page,
}) => {
  await seed(page, "import-groceries");
  await page.goto("/shopping");
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await page
    .getByLabel("Destination", { exact: true })
    .selectOption("import-groceries");
  await page.getByLabel("JSON batch").fill(JSON.stringify(batch));
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(
    page.getByText(
      "Destination: Shopping / import-groceries [import-groceries]",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Import milk · 2 L");
  const before = await page.request.get("/api/v1/workspace");
  expect(
    (await before.json()).items.filter(
      (x: { title: string }) => x.title === "Import milk",
    ),
  ).toHaveLength(0);
  let lost = false;
  const ids: string[] = [];
  await page.route("**/api/v1/import-previews/*/apply", async (route) => {
    ids.push(route.request().url());
    if (!lost) {
      lost = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Connection unavailable",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved 2 additions");
  expect(new Set(ids).size).toBe(1);
  const state = await (await page.request.get("/api/v1/workspace")).json();
  expect(
    state.items.filter((x: { title: string }) => x.title === "Import milk"),
  ).toHaveLength(1);
  expect(
    state.items.filter((x: { title: string }) => x.title === "Import eggs"),
  ).toHaveLength(1);
  let lostUndo = false;
  await page.route("**/api/v1/batches/*/undo", async (route) => {
    if (!lostUndo) {
      lostUndo = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Connection unavailable",
  );
  await page.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Import undone");
  const undone = await (await page.request.get("/api/v1/workspace")).json();
  expect(
    undone.items.filter(
      (x: { title: string; archivedAt: string | null }) =>
        x.title.startsWith("Import ") && !x.archivedAt,
    ),
  ).toHaveLength(0);
  await page.screenshot({
    path: "test-results/import-phone.png",
    fullPage: true,
  });
});
test("pulls from the separate inbox and saves only after owner review", async ({
  page,
  playwright,
}) => {
  const requestId = "65dc203b-9a88-4885-826b-6becb57e4428";
  const signedOut = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3000",
  });
  expect(
    (
      await signedOut.post("/api/v1/inbox-previews", {
        headers: { Origin: "http://127.0.0.1:3000" },
        data: { requestId },
      })
    ).status(),
  ).toBe(401);
  await signedOut.dispose();
  await seed(page, "inbox-groceries");
  await page.goto("/shopping");
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await page.getByLabel("Inbox request ID").fill(requestId);
  await page.getByRole("button", { name: "Pull from inbox" }).click();
  await expect(page.getByRole("dialog")).toContainText("Inbox tomatoes · 4");
  const savedItems = async () =>
    (await (await page.request.get("/api/v1/workspace")).json()).items.filter(
      (item: { listId: string }) => item.listId === "inbox-groceries",
    );
  expect(await savedItems()).toHaveLength(0);
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved 1 additions");
  expect(await savedItems()).toEqual([
    expect.objectContaining({ title: "Inbox tomatoes", quantity: "4" }),
  ]);
});

test("keeps paste and review through expired authentication", async ({
  page,
  context,
}) => {
  await seed(page, "import-expiry");
  await page.goto("/shopping");
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await page
    .getByLabel("Destination", { exact: true })
    .selectOption("import-expiry");
  await page.getByLabel("JSON batch").fill(JSON.stringify(batch));
  await context.clearCookies();
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Session expired",
  );
  await expect(page.getByLabel("JSON batch")).toHaveValue(
    JSON.stringify(batch),
  );
  await authenticate(context);
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(
    page.getByText("Destination: Shopping / import-expiry [import-expiry]", {
      exact: true,
    }),
  ).toBeVisible();
});
test("owner-only routes reject oversized, invalid and tampered imports", async ({
  page,
  request,
}) => {
  await seed(page, "import-validation");
  const data = { batch, destinationId: "import-validation" };
  expect(
    (
      await request.post("/api/v1/import-previews", {
        data,
        headers: { Origin: "http://127.0.0.1:3000" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await page.request.post("/api/v1/import-previews", {
        data,
        headers: { Origin: "https://other.test" },
      })
    ).status(),
  ).toBe(403);
  const headers = { Origin: "http://127.0.0.1:3000" };
  expect(
    (
      await page.request.post("/api/v1/import-previews", {
        data: "x".repeat(16385),
        headers: { ...headers, "Content-Type": "application/json" },
      })
    ).status(),
  ).toBe(413);
  const invalid = await page.request.post("/api/v1/import-previews", {
    data: {
      ...data,
      batch: {
        ...batch,
        operations: [batch.operations[0], { op: "shopping.add", title: "" }],
      },
    },
    headers,
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).operationIndex).toBe(1);
  const preview = await (
    await page.request.post("/api/v1/import-previews", { data, headers })
  ).json();
  const tampered = await page.request.post(
    `/api/v1/import-previews/${preview.previewId}/apply`,
    {
      data: { operations: [{ op: "shopping.add", title: "Tampered" }] },
      headers,
    },
  );
  expect(tampered.status()).toBe(400);
  const items = (await (await page.request.get("/api/v1/workspace")).json())
    .items;
  expect(
    items.filter((x: { listId: string }) => x.listId === "import-validation"),
  ).toEqual([]);
});
test("keeps the MCP route unavailable when the connector is disabled", async ({
  page,
}) => {
  const response = await page.request.post("/mcp", {
    data: { jsonrpc: "2.0", method: "tools/call", id: 1 },
    headers: { Origin: "http://127.0.0.1:3000" },
  });
  expect(response.status()).toBe(404);
});

test("imports date-only tasks and refuses undo after a later edit", async ({
  page,
}) => {
  await seed(page, "import-tasks", "todo");
  await page.goto("/todo");
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await page
    .getByLabel("Destination", { exact: true })
    .selectOption("import-tasks");
  await page.getByLabel("JSON batch").fill(
    JSON.stringify({
      version: 1,
      operations: [
        {
          op: "tasks.add",
          title: "Import dated task",
          dueDate: "2026-12-03",
        },
      ],
    }),
  );
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "Import dated task · 2026-12-03",
  );
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved 1 additions");
  const state = await (await page.request.get("/api/v1/workspace")).json();
  const item = state.items.find(
    (x: { title: string }) => x.title === "Import dated task",
  );
  expect(item.dueDate).toBe("2026-12-03");
  const manual = await page.request.post("/api/v1/batches", {
    headers: {
      Origin: "http://127.0.0.1:3000",
      "Idempotency-Key": crypto.randomUUID(),
    },
    data: {
      version: 1,
      operations: [
        {
          op: "items.update",
          id: item.id,
          expectedRevision: 1,
          data: { title: "Keep later manual edit" },
        },
      ],
    },
  });
  expect(manual.status()).toBe(200);
  await page.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Undo cannot overwrite a later edit",
  );
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(
    page.getByText("Keep later manual edit", { exact: true }),
  ).toHaveCount(1);
  // Leave later suites' due-count fixtures independent of this import.
  expect(
    (
      await page.request.post("/api/v1/batches", {
        headers: {
          Origin: "http://127.0.0.1:3000",
          "Idempotency-Key": crypto.randomUUID(),
        },
        data: {
          version: 1,
          operations: [
            { op: "items.archive", id: item.id, expectedRevision: 2 },
          ],
        },
      })
    ).status(),
  ).toBe(200);
});
test("reserves import and undo request keys from generic browser batches", async ({
  page,
}) => {
  await seed(page, "reserved-keys");
  for (const prefix of ["import:", "undo:"]) {
    const r = await page.request.post("/api/v1/batches", {
      headers: {
        Origin: "http://127.0.0.1:3000",
        "Idempotency-Key": prefix + "reserved",
      },
      data: {
        version: 1,
        operations: [
          {
            op: "items.create",
            id: prefix + "reserved-item",
            data: { title: "Reserved", listId: "reserved-keys" },
          },
        ],
      },
    });
    expect(r.status()).toBe(400);
    expect((await r.json()).code).toBe("INVALID_IDEMPOTENCY_KEY");
  }
});

test("distinguishes same-named sublists in selection and review", async ({
  page,
}) => {
  const r = await page.request.post("/api/v1/batches", {
    headers: {
      Origin: "http://127.0.0.1:3000",
      "Idempotency-Key": crypto.randomUUID(),
    },
    data: {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "parent-a",
          data: { title: "House", kind: "shopping" },
        },
        {
          op: "lists.create",
          id: "parent-b",
          data: { title: "Office", kind: "shopping" },
        },
        {
          op: "lists.create",
          id: "child-a",
          data: { title: "Supplies", kind: "shopping", parentId: "parent-a" },
        },
        {
          op: "lists.create",
          id: "child-b",
          data: { title: "Supplies", kind: "shopping", parentId: "parent-b" },
        },
      ],
    },
  });
  expect(r.status()).toBe(200);
  await page.goto("/shopping");
  await page.getByRole("button", { name: "Import list", exact: true }).click();
  await expect(
    page.getByRole("option", { name: /Office.*Supplies.*child-b/ }),
  ).toHaveCount(1);
  await page.getByLabel("Destination", { exact: true }).selectOption("child-b");
  await page.getByLabel("JSON batch").fill(JSON.stringify(batch));
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Office / Supplies");
  await expect(page.getByRole("dialog")).toContainText("child-b");
});
