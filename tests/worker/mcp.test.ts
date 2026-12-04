import { afterAll, beforeAll, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { applyBatch, readWorkspace } from "../../src/worker/service";
import {
  appendItems,
  listItems,
  listTargets,
  type ConnectionGrant,
} from "../../src/worker/mcp-actions";
import type { Actor } from "../../src/domain/contracts";

const owner: Actor = { id: "owner", scopes: ["workspace:write"] };
const grant: ConnectionGrant = {
  id: "fixture-connection",
  listIds: ["allowed"],
  scopes: ["lists:read", "lists:append"],
};
let mf: Miniflare;
let db: D1Database;

beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("ok")}}',
    d1Databases: ["DB"],
  });
  db = (await mf.getD1Database("DB")) as unknown as D1Database;
  for (const filename of [
    "0001_lists.sql",
    "0002_imports.sql",
    "0003_passkeys.sql",
    "0005_notes.sql",
    "0004_mcp_connections.sql",
  ]) {
    await db.exec(
      (await readFile("migrations/" + filename, "utf8"))
        .split("\n")
        .filter((line) => !line.startsWith("--"))
        .join(" "),
    );
  }
  await db
    .prepare(
      "INSERT INTO mcp_connections(id, auth_version, client_name, created_at) VALUES (?,0,?,?)",
    )
    .bind(grant.id, "Fixture", Date.now())
    .run();
  await applyBatch(
    db,
    owner,
    {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "private",
          data: { title: "Private", kind: "todo" },
        },
        {
          op: "lists.create",
          id: "allowed",
          data: { title: "Allowed", kind: "todo", parentId: "private" },
        },
        {
          op: "items.create",
          id: "private-item",
          data: { title: "Private content", listId: "private" },
        },
      ],
    },
    "seed-mcp",
  );
});
afterAll(async () => mf?.dispose());

it("returns only granted active destinations and blocks out-of-scope reads", async () => {
  expect(await listTargets(db, grant)).toEqual([
    { id: "allowed", kind: "todo", name: "Allowed" },
  ]);
  await expect(listItems(db, grant, "private", 0)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await listItems(db, grant, "allowed", 0)).toMatchObject({
    items: [],
    nextOffset: null,
  });
});

it("appends exact retries once and rejects changes under the same request ID", async () => {
  const batch = {
    listId: "allowed",
    requestId: "retry",
    items: [{ title: "From chat", dueDate: "2026-12-04" }],
  };
  const receipt = await appendItems(db, grant, batch);
  expect(await appendItems(db, grant, batch)).toEqual(receipt);
  await expect(
    appendItems(db, grant, { ...batch, items: [{ title: "Changed" }] }),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  const { items } = await listItems(db, grant, "allowed", 0);
  expect(items).toMatchObject([{ title: "From chat", dueDate: "2026-12-04" }]);
  expect(
    (await readWorkspace(db)).items.filter(
      (item) => item.title === "From chat",
    ),
  ).toHaveLength(1);
});

it("rejects writes without append scope and blocks a revoked connection", async () => {
  const batch = {
    listId: "allowed",
    requestId: "after-revoke",
    items: [{ title: "Unauthorized" }],
  };
  await expect(
    appendItems(db, { ...grant, scopes: ["lists:read"] }, batch),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await db
    .prepare("UPDATE mcp_connections SET revoked_at=? WHERE id=?")
    .bind(Date.now(), grant.id)
    .run();
  await expect(listTargets(db, grant)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(appendItems(db, grant, batch)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(
    (await readWorkspace(db)).items.some(
      (item) => item.title === "Unauthorized",
    ),
  ).toBe(false);
});

it("caps attempts on a connection without creating an extra item", async () => {
  const limited = { ...grant, id: "limited-connection" };
  await db
    .prepare(
      "INSERT INTO mcp_connections(id,auth_version,client_name,created_at,write_minute,write_attempts) VALUES (?,0,?,?,?,10)",
    )
    .bind(limited.id, "Fixture", Date.now(), Math.floor(Date.now() / 60000))
    .run();
  await expect(
    appendItems(db, limited, {
      listId: "allowed",
      requestId: "rate-limited",
      items: [{ title: "Rate limited" }],
    }),
  ).rejects.toMatchObject({ code: "MCP_RATE_LIMIT" });
  expect(
    (await readWorkspace(db)).items.some(
      (item) => item.title === "Rate limited",
    ),
  ).toBe(false);
});

it("invalidates connections on an earlier owner authentication version", async () => {
  const oldGrant = { ...grant, id: "old-owner-connection" };
  await db
    .prepare(
      "INSERT INTO mcp_connections(id,auth_version,client_name,created_at) VALUES (?,0,?,?)",
    )
    .bind(oldGrant.id, "Fixture", Date.now())
    .run();
  await db
    .prepare("UPDATE auth_owner SET auth_version=auth_version+1 WHERE id=1")
    .run();
  await expect(listTargets(db, oldGrant)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});
