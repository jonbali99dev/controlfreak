import {
  ActionError,
  type ActionBatch,
  type Actor,
  type BatchReceipt,
  type Entity,
  type Workspace,
} from "../domain/contracts";
import { applyOperations } from "../domain/lists";
const entities: Entity[] = ["projects", "lists", "items", "chats"];
export async function readWorkspace(db: D1Database): Promise<Workspace> {
  const results = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT revision FROM workspace WHERE id=1"),
    ...entities.map((table) =>
      db.prepare(`SELECT data FROM ${table} ORDER BY position,id`),
    ),
  ]);
  const state: Workspace = {
    revision: Number(results[0].results[0].revision),
    projects: [],
    lists: [],
    items: [],
    chats: [],
  };
  for (let i = 0; i < entities.length; i++)
    Object.assign(state, {
      [entities[i]]: results[i + 1].results.map((row) =>
        JSON.parse(String(row.data)),
      ),
    });
  state.items = state.items.map((item) => ({
    ...item,
    parentId: item.parentId ?? null,
    description: item.description ?? "",
    urgent: item.urgent ?? false,
  }));
  return state;
}
export async function applyBatch(
  db: D1Database,
  actor: Actor,
  batch: ActionBatch,
  requestId: string,
): Promise<BatchReceipt> {
  if (!actor.scopes.includes("workspace:write"))
    throw new ActionError("FORBIDDEN");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(requestId))
    throw new ActionError("INVALID_IDEMPOTENCY_KEY");
  const encoded = new TextEncoder().encode(JSON.stringify(batch));
  if (encoded.length > 16384) throw new ActionError("BATCH_TOO_LARGE");
  const fingerprint = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoded)),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const prior = await db
    .prepare(
      "SELECT fingerprint,receipt FROM batch_history WHERE actor_id=? AND request_id=?",
    )
    .bind(actor.id, requestId)
    .first<{ fingerprint: string; receipt: string }>();
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      throw new ActionError("IDEMPOTENCY_CONFLICT");
    return JSON.parse(prior.receipt);
  }
  const before = await readWorkspace(db);
  let after: Workspace;
  try {
    after = applyOperations(before, actor, batch);
  } catch (error) {
    // A same-key writer may commit between the receipt lookup and workspace read.
    const committed = await db
      .prepare(
        "SELECT fingerprint,receipt FROM batch_history WHERE actor_id=? AND request_id=?",
      )
      .bind(actor.id, requestId)
      .first<{ fingerprint: string; receipt: string }>();
    if (committed) {
      if (committed.fingerprint !== fingerprint)
        throw new ActionError("IDEMPOTENCY_CONFLICT");
      return JSON.parse(committed.receipt);
    }
    throw error;
  }
  const receipt: BatchReceipt = {
    batchId: crypto.randomUUID(),
    appliedCount: batch.operations.length,
    affectedIds: [...new Set(batch.operations.map((x) => x.id))].slice(0, 5),
    workspaceRevision: after.revision,
  };
  const statements = [
    db
      .prepare(
        "UPDATE workspace SET revision=revision+1 WHERE id=1 AND revision=?",
      )
      .bind(before.revision),
    db.prepare("INSERT INTO mutation_guard(value) VALUES (changes())"),
    db.prepare("DELETE FROM mutation_guard"),
  ];
  // Persist only touched records; workspace CAS protects validation against races.
  const touched = new Set(batch.operations.map((op) => op.id));
  for (const row of after.projects.filter((x) => touched.has(x.id)))
    statements.push(
      db
        .prepare(
          "INSERT INTO projects(id,code,revision,position,archived_at,data) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code,revision=excluded.revision,position=excluded.position,archived_at=excluded.archived_at,data=excluded.data",
        )
        .bind(
          row.id,
          row.code,
          row.revision,
          row.position,
          row.archivedAt,
          JSON.stringify(row),
        ),
    );
  for (const row of after.lists.filter((x) => touched.has(x.id)))
    statements.push(
      db
        .prepare(
          "INSERT INTO lists(id,kind,parent_id,project_id,revision,position,archived_at,data) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,parent_id=excluded.parent_id,project_id=excluded.project_id,revision=excluded.revision,position=excluded.position,archived_at=excluded.archived_at,data=excluded.data",
        )
        .bind(
          row.id,
          row.kind,
          row.parentId,
          row.projectId,
          row.revision,
          row.position,
          row.archivedAt,
          JSON.stringify(row),
        ),
    );
  for (const row of after.items.filter((x) => touched.has(x.id)))
    statements.push(
      db
        .prepare(
          "INSERT INTO items(id,list_id,due_date,completed,revision,position,archived_at,data) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET list_id=excluded.list_id,due_date=excluded.due_date,completed=excluded.completed,revision=excluded.revision,position=excluded.position,archived_at=excluded.archived_at,data=excluded.data",
        )
        .bind(
          row.id,
          row.listId,
          row.dueDate,
          row.completed ? 1 : 0,
          row.revision,
          row.position,
          row.archivedAt,
          JSON.stringify(row),
        ),
    );
  for (const row of after.chats.filter((x) => touched.has(x.id)))
    statements.push(
      db
        .prepare(
          "INSERT INTO chats(id,project_id,revision,position,archived_at,data) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,revision=excluded.revision,position=excluded.position,archived_at=excluded.archived_at,data=excluded.data",
        )
        .bind(
          row.id,
          row.projectId,
          row.revision,
          row.position,
          row.archivedAt,
          JSON.stringify(row),
        ),
    );
  statements.push(
    db
      .prepare(
        "INSERT INTO batch_history(actor_id,request_id,fingerprint,receipt,before_state,after_state,created_at) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        actor.id,
        requestId,
        fingerprint,
        JSON.stringify(receipt),
        JSON.stringify(before),
        JSON.stringify(after),
        new Date().toISOString(),
      ),
  );
  try {
    await db.batch(statements);
  } catch {
    const retry = await db
      .prepare(
        "SELECT fingerprint,receipt FROM batch_history WHERE actor_id=? AND request_id=?",
      )
      .bind(actor.id, requestId)
      .first<{ fingerprint: string; receipt: string }>();
    if (retry) {
      if (retry.fingerprint !== fingerprint)
        throw new ActionError("IDEMPOTENCY_CONFLICT");
      return JSON.parse(retry.receipt);
    }
    if ((await readWorkspace(db)).revision !== before.revision)
      throw new ActionError("REVISION_CONFLICT");
    throw new ActionError("PERSISTENCE_FAILED");
  }
  return receipt;
}
