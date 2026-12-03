import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { applyBatch, readWorkspace } from "../../src/worker/service";
import {
  createPreview,
  applyPreview,
  undoImport,
} from "../../src/worker/imports";
import { pullInboxPreview } from "../../src/worker/inbox";
import type { Actor } from "../../src/domain/contracts";
let mf: Miniflare;
let db: D1Database;
let inbox: D1Database;
const owner: Actor = {
  id: "owner@example.test",
  scopes: ["workspace:read", "workspace:write"],
};
const batch = {
  version: 1,
  operations: [
    { op: "shopping.add", title: "Milk", quantity: "2 L" },
    { op: "shopping.add", title: "Eggs", quantity: "12" },
  ],
};
beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("ok")}}',
    d1Databases: ["DB", "INBOX"],
  });
  db = (await mf.getD1Database("DB")) as unknown as D1Database;
  inbox = (await mf.getD1Database("INBOX")) as unknown as D1Database;
  await inbox.exec(
    (await readFile("migrations-inbox/0001_inbox.sql", "utf8")).replaceAll(
      "\n",
      " ",
    ),
  );
  for (const file of ["0001_lists.sql", "0002_imports.sql"])
    await db.exec(
      (await readFile("migrations/" + file, "utf8"))
        .split("\n")
        .filter((x) => !x.startsWith("--"))
        .join(" "),
    );
});
afterAll(async () => {
  await mf?.dispose();
});
beforeEach(async () => {
  await db.exec(
    "DELETE FROM import_commits; DELETE FROM import_previews; DELETE FROM batch_history; DELETE FROM items; DELETE FROM lists; UPDATE workspace SET revision=0;",
  );
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "groceries",
          data: { title: "Groceries", kind: "shopping" },
        },
        {
          op: "lists.create",
          id: "tasks",
          data: { title: "Tasks", kind: "todo" },
        },
      ],
    },
    "seed",
  );
});
it("pulls a staged inbox batch for review, and an exact retry never saves twice", async () => {
  const id = "5480083d-8eed-4bab-80a1-11862be11feb";
  const stage = { destinationId: "groceries", batch };
  await inbox
    .prepare("INSERT INTO inbox_requests(id,payload) VALUES (?,?)")
    .bind(id, JSON.stringify(stage))
    .run();
  const preview = await pullInboxPreview(db, inbox, owner, { requestId: id });
  expect(preview.operations).toEqual(batch.operations);
  expect((await readWorkspace(db)).items).toEqual([]);
  await db.prepare("UPDATE import_previews SET expires_at=0").run();
  const renewed = await pullInboxPreview(db, inbox, owner, { requestId: id });
  expect(renewed.previewId).toBe(preview.previewId);
  const receipt = await applyPreview(db, owner, renewed.previewId);
  const retry = await pullInboxPreview(db, inbox, owner, { requestId: id });
  expect(await applyPreview(db, owner, retry.previewId)).toEqual(receipt);
  expect((await readWorkspace(db)).items).toHaveLength(2);
  await inbox
    .prepare("UPDATE inbox_requests SET payload=? WHERE id=?")
    .bind(
      JSON.stringify({
        ...stage,
        batch: {
          ...batch,
          operations: [{ op: "shopping.add", title: "Changed" }],
        },
      }),
      id,
    )
    .run();
  await expect(
    pullInboxPreview(db, inbox, owner, { requestId: id }),
  ).rejects.toThrow("INBOX_CONTENT_CONFLICT");
});

it("rejects staged structural operations before preview or save", async () => {
  const id = "f98b264e-91c3-4591-b7f9-03d1310a2664";
  await inbox
    .prepare("INSERT INTO inbox_requests(id,payload) VALUES (?,?)")
    .bind(
      id,
      JSON.stringify({
        destinationId: "groceries",
        batch: {
          version: 1,
          operations: [{ op: "lists.create", title: "Nested" }],
        },
      }),
    )
    .run();
  await expect(
    pullInboxPreview(db, inbox, owner, { requestId: id }),
  ).rejects.toThrow("INVALID_BATCH");
  expect((await readWorkspace(db)).items).toEqual([]);
});

