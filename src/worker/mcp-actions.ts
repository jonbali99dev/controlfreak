import { z } from "zod";
import { ActionError, type Actor } from "../domain/contracts";
import { itemIsVisible, listIsVisible } from "../domain/selectors";
import { isActiveConnection } from "./mcp-grants";
import { applyBatch, readWorkspace } from "./service";

export const mcpScopes = ["lists:read", "lists:append"] as const;
export const listIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const appendSchema = z.strictObject({
  listId: listIdSchema,
  requestId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  items: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(200),
        dueDate: z.iso.date().optional(),
        quantity: z.string().trim().max(80).optional(),
      }),
    )
    .min(1)
    .max(25),
});

export const grantSchema = z.strictObject({
  id: listIdSchema,
  listIds: z.array(listIdSchema).min(1).max(25),
  scopes: z.array(z.enum(mcpScopes)).min(1).max(mcpScopes.length),
});
export type ConnectionGrant = z.infer<typeof grantSchema>;

async function requireScope(
  db: D1Database,
  grant: ConnectionGrant,
  scope: (typeof mcpScopes)[number],
  listId?: string,
) {
  if (
    !grant.scopes.includes(scope) ||
    (listId !== undefined && !grant.listIds.includes(listId)) ||
    !(await isActiveConnection(db, grant.id))
  )
    throw new ActionError("FORBIDDEN");
}

export async function listTargets(db: D1Database, grant: ConnectionGrant) {
  await requireScope(db, grant, "lists:read");
  const state = await readWorkspace(db);
  return state.lists
    .filter(
      (list) =>
        grant.listIds.includes(list.id) && listIsVisible(state, list.id),
    )
    .map((list) => ({
      id: list.id,
      kind: list.kind,
      name: list.title,
    }));
}

export async function listItems(
  db: D1Database,
  grant: ConnectionGrant,
  listId: string,
  offset: number,
) {
  await requireScope(db, grant, "lists:read", listId);
  const state = await readWorkspace(db);
  if (!listIsVisible(state, listId)) throw new ActionError("FORBIDDEN");
  const visible = state.items.filter(
    (item) => item.listId === listId && itemIsVisible(state, item.id),
  );
  return {
    items: visible
      .slice(offset, offset + 25)
      .map(({ id, title, dueDate, quantity, completed, parentId }) => ({
        id,
        title,
        dueDate,
        quantity,
        completed,
        parentId,
      })),
    nextOffset: offset + 25 < visible.length ? offset + 25 : null,
  };
}

async function consumeWriteAttempt(db: D1Database, id: string) {
  const minute = Math.floor(Date.now() / 60000);
  const result = await db
    .prepare(
      "UPDATE mcp_connections SET write_attempts=CASE WHEN write_minute=? THEN write_attempts+1 ELSE 1 END, write_minute=? WHERE id=? AND (write_minute!=? OR write_attempts<10) RETURNING write_attempts",
    )
    .bind(minute, minute, id, minute)
    .first();
  if (!result) throw new ActionError("MCP_RATE_LIMIT");
}

export async function appendItems(
  db: D1Database,
  grant: ConnectionGrant,
  input: unknown,
) {
  const parsed = appendSchema.safeParse(input);
  if (!parsed.success) throw new ActionError("INVALID_BATCH");
  const { listId, requestId, items } = parsed.data;
  await requireScope(db, grant, "lists:append", listId);
  await consumeWriteAttempt(db, grant.id);
  const state = await readWorkspace(db);
  const list = state.lists.find((entry) => entry.id === listId);
  if (!list || !listIsVisible(state, listId))
    throw new ActionError("FORBIDDEN");
  if (
    items.some((item) =>
      list.kind === "shopping"
        ? item.dueDate !== undefined
        : item.quantity !== undefined,
    )
  )
    throw new ActionError("DESTINATION_KIND_MISMATCH");
  const key = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(grant.id + ":" + requestId),
  );
  const stableId = Array.from(new Uint8Array(key), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const actor: Actor = {
    id: "mcp:" + grant.id,
    scopes: [list.kind === "shopping" ? "shopping:add" : "tasks:add"],
    allowedListIds: [listId],
  };
  const receipt = await applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: items.map((item, index) => ({
        op: "items.create",
        id: "mcp-" + stableId + "-" + index,
        data: { ...item, listId },
      })),
    },
    requestId,
    { kind: "mcp", connectionId: grant.id },
  );
  return { batchId: receipt.batchId, appliedCount: receipt.appliedCount };
}
