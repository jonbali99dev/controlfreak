import { HEADER_COLOUR_VALUES } from "./colours";
import { itemIsVisible, listIsVisible } from "./selectors";
export {
  emptyWorkspace,
  groupsDates,
  listIsVisible,
  visibleItems,
} from "./selectors";
import { z } from "zod";
import {
  ActionError,
  type ActionBatch,
  type Actor,
  type Workspace,
  type Entity,
  type BaseRecord,
  type Operation,
} from "./contracts";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const text = z.string().trim().min(1).max(200);
const link = z.union([
  z.literal(""),
  z
    .url()
    .max(2048)
    .refine((v) => {
      const u = new URL(v);
      return u.protocol === "https:" && !u.username && !u.password;
    }),
]);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
  );
const common = {
  title: text,
  position: z.number().int().min(0).max(1000000).default(0),
};
const fields = {
  notes: z
    .object({
      ...common,
      body: z.string().max(8000).default(""),
      section: z.string().trim().max(80).default(""),
      checklist: z
        .array(z.object({ id, text: text, checked: z.boolean() }).strict())
        .max(80)
        .default([]),
    })
    .strict(),
  projects: z
    .object({
      ...common,
      color: z.enum(HEADER_COLOUR_VALUES).nullable().default(null),
      code: z.string().regex(/^[a-z][a-z0-9]{0,15}$/),
      goal: z.string().max(2000).default(""),
      stack: z.string().max(1000).default(""),
      repo: link.default(""),
      deployment: link.default(""),
      handoff: link.default(""),
      activity: z.boolean().default(false),
    })
    .strict(),
  lists: z
    .object({
      ...common,
      color: z.enum(HEADER_COLOUR_VALUES).nullable().default(null),
      kind: z.enum(["todo", "shopping"]),
      showAsTab: z.boolean().default(true),
      parentId: id.nullable().default(null),
      projectId: id.nullable().default(null),
    })
    .strict(),
  items: z
    .object({
      ...common,
      listId: id,
      parentId: id.nullable().default(null),
      description: z.string().max(2000).default(""),
      urgent: z.boolean().default(false),
      dueDate: date.nullable().default(null),
      quantity: z.string().max(80).default(""),
      completed: z.boolean().default(false),
    })
    .strict(),
  chats: z
    .object({
      ...common,
      projectId: id,
      url: link.refine((v) => {
        if (!v) return false;
        const u = new URL(v);
        return (
          [
            "chatgpt.com",
            "chat.openai.com",
            "claude.ai",
            "gemini.google.com",
          ].includes(u.hostname) && u.pathname.length > 1
        );
      }),
      confirmed: z.literal(true),
    })
    .strict(),
};
const opSchemas = Object.entries(fields).flatMap(([entity, schema]) => {
  // Defaults belong to record creation, not to the wire payload or a patch.
  const input = z.strictObject(
    Object.fromEntries(
      Object.entries(schema.shape).map(([key, field]) => [
        key,
        field instanceof z.ZodDefault
          ? z.optional(field.removeDefault())
          : field,
      ]),
    ),
  );
  return [
    z.strictObject({ op: z.literal(`${entity}.create`), id, data: input }),
    z.strictObject({
      op: z.literal(`${entity}.update`),
      id,
      expectedRevision: z.number().int().positive(),
      data: input.partial(),
    }),
    ...["archive", "restore"].map((action) =>
      z.strictObject({
        op: z.literal(`${entity}.${action}`),
        id,
        expectedRevision: z.number().int().positive(),
      }),
    ),
  ];
});
export const batchSchema = z
  .object({
    version: z.literal(1),
    operations: z
      .array(
        z.union(
          opSchemas as [
            (typeof opSchemas)[number],
            (typeof opSchemas)[number],
            ...(typeof opSchemas)[number][],
          ],
        ),
      )
      .min(1)
      .max(25),
  })
  .strict();
function validateState(state: Workspace) {
  const ids = new Set<string>();
  for (const row of [
    ...state.projects,
    ...state.lists,
    ...state.items,
    ...state.chats,
    ...(state.notes ?? []),
  ]) {
    if (ids.has(row.id)) throw new ActionError("DUPLICATE_ID");
    ids.add(row.id);
  }
  const codes = new Set<string>();
  for (const p of state.projects) {
    if (codes.has(p.code)) throw new ActionError("DUPLICATE_CODE");
    codes.add(p.code);
  }
  for (const list of state.lists) {
    if (list.projectId && !state.projects.some((p) => p.id === list.projectId))
      throw new ActionError("INVALID_PROJECT");
    if (list.parentId) {
      const parent = state.lists.find((p) => p.id === list.parentId);
      if (
        !parent ||
        parent.id === list.id ||
        parent.parentId ||
        parent.kind !== list.kind ||
        parent.projectId !== list.projectId
      )
        throw new ActionError("INVALID_PARENT");
    }
  }
  for (const item of state.items) {
    const list = state.lists.find((x) => x.id === item.listId);
    if (!list) throw new ActionError("INVALID_LIST");
    const visited = new Set([item.id]);
    let parentId = item.parentId;
    while (parentId) {
      const parent = state.items.find((x) => x.id === parentId);
      if (!parent || visited.has(parentId) || parent.listId !== item.listId)
        throw new ActionError("INVALID_ITEM_PARENT");
      visited.add(parentId);
      parentId = parent.parentId;
    }
    if (list.kind === "shopping" && item.dueDate)
      throw new ActionError("SHOPPING_DATE");
  }
  for (const chat of state.chats)
    if (!state.projects.some((p) => p.id === chat.projectId))
      throw new ActionError("INVALID_PROJECT");
  if (ids.size > 2000) throw new ActionError("WORKSPACE_LIMIT");
}
function validateBatch(input: ActionBatch) {
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) {
    const index = parsed.error.issues.find((x) => x.path[0] === "operations")
      ?.path[1];
    throw new ActionError(
      "INVALID_BATCH",
      typeof index === "number" ? index : undefined,
    );
  }
}

