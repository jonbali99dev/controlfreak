import {
  ActionError,
  canonicalJson,
  type ActionBatch,
  type Actor,
  type BatchReceipt,
  type Entity,
  type Workspace,
} from "../domain/contracts";
import { applyOperations, authorizeOperations } from "../domain/lists";
import { activeConnectionSql, isActiveConnection } from "./mcp-grants";
type BatchContext =
  | {
      kind: "import";
      previewId: string;
      destinationId: string;
      destinationKind: "todo" | "shopping";
    }
  | { kind: "import-undo"; sourceBatchId: string }
  | { kind: "mcp"; connectionId: string };
const entities: Entity[] = ["projects", "lists", "items", "chats", "notes"];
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
    notes: [],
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
  context?: BatchContext,
): Promise<BatchReceipt> {
  if (!actor.scopes.includes("workspace:write"))
    authorizeOperations(await readWorkspace(db), actor, batch);
  const validKey =
    context && context.kind !== "mcp"
      ? requestId ===
        (context.kind === "import"
          ? "import:" + context.previewId
          : "undo:" + context.sourceBatchId)
      : /^[A-Za-z0-9_-]{1,100}$/.test(requestId);
  if (!validKey) throw new ActionError("INVALID_IDEMPOTENCY_KEY");
  const encoded = new TextEncoder().encode(JSON.stringify(batch));
  if (context?.kind !== "import" && encoded.length > 16384)
    throw new ActionError("BATCH_TOO_LARGE");
  const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  const fingerprint =
    "c1:" + (await hash(new TextEncoder().encode(canonicalJson(batch))));
  const legacyFingerprint = await hash(encoded);
  const matches = (saved: string) =>
    saved === fingerprint || saved === legacyFingerprint;
  async function replay(prior: {
    fingerprint: string;
    receipt: string;
  }): Promise<BatchReceipt> {
    if (
      context?.kind === "mcp" &&
      !(await isActiveConnection(db, context.connectionId))
    )
      throw new ActionError("FORBIDDEN");
    if (!matches(prior.fingerprint))
      throw new ActionError("IDEMPOTENCY_CONFLICT");
    const saved = JSON.parse(prior.receipt) as BatchReceipt;
    if (context?.kind === "import") {
      const provenance = await db
        .prepare(
          "SELECT batch_id FROM import_commits WHERE preview_id=? AND owner_id=? AND request_id=?",
        )
        .bind(context.previewId, actor.id, requestId)
        .first<{ batch_id: string }>();
      if (!provenance || provenance.batch_id !== saved.batchId)
        throw new ActionError("IDEMPOTENCY_CONFLICT");
    }
    return saved;
  }
  const prior = await db
    .prepare(
      "SELECT fingerprint,receipt FROM batch_history WHERE actor_id=? AND request_id=?",
    )
    .bind(actor.id, requestId)
    .first<{ fingerprint: string; receipt: string }>();
  if (prior) return replay(prior);
  const before = await readWorkspace(db);
  let after: Workspace;
  try {
    let effectiveBatch = batch;
    if (context?.kind === "import") {
      const list = before.lists.find((x) => x.id === context.destinationId);
      if (!list || list.kind !== context.destinationKind)
        throw new ActionError("DESTINATION_KIND_MISMATCH");
      const start =
        Math.max(
          -1,
          ...before.items
            .filter((x) => x.listId === list.id)
            .map((x) => x.position),
        ) + 1;
      effectiveBatch = {
        version: 1,
        operations: batch.operations.map((op, index) => {
          if (
            op.op !== "items.create" ||
            !("data" in op) ||
            op.data.listId !== list.id
          )
            throw new ActionError("INVALID_BATCH", index);
          return { ...op, data: { ...op.data, position: start + index } };
        }),
      };
    }
    after = applyOperations(before, actor, effectiveBatch);
  } catch (error) {
    // A same-key writer may commit between the receipt lookup and workspace read.
    const committed = await db
      .prepare(
        "SELECT fingerprint,receipt FROM batch_history WHERE actor_id=? AND request_id=?",
      )
      .bind(actor.id, requestId)
      .first<{ fingerprint: string; receipt: string }>();
    if (committed) return replay(committed);
    throw error;
  }
  const receipt: BatchReceipt = {
    batchId: crypto.randomUUID(),
    appliedCount: batch.operations.length,
    affectedIds: [...new Set(batch.operations.map((x) => x.id))].slice(0, 5),
    workspaceRevision: after.revision,
  };
  const statements = [
    ...(context?.kind === "mcp"
      ? [
          db
            .prepare(
              "INSERT INTO mutation_guard(value) VALUES (EXISTS(" +
                activeConnectionSql +
                "))",
            )
            .bind(context.connectionId),
          db.prepare("DELETE FROM mutation_guard"),
        ]
      : []),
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
  for (const row of after.notes.filter((x) => touched.has(x.id)))
    statements.push(
      db
        .prepare(
          "INSERT INTO notes(id,revision,position,archived_at,data) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,position=excluded.position,archived_at=excluded.archived_at,data=excluded.data",
        )
        .bind(
          row.id,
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
        JSON.stringify(auditState(before, touched)),
        JSON.stringify(auditState(after, touched)),
        new Date().toISOString(),
      ),
  );
  if (context?.kind === "import")
    statements.push(
      db
        .prepare(
          "INSERT INTO import_commits(preview_id,owner_id,request_id,batch_id) VALUES (?,?,?,?)",
        )
        .bind(context.previewId, actor.id, requestId, receipt.batchId),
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
    if (retry) return replay(retry);
    if (
      context?.kind === "mcp" &&
      !(await isActiveConnection(db, context.connectionId))
    )
      throw new ActionError("FORBIDDEN");
    if ((await readWorkspace(db)).revision !== before.revision)
      throw new ActionError("REVISION_CONFLICT");
    throw new ActionError("PERSISTENCE_FAILED");
  }
  return receipt;
}

function auditState(state: Workspace, touched: Set<string>): Workspace {
  return {
    revision: state.revision,
    projects: state.projects.filter((x) => touched.has(x.id)),
    lists: state.lists.filter((x) => touched.has(x.id)),
    items: state.items.filter((x) => touched.has(x.id)),
    chats: state.chats.filter((x) => touched.has(x.id)),
    notes: state.notes.filter((x) => touched.has(x.id)),
  };
}
