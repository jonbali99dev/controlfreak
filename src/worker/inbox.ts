import { z } from "zod";
import { ActionError, type Actor } from "../domain/contracts";
import { createPreview } from "./imports";

const requestSchema = z.strictObject({ requestId: z.uuidv4() });

export async function pullInboxPreview(
  db: D1Database,
  inbox: D1Database,
  actor: Actor,
  input: unknown,
) {
  if (!actor.scopes.includes("workspace:write"))
    throw new ActionError("FORBIDDEN");
  const request = requestSchema.safeParse(input);
  if (!request.success) throw new ActionError("INVALID_BATCH");
  const id = request.data.requestId.toLowerCase();
  const row = await inbox
    .prepare("SELECT payload FROM inbox_requests WHERE id=?")
    .bind(id)
    .first<{ payload: string }>();
  if (!row) throw new ActionError("INBOX_NOT_FOUND");
  return createPreview(db, actor, JSON.parse(row.payload), id);
}
