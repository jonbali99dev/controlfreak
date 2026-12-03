import { z } from "zod";
import {
  ActionError,
  canonicalJson,
  type Actor,
  type ActionBatch,
  type BatchReceipt,
  type Workspace,
  type List,
} from "../domain/contracts";
import { applyOperations } from "../domain/lists";
import { listIsVisible, listDestinationLabel } from "../domain/selectors";
import { applyBatch, readWorkspace } from "./service";
const noControls = (s: string) =>
  [...s].every((c) => {
    const n = c.codePointAt(0)!;
    return n >= 32 && n !== 127;
  });
const plainText = z.string().trim().min(1).max(200).refine(noControls);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
  );
export const importSchema = z
  .object({
    version: z.literal(1),
    operations: z
      .array(
        z.discriminatedUnion("op", [
          z
            .object({
              op: z.literal("tasks.add"),
              title: plainText,
              dueDate: date.optional(),
            })
            .strict(),
          z
            .object({
              op: z.literal("shopping.add"),
              title: plainText,
              quantity: z.string().max(80).refine(noControls).optional(),
            })
            .strict(),
        ]),
      )
      .min(1)
      .max(25),
  })
  .strict();
const previewSchema = z
  .object({
    batch: importSchema,
    destinationId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  })
  .strict();
export type ImportPreview = {
  previewId: string;
  destination: { id: string; title: string; kind: List["kind"]; label: string };
  operations: z.infer<typeof importSchema>["operations"];
  expiresAt: number;
};
function requireOwner(actor: Actor) {
  if (!actor.scopes.includes("workspace:write"))
    throw new ActionError("FORBIDDEN");
}
export async function createPreview(
  db: D1Database,
  actor: Actor,
  input: unknown,
  inboxId?: string,
): Promise<ImportPreview> {
  requireOwner(actor);
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > 16384)
    throw new ActionError("BATCH_TOO_LARGE");
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) {
    const index = parsed.error.issues.find(
      (x) => x.path[0] === "batch" && x.path[1] === "operations",
    )?.path[2];
    throw new ActionError(
      "INVALID_BATCH",
      typeof index === "number" ? index : undefined,
    );
  }
  const { batch, destinationId } = parsed.data;
  const previewId = inboxId ? "inbox-" + inboxId : crypto.randomUUID();
  async function existingInboxPreview() {
    const row = await db
      .prepare("SELECT payload FROM import_previews WHERE id=? AND owner_id=?")
      .bind(previewId, actor.id)
      .first<{ payload: string }>();
    if (!row) return null;
    const { preview } = JSON.parse(row.payload) as { preview: ImportPreview };
    if (
      preview.destination.id !== destinationId ||
      canonicalJson(preview.operations) !== canonicalJson(batch.operations)
    )
      throw new ActionError("INBOX_CONTENT_CONFLICT");
    const expiresAt = Date.now() + 15 * 60 * 1000;
    const updated = await db
      .prepare(
        "UPDATE import_previews SET expires_at=MAX(expires_at,?) WHERE id=? AND owner_id=? RETURNING expires_at",
      )
      .bind(expiresAt, previewId, actor.id)
      .first<{ expires_at: number }>();
    if (!updated) throw new ActionError("PREVIEW_NOT_FOUND");
    return { ...preview, expiresAt: updated.expires_at };
  }
  if (inboxId) {
    const previous = await existingInboxPreview();
    if (previous) return previous;
  }
  const state = await readWorkspace(db);
  const destination = state.lists.find((x) => x.id === destinationId);
  if (!destination) throw new ActionError("INVALID_LIST");
  if (!listIsVisible(state, destinationId))
    throw new ActionError("ARCHIVED_DESTINATION");
  const actions: ActionBatch = {
    version: 1,
    operations: batch.operations.map((op, index) => {
      if ((op.op === "tasks.add" ? "todo" : "shopping") !== destination.kind)
        throw new ActionError("DESTINATION_KIND_MISMATCH", index);
      return {
        op: "items.create",
        id: crypto.randomUUID(),
        data: {
          title: op.title,
          listId: destinationId,
          ...(op.op === "tasks.add"
            ? { dueDate: op.dueDate ?? null }
            : { quantity: op.quantity ?? "" }),
          position:
            Math.max(
              -1,
              ...state.items
                .filter((x) => x.listId === destinationId)
                .map((x) => x.position),
            ) +
            index +
            1,
        },
      };
    }),
  };
  // Exercise the same rules before storing a reviewable, immutable proposal.
  applyOperations(state, actor, actions);
  const preview: ImportPreview = {
    previewId,
    destination: {
      id: destinationId,
      title: destination.title,
      kind: destination.kind,
      label: listDestinationLabel(state, destinationId),
    },
    operations: batch.operations,
    expiresAt: Date.now() + 15 * 60 * 1000,
  };
  const payload = canonicalJson({ preview, actions });
  const inserted = await db
    .prepare(
      "INSERT INTO import_previews(id,owner_id,payload,created_at,expires_at) VALUES (?,?,?,?,?)" +
        (inboxId ? " ON CONFLICT(id) DO NOTHING" : ""),
    )
    .bind(preview.previewId, actor.id, payload, Date.now(), preview.expiresAt)
    .run();
  if (inboxId && inserted.meta.changes === 0) {
    const previous = await existingInboxPreview();
    if (!previous) throw new ActionError("INBOX_CONTENT_CONFLICT");
    return previous;
  }
  return preview;
}
export async function applyPreview(
  db: D1Database,
  actor: Actor,
  id: string,
): Promise<BatchReceipt> {
  requireOwner(actor);
  const row = await db
    .prepare(
      "SELECT payload,expires_at FROM import_previews WHERE id=? AND owner_id=?",
    )
    .bind(id, actor.id)
    .first<{ payload: string; expires_at: number }>();
  if (!row) throw new ActionError("PREVIEW_NOT_FOUND");
  const key = "import:" + id;
  const prior = await db
    .prepare(
      "SELECT receipt FROM batch_history WHERE actor_id=? AND request_id=?",
    )
    .bind(actor.id, key)
    .first<{ receipt: string }>();
  if (!prior && row.expires_at <= Date.now())
    throw new ActionError("PREVIEW_EXPIRED");
  const { actions, preview } = JSON.parse(row.payload) as {
    actions: ActionBatch;
    preview: ImportPreview;
  };
  return applyBatch(db, actor, actions, key, {
    kind: "import",
    previewId: id,
    destinationId: preview.destination.id,
    destinationKind: preview.destination.kind,
  });
}
export async function undoImport(
  db: D1Database,
  actor: Actor,
  batchId: string,
): Promise<BatchReceipt> {
  requireOwner(actor);
  const row = await db
    .prepare(
      "SELECT h.after_state FROM import_commits c JOIN batch_history h ON h.actor_id=c.owner_id AND h.request_id=c.request_id WHERE c.owner_id=? AND c.batch_id=?",
    )
    .bind(actor.id, batchId)
    .first<{ after_state: string }>();
  if (!row) throw new ActionError("IMPORT_NOT_FOUND");
  const after = JSON.parse(row.after_state) as Workspace;
  return applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: after.items.map((x) => ({
        op: "items.archive",
        id: x.id,
        expectedRevision: x.revision,
      })),
    },
    "undo:" + batchId,
    { kind: "import-undo", sourceBatchId: batchId },
  );
}