it("previews exact additions without writing items and returnsSameReceiptOnRetry", async () => {
  const preview = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  expect(preview.destination.title).toBe("Groceries");
  expect(preview.operations).toEqual(batch.operations);
  expect((await readWorkspace(db)).items).toEqual([]);
  const receipt = await applyPreview(db, owner, preview.previewId);
  expect(receipt.appliedCount).toBe(2);
  expect(await applyPreview(db, owner, preview.previewId)).toEqual(receipt);
  expect(
    (await readWorkspace(db)).items.map((x) => [x.title, x.quantity]),
  ).toEqual([
    ["Milk", "2 L"],
    ["Eggs", "12"],
  ]);
});
it("rejectsInvalidBatchWithoutPartialWrites", async () => {
  for (const invalid of [
    {
      ...batch,
      operations: [batch.operations[0], { op: "shopping.add", title: "" }],
    },
    { ...batch, operations: [{ op: "shopping.add", title: "x", extra: true }] },
    {
      ...batch,
      operations: Array.from({ length: 26 }, () => batch.operations[0]),
    },
    {
      ...batch,
      operations: [{ op: "tasks.add", title: "x", dueDate: "2026-02-30" }],
    },
    { ...batch, operations: [{ op: "shopping.add", title: "x".repeat(201) }] },
    { ...batch, operations: [{ op: "shopping.add", title: "x\u0000" }] },
  ])
    await expect(
      createPreview(db, owner, { batch: invalid, destinationId: "groceries" }),
    ).rejects.toThrow();
  expect(
    (await db.prepare("SELECT * FROM import_previews").all()).results,
  ).toHaveLength(0);
  expect((await readWorkspace(db)).items).toEqual([]);
});
it("rejectsExpiredPreview and cross-owner application", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await expect(
    applyPreview(db, { ...owner, id: "other" }, p.previewId),
  ).rejects.toThrow("PREVIEW_NOT_FOUND");
  await db.prepare("UPDATE import_previews SET expires_at=0").run();
  await expect(applyPreview(db, owner, p.previewId)).rejects.toThrow(
    "PREVIEW_EXPIRED",
  );
  expect((await readWorkspace(db)).items).toEqual([]);
});
it("revalidates archived destination at apply and rejects all additions", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        { op: "lists.archive", id: "groceries", expectedRevision: 1 },
      ],
    },
    "archive",
  );
  await expect(applyPreview(db, owner, p.previewId)).rejects.toThrow(
    "ARCHIVED_DESTINATION",
  );
  expect((await readWorkspace(db)).items).toEqual([]);
});
it("undoes all import additions once with a repeatable receipt", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  const receipt = await applyPreview(db, owner, p.previewId);
  const undo = await undoImport(db, owner, receipt.batchId);
  expect(await undoImport(db, owner, receipt.batchId)).toEqual(undo);
  expect((await readWorkspace(db)).items.every((x) => x.archivedAt)).toBe(true);
});
it("preservesLaterEditOnUndo and rolls back the whole inverse batch", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  const receipt = await applyPreview(db, owner, p.previewId);
  const item = (await readWorkspace(db)).items[1];
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.update",
          id: item.id,
          expectedRevision: 1,
          data: { title: "Manual edit" },
        },
      ],
    },
    "manual",
  );
  const before = await readWorkspace(db);
  await expect(undoImport(db, owner, receipt.batchId)).rejects.toThrow(
    "REVISION_CONFLICT",
  );
  expect(await readWorkspace(db)).toEqual(before);
});
it("rejectsOutOfScopeTarget and scope escalation through generic actions", async () => {
  const scoped: Actor = {
    id: "connection",
    scopes: ["shopping:add"],
    allowedListIds: ["groceries"],
  };
  await expect(
    applyBatch(
      db,
      scoped,
      {
        version: 1,
        operations: [
          {
            op: "items.create",
            id: "wrong",
            data: { title: "Wrong", listId: "tasks" },
          },
        ],
      },
      "wrong",
    ),
  ).rejects.toThrow("FORBIDDEN");
  await expect(
    applyBatch(
      db,
      scoped,
      {
        version: 1,
        operations: [
          {
            op: "lists.create",
            id: "new",
            data: { title: "New", kind: "shopping" },
          },
        ],
      },
      "escalate",
    ),
  ).rejects.toThrow("FORBIDDEN");
  await applyBatch(
    db,
    scoped,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "allowed",
          data: { title: "Allowed", listId: "groceries" },
        },
      ],
    },
    "allowed",
  );
  await expect(
    applyBatch(
      db,
      scoped,
      {
        version: 1,
        operations: [
          {
            op: "items.update",
            id: "allowed",
            expectedRevision: 1,
            data: { title: "No update" },
          },
        ],
      },
      "update",
    ),
  ).rejects.toThrow("FORBIDDEN");
});
it("canonical retries match and conflictsOnReusedKeyWithChangedPayload", async () => {
  const receipt = await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "canonical",
          data: { title: "Original", listId: "tasks" },
        },
      ],
    },
    "canonical",
  );
  expect(
    await applyBatch(
      db,
      owner,
      {
        operations: [
          {
            data: { listId: "tasks", title: "Original" },
            id: "canonical",
            op: "items.create",
          },
        ],
        version: 1,
      },
      "canonical",
    ),
  ).toEqual(receipt);
  await expect(
    applyBatch(
      db,
      owner,
      {
        version: 1,
        operations: [
          {
            op: "items.create",
            id: "canonical",
            data: { title: "Changed", listId: "tasks" },
          },
        ],
      },
      "canonical",
    ),
  ).rejects.toThrow("IDEMPOTENCY_CONFLICT");
});
it("rolls back SQL writes and history when persistence fails midway", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await db.exec(
    "CREATE TRIGGER fail_import BEFORE INSERT ON items WHEN json_extract(NEW.data,'$.title')='Eggs' BEGIN SELECT RAISE(ABORT,'fixture'); END;",
  );
  const before = await readWorkspace(db);
  await expect(applyPreview(db, owner, p.previewId)).rejects.toThrow(
    "PERSISTENCE_FAILED",
  );
  expect(await readWorkspace(db)).toEqual(before);
  expect(
    (
      await db
        .prepare("SELECT * FROM batch_history WHERE request_id LIKE 'import:%'")
        .all()
    ).results,
  ).toEqual([]);
  await db.exec("DROP TRIGGER fail_import;");
  expect((await applyPreview(db, owner, p.previewId)).appliedCount).toBe(2);
});
it("denies scoped retries after capability or destination access is removed", async () => {
  const action = {
    version: 1 as const,
    operations: [
      {
        op: "items.create" as const,
        id: "grant-retry",
        data: { title: "Granted", listId: "groceries" },
      },
    ],
  };
  const scoped: Actor = {
    id: "grant",
    scopes: ["shopping:add"],
    allowedListIds: ["groceries"],
  };
  await applyBatch(db, scoped, action, "grant-retry");
  await expect(
    applyBatch(db, { ...scoped, scopes: [] }, action, "grant-retry"),
  ).rejects.toThrow("FORBIDDEN");
  await expect(
    applyBatch(db, { ...scoped, allowedListIds: [] }, action, "grant-retry"),
  ).rejects.toThrow("FORBIDDEN");
});
it("same-preview concurrent writes return one batch and one set of items", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  const [a, b] = await Promise.all([
    applyPreview(db, owner, p.previewId),
    applyPreview(db, owner, p.previewId),
  ]);
  expect(a).toEqual(b);
  expect((await readWorkspace(db)).items).toHaveLength(2);
});
it("returns INVALID_BATCH for malformed generic payloads", async () => {
  for (const input of [null, [], "text", { version: 1, operations: [null] }]) {
    await expect(
      applyBatch(db, owner, input as never, "malformed"),
    ).rejects.toThrow("INVALID_BATCH");
  }
});
it("returns INVALID_BATCH for malformed scoped payloads", async () => {
  const scoped: Actor = {
    id: "connection",
    scopes: ["shopping:add"],
    allowedListIds: ["groceries"],
  };
  for (const input of [null, [], { version: 1, operations: [null] }]) {
    await expect(
      applyBatch(db, scoped, input as never, "malformed-scoped"),
    ).rejects.toMatchObject({ code: "INVALID_BATCH" });
  }
});
it("rejects a scoped append that sets position or completion", async () => {
  const scoped: Actor = {
    id: "connection",
    scopes: ["shopping:add"],
    allowedListIds: ["groceries"],
  };
  for (const extra of [{ position: 0 }, { completed: false }]) {
    await expect(
      applyBatch(
        db,
        scoped,
        {
          version: 1,
          operations: [{
            op: "items.create",
            id: "scoped-item",
            data: { title: "Scoped", listId: "groceries", ...extra },
          }],
        },
        "forbidden-field",
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", operationIndex: 0 });
  }
  expect((await readWorkspace(db)).items).toEqual([]);
});
it("appends scoped additions after existing items in request order", async () => {
  await applyBatch(db, owner, {
    version: 1,
    operations: [{
      op: "items.create",
      id: "existing-item",
      data: { title: "Existing", listId: "groceries", position: 12 },
    }],
  }, "existing");
  const scoped: Actor = {
    id: "connection",
    scopes: ["shopping:add"],
    allowedListIds: ["groceries"],
  };
  await applyBatch(db, scoped, {
    version: 1,
    operations: ["Milk", "Eggs"].map((title, index) => ({
      op: "items.create",
      id: "scoped-" + index,
      data: { title, listId: "groceries" },
    })),
  }, "scoped-append");
  const { items } = await readWorkspace(db);
  expect(items.map(({ title, position }) => [title, position])).toEqual([
    ["Existing", 12],
    ["Milk", 13],
    ["Eggs", 14],
  ]);
});
it("scopes identical request IDs to independent actors", async () => {
  const a = await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "owner-add",
          data: { title: "Owner", listId: "groceries" },
        },
      ],
    },
    "shared-key",
  );
  const b = await applyBatch(
    db,
    {
      id: "connection",
      scopes: ["shopping:add"],
      allowedListIds: ["groceries"],
    },
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "connection-add",
          data: { title: "Connection", listId: "groceries" },
        },
      ],
    },
    "shared-key",
  );
  expect(a.batchId).not.toBe(b.batchId);
  expect((await readWorkspace(db)).items).toHaveLength(2);
});
it("rejects an existing receipt whose fingerprint does not match the immutable preview", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await applyPreview(db, owner, p.previewId);
  await db
    .prepare(
      "UPDATE batch_history SET fingerprint='c1:wrong' WHERE request_id=?",
    )
    .bind("import:" + p.previewId)
    .run();
  await expect(applyPreview(db, owner, p.previewId)).rejects.toThrow(
    "IDEMPOTENCY_CONFLICT",
  );
});
it("legacy public import-like keys cannot shadow a new preview", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  const manual = await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "legacy-shadow",
          data: { title: "Manual", listId: "tasks" },
        },
      ],
    },
    "import_" + p.previewId,
  );
  const actual = await applyPreview(db, owner, p.previewId);
  expect(actual.batchId).not.toBe(manual.batchId);
  expect(actual.appliedCount).toBe(2);
});
it("cannot undo a manual batch that happens to use an import-like key", async () => {
  const receipt = await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "manual-like",
          data: { title: "Manual", listId: "tasks" },
        },
      ],
    },
    "import_manual-key",
  );
  await expect(undoImport(db, owner, receipt.batchId)).rejects.toThrow(
    "IMPORT_NOT_FOUND",
  );
});
it("rejects a destination kind change between review and commit", async () => {
  const p = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "lists.update",
          id: "groceries",
          expectedRevision: 1,
          data: { kind: "todo" },
        },
      ],
    },
    "kind-change",
  );
  await expect(applyPreview(db, owner, p.previewId)).rejects.toThrow(
    "DESTINATION_KIND_MISMATCH",
  );
  expect((await readWorkspace(db)).items).toHaveLength(0);
});
it("applies valid non-ASCII public batches even when trusted actions expand past 16 KiB", async () => {
  const input = {
    batch: {
      version: 1,
      operations: Array.from({ length: 25 }, () => ({
        op: "shopping.add",
        title: "界".repeat(200),
      })),
    },
    destinationId: "groceries",
  };
  expect(
    new TextEncoder().encode(JSON.stringify(input)).byteLength,
  ).toBeLessThan(16384);
  const p = await createPreview(db, owner, input);
  expect((await applyPreview(db, owner, p.previewId)).appliedCount).toBe(25);
});
it("assigns distinct append positions at commit for previews reviewed together", async () => {
  const a = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  const b = await createPreview(db, owner, {
    batch,
    destinationId: "groceries",
  });
  await applyPreview(db, owner, a.previewId);
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "items.create",
          id: "between-previews",
          data: { title: "Manual append", listId: "groceries", position: 2 },
        },
      ],
    },
    "between-previews",
  );
  await applyPreview(db, owner, b.previewId);
  const rows = (await readWorkspace(db)).items;
  expect(rows.map((x) => x.position)).toEqual([0, 1, 2, 3, 4]);
  expect(rows.map((x) => x.title)).toEqual([
    "Milk",
    "Eggs",
    "Manual append",
    "Milk",
    "Eggs",
  ]);
});
