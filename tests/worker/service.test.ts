import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { applyBatch, readWorkspace } from "../../src/worker/service";
import type { Actor } from "../../src/domain/contracts";
let mf: Miniflare;
let db: D1Database;
const actor: Actor = {
  id: "owner@example.test",
  scopes: ["workspace:read", "workspace:write"],
};
beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("ok")}}',
    d1Databases: ["DB"],
  });
  db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await db.exec(
    (
      (await readFile("migrations/0001_lists.sql", "utf8")) +
      (await readFile("migrations/0005_notes.sql", "utf8"))
    )
      .split("\n")
      .filter((x) => !x.startsWith("--"))
      .join(" "),
  );
});
afterAll(async () => {
  await mf?.dispose();
});
describe("D1 atomic service", () => {
  it("persists receipts and retries without duplicate rows", async () => {
    const batch = {
      version: 1 as const,
      operations: [
        {
          op: "lists.create" as const,
          id: "home",
          data: { title: "Home", kind: "todo" },
        },
      ],
    };
    const receipt = await applyBatch(db, actor, batch, "request-1");
    expect(await applyBatch(db, actor, batch, "request-1")).toEqual(receipt);
    expect((await readWorkspace(db)).lists).toHaveLength(1);
    await expect(
      applyBatch(
        db,
        actor,
        {
          ...batch,
          operations: [
            {
              ...batch.operations[0],
              data: { title: "Different", kind: "todo" },
            },
          ],
        },
        "request-1",
      ),
    ).rejects.toThrow("IDEMPOTENCY_CONFLICT");
  });
  it("rolls back a failed second operation including receipt/history", async () => {
    const before = await readWorkspace(db);
    await expect(
      applyBatch(
        db,
        actor,
        {
          version: 1,
          operations: [
            {
              op: "items.create",
              id: "discard",
              data: { title: "Discard", listId: "home" },
            },
            {
              op: "items.create",
              id: "invalid",
              data: { title: "Invalid", listId: "missing" },
            },
          ],
        },
        "request-bad",
      ),
    ).rejects.toThrow();
    expect(await readWorkspace(db)).toEqual(before);
    expect(
      (
        await db
          .prepare("SELECT * FROM batch_history WHERE request_id=?")
          .bind("request-bad")
          .all()
      ).results,
    ).toHaveLength(0);
  });
  it("rejects stale record revisions and leaves persisted state unchanged", async () => {
    const before = await readWorkspace(db);
    await expect(
      applyBatch(
        db,
        actor,
        {
          version: 1,
          operations: [
            {
              op: "lists.update",
              id: "home",
              expectedRevision: 10,
              data: { title: "Stale" },
            },
          ],
        },
        "stale",
      ),
    ).rejects.toThrow("REVISION_CONFLICT");
    expect(await readWorkspace(db)).toEqual(before);
  });
  it("serializes racing writers without losing either accepted update", async () => {
    const results = await Promise.allSettled(
      ["one", "two"].map((name) =>
        applyBatch(
          db,
          actor,
          {
            version: 1,
            operations: [
              {
                op: "items.create",
                id: name,
                data: { title: name, listId: "home" },
              },
            ],
          },
          "race-" + name,
        ),
      ),
    );
    const state = await readWorkspace(db);
    const count = results.filter((x) => x.status === "fulfilled").length;
    expect(count).toBeGreaterThan(0);
    expect(state.items).toHaveLength(count);
    for (let i = 0; i < results.length; i++)
      if (results[i].status === "rejected")
        await applyBatch(
          db,
          actor,
          {
            version: 1,
            operations: [
              {
                op: "items.create",
                id: ["one", "two"][i],
                data: { title: "Retry", listId: "home" },
              },
            ],
          },
          "race-" + ["one", "two"][i],
        );
    expect((await readWorkspace(db)).items).toHaveLength(2);
  });
});

it("reconciles an identical retry whose receipt lookup overlaps a commit", async () => {
  const batch = {
    version: 1 as const,
    operations: [
      {
        op: "items.create" as const,
        id: "receipt-race",
        data: { title: "Same request", listId: "home" },
      },
    ],
  };
  let first = true;
  let committed: Awaited<ReturnType<typeof applyBatch>> | undefined;
  const racingDb = new Proxy(db, {
    get(target, key) {
      if (key === "prepare")
        return (sql: string) => {
          const stmt = target.prepare(sql);
          if (!sql.startsWith("SELECT fingerprint,receipt")) return stmt;
          return new Proxy(stmt, {
            get(statement, property) {
              if (property === "bind")
                return (...values: unknown[]) => {
                  const bound = statement.bind(...values);
                  return new Proxy(bound, {
                    get(query, method) {
                      if (method === "first")
                        return async () => {
                          const result = await query.first();
                          if (first) {
                            first = false;
                            committed = await applyBatch(
                              db,
                              actor,
                              batch,
                              "receipt-race-key",
                            );
                          }
                          return result;
                        };
                      const value = Reflect.get(query, method);
                      return typeof value === "function"
                        ? value.bind(query)
                        : value;
                    },
                  });
                };
              const value = Reflect.get(statement, property);
              return typeof value === "function"
                ? value.bind(statement)
                : value;
            },
          });
        };
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  expect(await applyBatch(racingDb, actor, batch, "receipt-race-key")).toEqual(
    committed,
  );
});

it("persists notes and checklists with revision guards and exact retries", async () => {
  const batch = {
    version: 1 as const,
    operations: [
      {
        op: "notes.create" as const,
        id: "recipe-note",
        data: {
          title: "Bread",
          body: "Mix and bake",
          section: "Recipes",
          checklist: [{ id: "flour", text: "Flour", checked: true }],
        },
      },
    ],
  };
  const receipt = await applyBatch(db, actor, batch, "note-create");
  expect(await applyBatch(db, actor, batch, "note-create")).toEqual(receipt);
  const note = (await readWorkspace(db)).notes.find(
    (row) => row.id === "recipe-note",
  )!;
  expect(note.checklist[0].checked).toBe(true);
  await applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: [
        {
          op: "notes.update",
          id: note.id,
          expectedRevision: note.revision,
          data: { body: "Rest before baking" },
        },
      ],
    },
    "note-edit",
  );
  await expect(
    applyBatch(
      db,
      actor,
      {
        version: 1,
        operations: [
          { op: "notes.archive", id: note.id, expectedRevision: note.revision },
        ],
      },
      "note-stale",
    ),
  ).rejects.toThrow("REVISION_CONFLICT");
  expect(
    (await readWorkspace(db)).notes.find((row) => row.id === note.id)?.body,
  ).toBe("Rest before baking");
});
