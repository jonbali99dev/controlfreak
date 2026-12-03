import { expect, it } from "vitest";
import { applyOperations } from "../../src/domain/lists";
import { emptyWorkspace, visibleItems } from "../../src/domain/selectors";
import type { Operation, Workspace } from "../../src/domain/contracts";
const run = (state: Workspace, operations: Operation[]) =>
  applyOperations(
    state,
    { id: "owner", scopes: ["workspace:write"] },
    { version: 1, operations },
  );
const seed = () =>
  run(emptyWorkspace(), [
    { op: "lists.create", id: "l", data: { title: "Tasks", kind: "todo" } },
    { op: "lists.create", id: "other", data: { title: "Other", kind: "todo" } },
    { op: "items.create", id: "a", data: { title: "Parent", listId: "l" } },
    {
      op: "items.create",
      id: "b",
      data: {
        title: "Child",
        listId: "l",
        parentId: "a",
        description: "Details",
        urgent: true,
      },
    },
  ]);
it("stores nested task details and hides descendants of archived tasks", () => {
  const state = seed();
  expect(state.items[1]).toMatchObject({
    parentId: "a",
    description: "Details",
    urgent: true,
  });
  const archived = run(state, [
    { op: "items.archive", id: "a", expectedRevision: 1 },
  ]);
  expect(visibleItems(archived)).toHaveLength(0);
  expect(
    visibleItems(
      run(archived, [{ op: "items.restore", id: "a", expectedRevision: 2 }]),
    ),
  ).toHaveLength(2);
});
it("rejects cycles, missing parents and cross-list nesting atomically", () => {
  const state = seed();
  for (const data of [
    { parentId: "b" },
    { parentId: "missing" },
    { listId: "other" },
  ]) {
    expect(() =>
      run(state, [{ op: "items.update", id: "a", expectedRevision: 1, data }]),
    ).toThrow("INVALID_ITEM_PARENT");
  }
  expect(state.items[0].parentId).toBeNull();
});
