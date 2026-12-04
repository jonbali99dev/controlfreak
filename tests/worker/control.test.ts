import { afterAll, beforeAll, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { runControlCommand } from "../../src/worker/control";
import { applyBatch } from "../../src/worker/service";

let runtime: Miniflare;
let db: D1Database;

beforeAll(async () => {
  runtime = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok"); } }',
    d1Databases: ["DB"],
  });
  db = (await runtime.getD1Database("DB")) as unknown as D1Database;
  await db.exec(
    (
      (await readFile("migrations/0001_lists.sql", "utf8")) +
      (await readFile("migrations/0005_notes.sql", "utf8"))
    )
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join(" "),
  );
});

afterAll(async () => runtime?.dispose());

it("applies project and list changes without an import and reads live owner edits", async () => {
  const request = {
    action: "apply",
    requestId: "control-flow",
    batch: {
      version: 1,
      operations: [
        {
          op: "projects.create",
          id: "control-project",
          data: {
            code: "cf",
            title: "Project",
            handoff: "https://example.com/handoff",
          },
        },
        {
          op: "lists.create",
          id: "control-list",
          data: { kind: "todo", projectId: "control-project", title: "Plan" },
        },
        {
          op: "items.create",
          id: "control-task",
          data: {
            listId: "control-list",
            title: "Task",
            dueDate: "2026-12-04",
          },
        },
        {
          op: "chats.create",
          id: "control-chat",
          data: {
            projectId: "control-project",
            title: "Chat",
            url: "https://chatgpt.com/c/demo",
            confirmed: true,
          },
        },
      ],
    },
  };
  const apply = await runControlCommand(db, request);
  expect(apply).toMatchObject({ ok: true, receipt: { appliedCount: 4 } });
  expect(await runControlCommand(db, request)).toEqual(apply);
  expect(
    await runControlCommand(db, {
      ...request,
      batch: {
        ...request.batch,
        operations: request.batch.operations.slice(0, 1),
      },
    }),
  ).toMatchObject({ ok: false, code: "IDEMPOTENCY_CONFLICT" });
  await applyBatch(
    db,
    { id: "owner", scopes: ["workspace:write"] },
    {
      version: 1,
      operations: [
        {
          op: "items.update",
          id: "control-task",
          expectedRevision: 1,
          data: { title: "Updated from app" },
        },
      ],
    },
    "edit-in-app",
  );
  expect(
    await runControlCommand(db, { action: "sweep", on: "2026-12-04" }),
  ).toMatchObject({
    ok: true,
    workspaceRevision: 2,
    counts: { Today: 1 },
    items: [
      {
        id: "control-task",
        title: "Updated from app",
        revision: 2,
        listTitle: "Plan",
      },
    ],
  });
  expect(
    await runControlCommand(db, {
      action: "read",
      entity: "chats",
      projectId: "control-project",
    }),
  ).toMatchObject({
    ok: true,
    records: [{ id: "control-chat", confirmed: true }],
  });
  expect(
    await runControlCommand(db, {
      action: "apply",
      requestId: "stale",
      batch: {
        version: 1,
        operations: [
          { op: "items.archive", id: "control-task", expectedRevision: 1 },
        ],
      },
    }),
  ).toMatchObject({ ok: false, code: "REVISION_CONFLICT" });
});

it("rejects commands outside the workspace contract", async () => {
  expect(
    await runControlCommand(db, { action: "sql", sql: "SELECT 1" }),
  ).toEqual({ ok: false, code: "INVALID_COMMAND" });
});