export function authorizeOperations(
  state: Workspace,
  actor: Actor,
  batch: ActionBatch,
) {
  if (actor.scopes.includes("workspace:write")) return;
  validateBatch(batch);
  batch.operations.forEach((op: Operation, index: number) => {
    const list =
      op.op === "items.create" && "data" in op
        ? state.lists.find((x) => x.id === op.data.listId)
        : undefined;
    if (
      !list ||
      !actor.allowedListIds?.includes(list.id) ||
      !actor.scopes.includes(
        list.kind === "shopping" ? "shopping:add" : "tasks:add",
      ) ||
      ("data" in op &&
        Object.keys(op.data).some(
          (key) => !["title", "listId", "dueDate", "quantity"].includes(key),
        ))
    )
      throw new ActionError("FORBIDDEN", index);
  });
}
export function applyOperations(
  original: Workspace,
  actor: Actor,
  input: ActionBatch,
): Workspace {
  const ownerWrite = actor.scopes.includes("workspace:write");
  if (ownerWrite) validateBatch(input);
  else authorizeOperations(original, actor, input);
  const state = structuredClone({ ...original, notes: original.notes ?? [] });
  input.operations.forEach((op, index) => {
    try {
      const [entity, action] = op.op.split(".") as [Entity, string];
      const rows = state[entity] as BaseRecord[];
      const existing = rows.find((x) => x.id === op.id);
      if (action === "create") {
        if (existing) throw new ActionError("DUPLICATE_ID");
        let inputData = "data" in op ? op.data : {};
        if (!ownerWrite && entity === "items") {
          const position =
            state.items.reduce(
              (max, item) =>
                item.listId === inputData.listId
                  ? Math.max(max, item.position)
                  : max,
              -1,
            ) + 1;
          inputData = { ...inputData, position };
        }
        const data = fields[entity].parse(inputData);
        rows.push({ ...data, id: op.id, revision: 1, archivedAt: null });
      } else {
        if (!existing) throw new ActionError("NOT_FOUND");
        if (
          !("expectedRevision" in op) ||
          existing.revision !== op.expectedRevision
        )
          throw new ActionError("REVISION_CONFLICT");
        if (action === "update") {
          if (entity === "items" && "data" in op && op.data.listId) {
            const before = state.items.find((x) => x.id === op.id)!;
            if (
              state.lists.find((x) => x.id === before.listId)?.kind !==
              state.lists.find((x) => x.id === op.data.listId)?.kind
            )
              throw new ActionError("INVALID_MOVE");
          }
          const {
            id: _id,
            revision: _revision,
            archivedAt: _archive,
            ...oldData
          } = existing;
          Object.assign(
            existing,
            fields[entity].parse({
              ...oldData,
              ...("data" in op ? op.data : {}),
            }),
          );
        } else
          existing.archivedAt =
            action === "archive" ? new Date().toISOString() : null;
        existing.revision++;
      }
      validateState(state);
      if (action === "create" || action === "update") {
        if (entity === "items" && !itemIsVisible(state, op.id))
          throw new ActionError("ARCHIVED_DESTINATION");
        if (entity === "chats") {
          const chat = state.chats.find((x) => x.id === op.id)!;
          if (state.projects.find((x) => x.id === chat.projectId)?.archivedAt)
            throw new ActionError("ARCHIVED_DESTINATION");
        }
        if (entity === "lists") {
          const list = state.lists.find((x) => x.id === op.id)!;
          if (list.parentId && !listIsVisible(state, list.parentId))
            throw new ActionError("ARCHIVED_DESTINATION");
          if (
            list.projectId &&
            state.projects.find((x) => x.id === list.projectId)?.archivedAt
          )
            throw new ActionError("ARCHIVED_DESTINATION");
        }
      }
    } catch (error) {
      throw new ActionError(
        error instanceof ActionError ? error.code : "INVALID_OPERATION",
        index,
      );
    }
  });
  state.revision++;
  return state;
}
