import { z } from "zod";
import { appToday } from "../domain/day";
import { ActionError, type ActionBatch } from "../domain/contracts";
import { groupDueDate, visibleItems } from "../domain/selectors";
import {
  readWorkspacePage,
  workspaceApplySchema,
  workspaceReadSchema,
} from "./mcp-actions";
import { applyBatch, readWorkspace } from "./service";

const commandSchema = z.discriminatedUnion("action", [
  workspaceReadSchema.extend({ action: z.literal("read") }),
  workspaceApplySchema.extend({ action: z.literal("apply") }),
  z.strictObject({
    action: z.literal("sweep"),
    on: z.iso.date().optional(),
    offset: z.number().int().min(0).default(0),
  }),
]);

export async function runControlCommand(db: D1Database, input: unknown) {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: "INVALID_COMMAND" };
  const command = parsed.data;
  try {
    if (command.action === "apply") {
      const receipt = await applyBatch(
        db,
        { id: "cloudflare:controlfreak", scopes: ["workspace:write"] },
        command.batch as ActionBatch,
        command.requestId,
      );
      return { ok: true as const, receipt };
    }
    if (command.action === "read") {
      return { ok: true as const, ...(await readWorkspacePage(db, command)) };
    }
    const state = await readWorkspace(db);
    const on = command.on ?? appToday();
    const lists = new Map(state.lists.map((list) => [list.id, list]));
    const counts = {
      Overdue: 0,
      Today: 0,
      Upcoming: 0,
      Unscheduled: 0,
      Shopping: 0,
    };
    const groups = Object.keys(counts);
    const items = visibleItems(state)
      .filter((item) => !item.completed)
      .map(({ id, listId, title, dueDate, urgent, quantity, revision }) => {
        const list = lists.get(listId)!;
        const group =
          list.kind === "shopping" ? "Shopping" : groupDueDate(dueDate, on);
        counts[group]++;
        return {
          id,
          listId,
          listTitle: list.title,
          projectId: list.projectId,
          title,
          dueDate,
          urgent,
          quantity,
          revision,
          group,
        };
      })
      .sort(
        (a, b) =>
          groups.indexOf(a.group) - groups.indexOf(b.group) ||
          Number(b.urgent) - Number(a.urgent) ||
          (a.dueDate ?? "").localeCompare(b.dueDate ?? ""),
      );
    const { offset } = command;
    const end = offset + 15;
    return {
      ok: true as const,
      version: 1,
      workspaceRevision: state.revision,
      on,
      counts,
      items: items.slice(offset, end),
      nextOffset: end < items.length ? end : null,
    };
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "PERSISTENCE_FAILED")
      throw error;
    return {
      ok: false as const,
      code: error.code,
      ...(error.operationIndex === undefined
        ? {}
        : { operationIndex: error.operationIndex }),
    };
  }
}
